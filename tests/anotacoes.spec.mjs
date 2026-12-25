// Anotações por cima da cifra (js/anotacoes.js): caneta, marca-texto, texto, borracha, desfazer, toque e caneta do tablet,
// zoom, giro e memória por cifra. A sincronização entre aparelhos está em nuvem.spec.mjs.
import { test, expect, VOLTOU, abrirExemplo, audio, pdfDeTexto } from './fixtures.mjs';

test.use({ storage: VOLTOU });
const CHAVE = 'ce_anot:Chorinho de Boas-Vindas.pdf';
const guardado = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{"v":[]}').v, CHAVE);
const abrir = async page => { await abrirExemplo(page); await audio.pausar(page); if (await page.locator('html.estudo').count()) await page.locator('#zExit').click(); };
const ponto = async (page, fx, fy) => { const r = await page.locator('.pg').first().boundingBox(); return [r.x + r.width * fx, r.y + r.height * fy]; };
async function riscar(page, a, b) {
  const [x0, y0] = await ponto(page, ...a), [x1, y1] = await ponto(page, ...b);
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2 + 6, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up();
}
const ferramenta = (page, nome) => page.locator('#anotBar').getByRole('button', { name: nome, exact: true }).click();
/* dedo ou caneta: o Playwright não arrasta com eles, então os eventos vão direto para a página */
const toque = (page, tipo, id, ev, fx, fy) => page.evaluate(([tipo, id, ev, fx, fy]) => {
  const s = document.querySelector('.anots'), r = s.getBoundingClientRect();
  s.setPointerCapture = () => {};
  s.dispatchEvent(new PointerEvent('pointer' + ev, { bubbles: true, cancelable: true, pointerId: id, pointerType: tipo, button: ev === 'move' ? -1 : 0, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
}, [tipo, id, ev, fx, fy]);

test('desenha, destaca, escreve, desfaz, apaga e tudo volta ao reabrir a cifra', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await expect(page.locator('#anotBar')).toBeHidden();
  await page.locator('#anotBtn').click();
  await riscar(page, [0.2, 0.1], [0.5, 0.1]);
  await expect(page.locator('.anots .an-c')).toHaveCount(1);
  await ferramenta(page, 'Marca-texto');
  await page.locator('#anCores button').nth(3).click();
  await riscar(page, [0.2, 0.2], [0.6, 0.2]);
  await expect(page.locator('.anots .an-m')).toHaveAttribute('stroke', '#ff8ac4');

  await ferramenta(page, 'Texto');
  await page.mouse.click(...await ponto(page, 0.3, 0.3));
  await page.locator('.anCampo').fill('repetir 2x ');
  await page.locator('#anBaixo').click(); await page.locator('#anCima').click();
  await page.locator('#anMaior').click();
  await expect(page.locator('.anCampo')).toHaveValue('repetir 2x ↓↑');
  await page.mouse.click(...await ponto(page, 0.7, 0.35)); /* fora: termina, sem começar outro */
  await expect(page.locator('.anCampo')).toHaveCount(0);
  await expect(page.locator('.anots text')).toHaveText('repetir 2x ↓↑');
  let v = await guardado(page);
  expect(v.map(a => a.k)).toEqual(['c', 'm', 't']);
  expect(v[2]).toMatchObject({ z: 18, c: 1, p: 0 });

  /* arrastar move; tocar abre para mudar */
  const cx = page.locator('.anots text'), b0 = await cx.boundingBox();
  await page.mouse.move(b0.x + 10, b0.y + 8); await page.mouse.down(); await page.mouse.move(b0.x + 70, b0.y + 48, { steps: 5 }); await page.mouse.up();
  const b1 = await cx.boundingBox();
  expect(Math.abs(b1.x - b0.x - 60)).toBeLessThan(3); expect(Math.abs(b1.y - b0.y - 40)).toBeLessThan(3);
  await page.mouse.click(b1.x + 10, b1.y + 8);
  await page.locator('.anCampo').fill('dedilhado');
  await page.keyboard.press('Escape');
  await expect(cx).toHaveText('dedilhado');
  await expect(page.locator('#anotBar')).toBeVisible(); /* o Esc só fechou o texto */

  await ferramenta(page, 'Borracha');
  await riscar(page, [0.35, 0.07], [0.35, 0.13]);
  await expect(page.locator('.anots .an-c')).toHaveCount(0);
  await expect(page.locator('.anots .an-m')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.anots .an-c')).toHaveCount(1);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.anots .an-c')).toHaveCount(0);
  await page.locator('#anLimpa').click();
  await expect(page.locator('.anots :is(path,text)')).toHaveCount(0);
  await page.locator('#anVolta').click();
  await expect(page.locator('.anots :is(path,text)')).toHaveCount(2);
  await page.locator('#anFim').click();
  await expect(page.locator('#anotBar')).toBeHidden();

  await page.reload(); await abrir(page);
  await expect(page.locator('.anots text')).toHaveText('dedilhado');
  await expect(page.locator('.anots .an-m')).toHaveCount(1);
  /* fora do modo, riscar a cifra não desenha nada */
  await riscar(page, [0.2, 0.5], [0.5, 0.5]);
  expect(await guardado(page)).toHaveLength(2);
});

test('a barra não muda de altura ao trocar de ferramenta e cabe na tela', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.locator('#anotBtn').click();
  /* a letra de outros sistemas é mais larga que a daqui */
  await page.addStyleTag({ content: '.anotbar button{letter-spacing:1px}' });
  for (const [w, h] of [[1400, 900], [1180, 820], [820, 1180], [390, 780], [360, 740], [844, 390]]) {
    await page.setViewportSize({ width: w, height: h });
    const alt = [];
    for (const m of ['c', 't', 'b']) { await page.locator(`#anotBar [data-m=${m}]`).click(); alt.push((await page.locator('#anotBar').boundingBox()).height); }
    expect(new Set(alt).size, w + 'x' + h + ': ' + alt).toBe(1);
    expect(alt[0], w + 'x' + h).toBeLessThan(w < 500 ? 95 : 60);
    /* deitado a barra rola para o lado, com o Pronto sempre à vista */
    if (h > 500) expect(await page.locator('#anotBar').evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0);
    await expect(page.locator('#anFim')).toBeInViewport({ ratio: 1 });
  }
});

