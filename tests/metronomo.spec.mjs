// Metrônomo e contagem de entrada das cifras em PDF: cliques, tempo forte, a hora em que a música entra e a rolagem.
import { test, expect, VOLTOU, MP3, abrirExemplo, esperarCompassos, abrirRitmo, audio, pdfDeTexto } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

test.beforeEach(async ({ page }) => {
  /* anota cada clique do metrônomo (hora e altura do som) e cada play do MP3, no mesmo relógio (ms da página) */
  await page.addInitScript(() => {
    window.__cliques = []; window.__plays = [];
    const st = OscillatorNode.prototype.start, pl = HTMLMediaElement.prototype.play;
    OscillatorNode.prototype.start = function (t = 0) { __cliques.push({ t: performance.now() + (t - this.context.currentTime) * 1000, f: this.frequency.value }); return st.call(this, t); };
    HTMLMediaElement.prototype.play = function () { __plays.push(performance.now()); return pl.call(this); };
  });
  await page.goto('/');
});
/* a cifra de exemplo (2/4, 80 BPM), parada em s segundos, fora do modo estudo */
async function exemplo(page, s = 0) {
  await abrirExemplo(page);
  await page.locator('#zExit').click();
  await esperarCompassos(page);
  await audio.pausar(page);
  await audio.irPara(page, s);
  await expect(page.locator('#ritmoBtn')).toHaveText('80 BPM');
}
const limpar = page => page.evaluate(() => { __cliques.length = 0; __plays.length = 0; });
const cliques = page => page.evaluate(() => __cliques);
const numero = page => page.locator('#entrada');
const topo = page => page.locator('.sheet .mbox').evaluate(e => parseFloat(e.style.top) + parseFloat(e.style.left) / 1e4);

test('contagem: "1, 2" no andamento e a música entra no tempo certo', async ({ page }) => {
  await exemplo(page, 10.4); /* no meio do 7º compasso: cada um dura 1,5 s */
  await abrirRitmo(page);
  await page.locator('#entradaBtn').click();
  await expect(page.locator('#entradaBtn')).toHaveAttribute('aria-pressed', 'true');
  await limpar(page);
  await page.locator('#fPlay').click();
  await expect(numero(page)).toHaveText('1');
  expect(await audio.tocando(page)).toBe(false);
  await expect(numero(page)).toHaveText('2');
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await expect(numero(page)).toBeHidden();
  const [a, b, ...mais] = await cliques(page), plays = await page.evaluate(() => __plays);
  expect(mais).toEqual([]);
  expect(a.f).toBeGreaterThan(b.f); /* tempo forte no 1 */
  expect(Math.abs(b.t - a.t - 750)).toBeLessThan(40);
  /* a música volta para o começo do compasso e entra um tempo depois do 2 */
  const t0 = plays.at(-1) - a.t;
  expect(Math.abs(t0 - 1500)).toBeLessThan(120);
  expect(await audio.tempo(page)).toBeLessThan(10.4);
  /* fica lembrado */
  expect(await page.evaluate(() => localStorage.getItem('ce_entrada'))).toBe('1');
});

test('tocar de novo durante a contagem desiste, e sem BPM a música toca na hora', async ({ page }) => {
  await exemplo(page);
  await abrirRitmo(page);
  await page.locator('#entradaBtn').click();
  await page.locator('#fPlay').click();
  await expect(numero(page)).toBeVisible();
  await page.locator('#fPlay').click();
  await expect(numero(page)).toBeHidden();
  await page.waitForTimeout(1800);
  expect(await audio.tocando(page)).toBe(false);
});

test('só o metrônomo: a música para e a cifra anda no ritmo dele, também mais devagar', async ({ page }) => {
  await exemplo(page);
  await audio.tocar(page);
  await abrirRitmo(page);
  await limpar(page);
  await page.locator('#metroBtn').click();
  await expect.poll(() => audio.tocando(page)).toBe(false);
  await expect(page.locator('#metroBtn')).toHaveAttribute('aria-pressed', 'true');
  /* a pessoa tinha saído do modo estudo desta cifra: ele não volta sozinho */
  await page.locator('#zHead').click();
  const antes = await topo(page);
  await expect.poll(() => topo(page)).not.toBe(antes);
  expect(await audio.tocando(page)).toBe(false);
  const c = await cliques(page);
  expect(c.length).toBeGreaterThan(1);
  for (let i = 1; i < c.length; i++) { expect(Math.abs(c[i].t - c[i - 1].t - 750)).toBeLessThan(40); expect(c[i].f).not.toBe(c[i - 1].f); }

  /* metade da velocidade: 1,5 s entre os cliques, sem mudar o BPM da cifra */
  await page.locator('#zbar').hover();
  await page.locator('#metroVel').selectOption('0.5');
  await page.waitForTimeout(200);
  await limpar(page);
  await expect.poll(async () => (await cliques(page)).length, { timeout: 8000 }).toBeGreaterThan(1);
  const d = await cliques(page);
  expect(Math.abs(d[1].t - d[0].t - 1500)).toBeLessThan(40);
  await expect(page.locator('#syncInfo')).toContainText('40 BPM em 2/4 (50% de 80)');
  expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Chorinho de Boas-Vindas.pdf'))).toBeNull();

  /* o botão de tocar do modo estudo pausa e continua o metrônomo */
  await page.locator('#zPlay').click();
  await page.waitForTimeout(300);
  await limpar(page);
  await page.waitForTimeout(1700);
  expect(await cliques(page)).toEqual([]);
  await page.locator('#zPlay').click();
  await expect.poll(async () => (await cliques(page)).length).toBeGreaterThan(0);
  expect(await audio.tocando(page)).toBe(false);

  /* tocar a música desliga o metrônomo */
  await page.locator('#fPlay').click();
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await expect(page.locator('#metroBtn')).toHaveAttribute('aria-pressed', 'false');
});

