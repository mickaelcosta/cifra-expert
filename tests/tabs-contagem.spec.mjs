// Contagem de entrada das tabs: um compasso contado (com o número na tela) antes do som do arquivo ou da música.
import { test, expect, VOLTOU, enviarPasta, MP3, GP } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

test.beforeEach(async ({ page }) => {
  /* anota cada clique da contagem (hora e altura do som) e cada play do MP3, no mesmo relógio (ms da página) */
  await page.addInitScript(() => {
    window.__cliques = []; window.__plays = [];
    const st = OscillatorNode.prototype.start, pl = HTMLMediaElement.prototype.play;
    OscillatorNode.prototype.start = function (t = 0) { __cliques.push({ t: performance.now() + (t - this.context.currentTime) * 1000, f: this.frequency.value }); return st.call(this, t); };
    HTMLMediaElement.prototype.play = function () { __plays.push(performance.now()); return pl.call(this); };
  });
  await page.goto('/');
});
const desenhada = page => expect(page.locator('.tabsheet[data-pronto="1"] .tabarea svg').first()).toBeVisible({ timeout: 30_000 });
/* o estado da tab aberta (js/tab.js), lido direto do módulo */
const tab = async (page, fn, arg) => (await page.evaluateHandle(async () => (await import('/js/tab.js')).T)).evaluate(fn, arg);
async function abrir(page, nome, buffer) {
  await page.locator('#pdfInput').setInputFiles({ name: nome, mimeType: '', buffer });
  await desenhada(page);
  await expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 30_000 });
}
const abrirGp = async page => abrir(page, 'Tab de Teste.gp', await readFile(GP)); /* 4/4, 100 BPM: 600 ms por tempo */
const cliques = page => page.evaluate(() => __cliques);
const numero = page => page.locator('#entrada');
const tocando = page => tab(page, T => T.api.playerState === 1);
/* compassos em MusicXML, cada um com a fórmula e as notas pedidas (só semínimas) */
const xml = (sig, compassos) => Buffer.from('<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flauta</part-name></score-part></part-list><part id="P1">' +
  compassos.map((n, i) => `<measure number="${i}"${n < sig[0] ? ' implicit="yes"' : ''}>` +
    (i ? '' : `<attributes><divisions>1</divisions><time><beats>${sig[0]}</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type><sound tempo="120"/></direction>`) +
    '<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>'.repeat(n) + '</measure>').join('') + '</part></score-partwise>');

test('som do arquivo: conta 1, 2, 3, 4 no andamento e toca do começo do compasso', async ({ page }) => {
  await abrirGp(page);
  await expect(page.locator('#tabConta')).toHaveAttribute('aria-pressed', 'false'); /* começa desligada */
  await page.locator('#tabConta').click();
  await expect(page.locator('#tabConta')).toHaveAttribute('aria-pressed', 'true');
  /* a contagem dura 2,4 s: o que acontece nela é anotado dentro da página, sem depender da demora do teste */
  await tab(page, T => {
    T.api.tickPosition = 3840 + 2000; /* no meio do 2º compasso */
    window.__visto = [];
    setInterval(() => {
      const n = document.getElementById('entrada');
      if (!n.hidden && __visto.at(-1)?.n !== n.textContent) __visto.push({ n: n.textContent, tick: Math.round(T.api.tickPosition / 10) * 10, tocando: T.api.playerState === 1, botao: document.getElementById('tabPlay').getAttribute('aria-label') });
    }, 20);
    /* quando o 2º compasso (que começa em 2,4 s) soou */
    T.api.playerPositionChanged.on(e => { if (!e.isSeek) window.__som ||= performance.now() - (e.currentTime - 2400); });
    return 1;
  });
  await page.locator('#tabPlay').click();
  await expect.poll(() => tocando(page)).toBe(true);
  await expect(numero(page)).toBeHidden();
  /* o cursor espera no começo do compasso, e o modo estudo já entrou */
  expect(await page.evaluate(() => __visto)).toEqual(['1', '2', '3', '4'].map(n => ({ n, tick: 3840, tocando: false, botao: 'Pausar' })));
  await expect(page.locator('html')).toHaveClass(/\bestudo\b/);
  await expect.poll(() => page.evaluate(() => !!window.__som)).toBe(true);
  const c = await cliques(page), som = await page.evaluate(() => __som);
  expect(c.map(x => x.f === c[0].f)).toEqual([true, false, false, false]);
  for (let i = 1; i < 4; i++) expect(Math.abs(c[i].t - c[i - 1].t - 600)).toBeLessThan(20);
  expect(Math.abs(som - c[3].t - 600)).toBeLessThan(120); /* entra um tempo depois do 4 */
  /* pausar e recarregar: a escolha fica lembrada */
  await page.locator('#zPlay').click();
  await expect.poll(() => tocando(page)).toBe(false);
  await page.reload();
  await abrirGp(page);
  await expect(page.locator('#tabConta')).toHaveAttribute('aria-pressed', 'true');
});