test('"Esquecer" lista e apaga as anotações, inclusive o texto que estava sendo escrito', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.locator('#anotBtn').click();
  await riscar(page, [0.2, 0.1], [0.5, 0.1]);
  await ferramenta(page, 'Texto');
  await page.mouse.click(...await ponto(page, 0.3, 0.3));
  await page.locator('.anCampo').fill('levada');
  await page.locator('#memBtn').click();
  await expect(page.locator('#memList')).toContainText('1 anotação');
  await page.locator('#memForget').click();
  await page.locator('#memConfirm button[value=ok]').click();
  await expect(page.locator('#syncInfo')).toContainText('voltou ao jeito original');
  await expect(page.locator('.anots :is(path,text)')).toHaveCount(0);
  expect(await page.evaluate(k => localStorage.getItem(k), CHAVE)).toBeNull();
});

test('acompanham o zoom e o giro, e dá para anotar com a página girada', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.locator('#anotBtn').click();
  await riscar(page, [0.2, 0.1], [0.5, 0.1]);
  const lugar = async sel => { const a = await page.locator(sel).boundingBox(), p = await page.locator('.pg').first().boundingBox(); return [(a.x + a.width / 2 - p.x) / p.width, (a.y + a.height / 2 - p.y) / p.height]; };
  const perto = (a, b) => { expect(Math.abs(a[0] - b[0])).toBeLessThan(0.01); expect(Math.abs(a[1] - b[1])).toBeLessThan(0.01); };
  const [x, y] = await lugar('.an-c');
  await page.locator('#zoomIn').click();
  perto(await lugar('.an-c'), [x, y]);
  await page.locator('#rotBtn').click(); /* anti-horário */
  await expect.poll(async () => (await lugar('.an-c'))[0]).toBeCloseTo(y, 1);
  perto(await lugar('.an-c'), [y, 1 - x]);
  /* escrito com a página girada: fica em pé para quem lê assim, no lugar do toque */
  await ferramenta(page, 'Texto');
  await page.mouse.click(...await ponto(page, 0.3, 0.2));
  await page.locator('.anCampo').fill('em pé e bem comprido');
  await page.locator('#anFim').click();
  const t = await page.locator('.anots text').boundingBox();
  expect(t.width).toBeGreaterThan(t.height * 2);
  const [px, py] = await ponto(page, 0.3, 0.2);
  expect(Math.abs(t.x - px)).toBeLessThan(6); expect(Math.abs(t.y + t.height / 2 - py)).toBeLessThan(12);
});

test('texto comprido perto da borda quebra e cabe na página', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.locator('#anotBtn').click(); await ferramenta(page, 'Texto');
  await page.mouse.click(...await ponto(page, 0.95, 0.2));
  await page.locator('.anCampo').fill('Na segunda vez toca a introdução inteira com dedilhado bem leve e só depois entra a levada do refrão, com a mão direita abafando as cordas');
  await page.locator('#anFim').click();
  expect(await page.locator('.anots tspan').count()).toBeGreaterThan(1);
  const t = await page.locator('.anots text').boundingBox(), p = await page.locator('.pg').first().boundingBox();
  expect(t.x).toBeGreaterThanOrEqual(p.x - 1); expect(t.x + t.width).toBeLessThanOrEqual(p.x + p.width + 1);
});