test('clicar num compasso leva o metrônomo para ele, e no fim ele para', async ({ page }) => {
  await exemplo(page);
  await abrirRitmo(page);
  await page.locator('#metroBtn').click();
  await page.locator('#zHead').click();
  await page.locator('#zPlay').click();
  const pg = page.locator('.sheet .pg').first(), r = await pg.boundingBox();
  const y0 = await page.locator('.sheet .mbox').evaluate(e => parseFloat(e.style.top));
  await page.locator('.sheet').evaluate(e => { e.scrollTop = 0; });
  await page.mouse.click(r.x + r.width * 0.5, 600);
  await expect.poll(() => page.locator('.sheet .mbox').evaluate(e => parseFloat(e.style.top))).toBeGreaterThan(y0 + 80);
  /* pausado, continua pausado no lugar novo */
  const x = await topo(page);
  await page.waitForTimeout(1700);
  expect(await topo(page)).toBe(x);
  /* andamento no máximo: a música inteira passa em segundos e o metrônomo para sozinho */
  await page.locator('#zbar').hover();
  await page.locator('#bpmIn').fill('400');
  await page.locator('#bpmIn').press('Enter');
  await page.locator('#metroVel').selectOption('1.2');
  await page.locator('#zPlay').click();
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Pausar');
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Tocar', { timeout: 40_000 });
  await expect(page.locator('#metroBtn')).toHaveAttribute('aria-pressed', 'true');
});

test('cifra com letra: BPM do MP3, metrônomo com a linha andando e contagem', async ({ page }) => {
  const linhas = ['Cifra de teste'];
  for (let i = 0; i < 8; i++) linhas.push('C   G7   Am   F', 'Verso de numero ' + i + ' da cifra');
  await page.locator('#pdfInput').setInputFiles({ name: 'Letra.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(linhas) });
  await expect(page.locator('#roteiro')).toBeVisible();
  await page.locator('#fInput').setInputFiles({ name: 'Letra.mp3', mimeType: 'audio/mpeg', buffer: await readFile(MP3) });
  await expect(page.locator('#ritmoBtn')).toHaveText(/^\d+ BPM$/, { timeout: 30_000 });
  await abrirRitmo(page);
  await page.locator('#bpmIn').fill('120');
  await page.locator('#bpmIn').press('Enter');
  await page.locator('#sigIn').selectOption('4/4');
  await page.locator('#entradaBtn').click();
  await limpar(page);
  await page.locator('#metroBtn').click();
  await expect(numero(page)).toHaveText('4'); /* 1, 2, 3, 4 */
  await expect(numero(page)).toBeHidden();
  const cursor = () => page.locator('.sheet .cursor').evaluate(e => parseFloat(e.style.top));
  const y = await cursor();
  await expect.poll(cursor).toBeGreaterThan(y);
  const c = await cliques(page);
  expect(c.slice(0, 5).map(x => x.f === c[0].f)).toEqual([true, false, false, false, true]);
  /* clicar mais embaixo pula para lá */
  const r = await page.locator('.sheet .pg').first().boundingBox();
  await page.mouse.click(r.x + r.width * 0.8, r.y + 420);
  await expect.poll(cursor).toBeGreaterThan(330);
});

test('sem BPM o metrônomo pede o andamento', async ({ page }) => {
  await page.locator('#pdfInput').setInputFiles({ name: 'Letra.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(['Cifra de teste', 'C   G7   Am   F', 'Um verso da cifra']) });
  await expect(page.locator('#ritmoBtn')).toHaveText('Ajustar');
  await abrirRitmo(page);
  await page.locator('#metroBtn').click();
  await expect(page.locator('#syncInfo')).toContainText('Falta o BPM desta música');
  await expect(page.locator('#metroBtn')).toHaveAttribute('aria-pressed', 'false');
});