test('segue a velocidade da tab, e tocar de novo, parar ou desligar desiste', async ({ page }) => {
  await abrirGp(page);
  await page.locator('#tabConta').click();
  await page.locator('#tabRate').selectOption('0.5');
  await page.locator('#tabPlay').click();
  await expect(numero(page)).toBeVisible();
  const c = await cliques(page);
  expect(Math.abs(c[1].t - c[0].t - 1200)).toBeLessThan(20);
  await page.locator('#zPlay').click();
  await expect(numero(page)).toBeHidden();
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Tocar');
  await page.locator('#zExit').click();
  for (const b of ['#tabStop', '#tabConta']) {
    await page.locator('#tabPlay').click();
    await expect(numero(page)).toBeVisible();
    await page.locator(b).click();
    await expect(numero(page)).toBeHidden();
    await expect(page.locator('#tabPlay')).toHaveAttribute('aria-label', 'Tocar');
  }
  await page.waitForTimeout(5000);
  expect(await tocando(page)).toBe(false);
  /* desligada: toca na hora */
  await page.locator('#tabPlay').click();
  await expect.poll(() => tocando(page), { timeout: 1000 }).toBe(true);
  await expect(numero(page)).toBeHidden();
});

test('abrir uma cifra no meio da contagem desiste', async ({ page }) => {
  await abrirGp(page);
  await page.locator('#tabConta').click();
  await page.locator('#tabPlay').click();
  await expect(numero(page)).toBeVisible();
  await page.locator('#zExit').click();
  await page.locator('#pickBtn').click();
  await page.locator('#pickDemo').click();
  await expect(page.locator('#tabbar')).toBeHidden();
  await expect(numero(page)).toBeHidden();
});

test('anacruse: a conta segue até o tempo em que ela entra', async ({ page }) => {
  await abrir(page, 'Anacruse.musicxml', xml([3, 4], [1, 3, 3]));
  await page.locator('#tabConta').click();
  await page.locator('#tabPlay').click();
  await expect.poll(() => tocando(page)).toBe(true);
  /* 1, 2, 3, 1, 2 e a nota entra no 3 */
  const c = await cliques(page);
  expect(c.map(x => x.f === c[0].f)).toEqual([true, false, false, true, false]);
});

test('"Com a música": conta no andamento da gravação e a música entra no começo do compasso', async ({ page }) => {
  await enviarPasta(page, 'dirInput', [['Cifras/Tab de Teste.gp', GP, ''], ['Cifras/Tab de Teste.mp3', MP3, 'audio/mpeg']]);
  /* a gravação começa em 1 s e é mais lenta que o arquivo: 3 s por compasso, em vez de 2,4 s */
  await page.evaluate(() => localStorage.setItem('ce_cifra:Tab de Teste.gp', JSON.stringify({ sinc: [0, 1, 2, 3].map(i => ({ barIndex: i, barPosition: 0, barOccurence: 0, millisecondOffset: 1000 + i * 3000 })) })));
  await page.locator('#tree button.f.tab').click();
  await desenhada(page);
  await page.locator('#tabSom').selectOption('musica');
  await expect(page.locator('#tabConta')).toBeVisible();
  await expect(page.locator('#tabTime')).toHaveText(/^0:00 \/ \d+:\d\d$/);
  await page.locator('#tabConta').click();
  const mp3 = fn => page.locator('#audio').evaluate(fn);
  await mp3(a => { a.currentTime = 5.5; }); /* no meio do 2º compasso, que começa em 4 s */
  await expect(page.locator('#tabTime')).toHaveText(/^0:05/);
  await page.waitForTimeout(200);
  await page.locator('#tabPlay').click();
  await expect(numero(page)).toHaveText('1');
  expect(await mp3(a => a.paused)).toBe(true);
  expect(await mp3(a => a.currentTime)).toBeCloseTo(4, 1);
  await expect.poll(() => mp3(a => a.paused)).toBe(false);
  await expect(numero(page)).toBeHidden();
  const c = await cliques(page), play = await page.evaluate(() => __plays.at(-1));
  expect(c).toHaveLength(4);
  expect(Math.abs(c[1].t - c[0].t - 750)).toBeLessThan(20);
  expect(Math.abs(play - c[3].t - 750)).toBeLessThan(120);
  /* o botão da própria coluna da música toca na hora */
  await page.locator('#zExit').click();
  await page.locator('#fPlay').click();
  await expect.poll(() => mp3(a => a.paused)).toBe(true);
  await page.locator('#fPlay').click();
  await expect.poll(() => mp3(a => a.paused), { timeout: 1000 }).toBe(false);
  await expect(numero(page)).toBeHidden();
});

test('"Com a música": voltar 10 s durante a contagem desiste dela e muda o lugar da música', async ({ page }) => {
  await enviarPasta(page, 'dirInput', [['Cifras/Tab de Teste.gp', GP, ''], ['Cifras/Tab de Teste.mp3', MP3, 'audio/mpeg']]);
  await page.locator('#tree button.f.tab').click();
  await desenhada(page);
  await page.locator('#tabSom').selectOption('musica');
  await expect(page.locator('#tabTime')).toHaveText(/^0:00 \/ \d+:\d\d$/);
  await page.locator('#tabConta').click();
  const mp3 = fn => page.locator('#audio').evaluate(fn);
  await mp3(a => { a.currentTime = 30; });
  await expect(page.locator('#tabTime')).toHaveText(/^0:30/);
  await page.locator('#tabPlay').click();
  await expect(numero(page)).toBeVisible();
  await page.locator('#fBack').click();
  await expect(numero(page)).toBeHidden();
  await page.waitForTimeout(3500); /* mais que o compasso inteiro: a música não pode entrar sozinha */
  expect(await mp3(a => a.paused)).toBe(true);
  expect(await mp3(a => a.currentTime)).toBeLessThan(21);
});