test('toque: caneta e um dedo desenham, dois dedos rolam; a mão apoiada não risca, não apaga e não rola', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.locator('#anotBtn').click();
  const topo = () => page.locator('.sheet').evaluate(e => e.scrollTop), tracos = page.locator('.anots .an-c');
  await toque(page, 'touch', 11, 'down', 0.2, 0.2); await toque(page, 'touch', 11, 'move', 0.4, 0.2); await toque(page, 'touch', 11, 'up', 0.4, 0.2);
  await expect(tracos).toHaveCount(1);
  /* dois dedos: o risco começado pelo primeiro não fica */
  await toque(page, 'touch', 11, 'down', 0.2, 0.4); await toque(page, 'touch', 12, 'down', 0.4, 0.4);
  await toque(page, 'touch', 11, 'move', 0.2, 0.3); await toque(page, 'touch', 12, 'move', 0.4, 0.3);
  expect(await topo()).toBeGreaterThan(20);
  await toque(page, 'touch', 11, 'up', 0.2, 0.3); await toque(page, 'touch', 12, 'up', 0.4, 0.3);
  await expect(tracos).toHaveCount(1);
  /* a mão encosta antes da caneta, e mexe enquanto se escreve e logo depois */
  const antes = await topo();
  await toque(page, 'touch', 13, 'down', 0.6, 0.5); await toque(page, 'touch', 13, 'move', 0.62, 0.5);
  await toque(page, 'pen', 20, 'down', 0.3, 0.3); await toque(page, 'touch', 13, 'move', 0.6, 0.45); await toque(page, 'touch', 15, 'down', 0.7, 0.5);
  await toque(page, 'pen', 20, 'move', 0.5, 0.3); await toque(page, 'touch', 15, 'move', 0.7, 0.45); await toque(page, 'pen', 20, 'up', 0.5, 0.3);
  await toque(page, 'touch', 13, 'up', 0.6, 0.45); await toque(page, 'touch', 15, 'up', 0.7, 0.45);
  expect(await topo()).toBe(antes);
  await expect(tracos).toHaveCount(2);
  /* passado um instante, o dedo volta a desenhar */
  await page.waitForTimeout(800);
  await toque(page, 'touch', 14, 'down', 0.3, 0.6); await toque(page, 'touch', 14, 'move', 0.3, 0.5); await toque(page, 'touch', 14, 'up', 0.3, 0.5);
  expect(await topo()).toBe(antes);
  await expect(tracos).toHaveCount(3);
  /* com a borracha, o que a mão apagou antes da caneta volta */
  await ferramenta(page, 'Borracha');
  await toque(page, 'touch', 16, 'down', 0.3, 0.55);
  await expect(tracos).toHaveCount(2);
  await toque(page, 'pen', 20, 'down', 0.8, 0.9); await toque(page, 'pen', 20, 'up', 0.8, 0.9); await toque(page, 'touch', 16, 'up', 0.3, 0.55);
  await expect(tracos).toHaveCount(3);
});

/* toque de verdade (pelo Chrome, que rolaria a página), diferente do toque() acima, que só avisa o app */
async function arrastarDedo(page, [x0, y0], [x1, y1]) {
  const c = await page.context().newCDPSession(page), ev = (type, ...p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p });
  await ev('touchStart', { x: x0, y: y0 });
  for (let i = 1; i <= 10; i++) await ev('touchMove', { x: x0 + (x1 - x0) * i / 10, y: y0 + (y1 - y0) * i / 10 });
  await ev('touchEnd'); await c.detach();
}
test('num navegador que ignora o touch-action (Safari do iPad), o dedo desenha em vez de rolar', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.addStyleTag({ content: '*{touch-action:auto!important}' });
  const topo = () => page.locator('.sheet').evaluate(e => e.scrollTop), risco = async () => arrastarDedo(page, await ponto(page, 0.3, 0.4), await ponto(page, 0.35, 0.15));
  await page.locator('#anotBtn').click();
  await risco();
  await expect(page.locator('.anots .an-c')).toHaveCount(1);
  expect((await page.locator('.anots .an-c').boundingBox()).height).toBeGreaterThan(100); /* o risco inteiro, não só o começo */
  expect(await topo()).toBe(0);
  /* fora do modo, o dedo volta a rolar a cifra */
  await page.locator('#anFim').click();
  await risco();
  await expect.poll(topo).toBeGreaterThan(50);
  expect(await guardado(page)).toHaveLength(1);
});

test('anotando, as barras de rolagem ficam na tela e rolam a cifra ao arrastar', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  const lugar = () => page.locator('.sheet').evaluate(e => [e.scrollLeft, e.scrollTop]), pe = page.locator('.anRol:not(.deitada)'), deitada = page.locator('.anRol.deitada');
  await expect(page.locator('.anRol')).toHaveCount(0);
  await page.locator('#anotBtn').click();
  await expect(pe).toBeVisible(); await expect(deitada).toBeHidden(); /* a página cabe na largura */
  const meio = async b => { const r = await b.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  let [x, y] = await meio(pe);
  await arrastarDedo(page, [x, y], [x, y + 100]);
  expect((await lugar())[1]).toBeGreaterThan(100);
  expect(Math.abs((await meio(pe))[1] - y - 100)).toBeLessThan(3); /* a barra segue a caneta */
  [x, y] = await meio(pe);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 2000, { steps: 4 }); await page.mouse.up();
  expect(await page.locator('.sheet').evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
  for (let i = 0; i < 6; i++) await page.locator('#zoomIn').click();
  await expect(deitada).toBeVisible();
  const antes = (await lugar())[0]; [x, y] = await meio(deitada);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y, { steps: 4 }); await page.mouse.up();
  expect((await lugar())[0]).toBeGreaterThan(antes + 20);
  expect(await guardado(page)).toHaveLength(0);
  /* no modo estudo, o menu flutuante não cobre o fim das barras */
  await page.locator('#zHead').click();
  await page.locator('.sheet').evaluate(e => e.scrollTo(e.scrollWidth, e.scrollHeight));
  await expect(page.locator('#zbar')).toBeVisible();
  const z = await page.locator('#zbar').boundingBox(), v = await pe.boundingBox(), d = await deitada.boundingBox();
  expect(z.x + z.width).toBeLessThanOrEqual(v.x + 5); expect(z.y + z.height).toBeLessThanOrEqual(d.y + 5);
  await page.locator('#anotBar #anFim').click();
  await expect(page.locator('.anRol')).toHaveCount(0);
});

test('anotando, a cifra não rola com a música; Marcar, Roteiro e TEXTO encerram o modo', async ({ page }) => {
  await page.goto('/'); await abrirExemplo(page);
  await expect(page.locator('html.estudo')).toHaveCount(1); /* a música abriu o modo estudo: dá para anotar dali */
  if (await page.locator('#zbar.min').count()) await page.locator('#zMore').click();
  await page.locator('#zbar').hover(); await page.locator('#zAnot').click();
  await expect(page.locator('#anotBar')).toBeVisible();
  await audio.irPara(page, 40);
  await page.waitForTimeout(800);
  expect(await page.locator('.sheet').evaluate(e => e.scrollTop)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#anotBar')).toBeHidden();
  await expect(page.locator('html.estudo')).toHaveCount(1);
  await expect.poll(() => page.locator('.sheet').evaluate(e => e.scrollTop)).toBeGreaterThan(0);
  await audio.pausar(page); await page.locator('#zExit').click();
  await expect(page.locator('#roteiro')).toBeVisible({ timeout: 30_000 });
  for (const [sai, volta] of [['#roteiro', '#roteiro'], ['#txtBtn', '#txtBtn']]) {
    await page.locator('#anotBtn').click();
    await expect(page.locator('#anotBar')).toBeVisible();
    await page.locator(sai).click();
    await expect(page.locator('#anotBar')).toBeHidden();
    await page.locator(volta).click();
  }
  /* com o texto aberto, ANOTAR volta para o PDF */
  await page.locator('#txtBtn').click(); await page.locator('#anotBtn').click();
  await expect(page.locator('.cxPainel')).toHaveCount(0);
  await expect(page.locator('#anotBar')).toBeVisible();
});

test('abrir outra cifra guarda o texto na cifra certa', async ({ page }) => {
  await page.goto('/'); await abrir(page);
  await page.locator('#anotBtn').click(); await ferramenta(page, 'Texto');
  await page.mouse.click(...await ponto(page, 0.3, 0.3));
  await page.locator('.anCampo').fill('da primeira');
  await page.locator('#pdfInput').setInputFiles({ name: 'Outra.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(['C G7', 'Primeira linha', 'F C', 'Segunda linha']) });
  await expect(page.locator('#pdfName')).toHaveText('Outra');
  await expect(page.locator('#anotBar')).toBeHidden();
  await expect.poll(async () => (await guardado(page)).map(a => a.t)).toEqual(['da primeira']);
  await expect(page.locator('.anots text')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ce_anot:Outra.pdf'))).toBeNull();
});
