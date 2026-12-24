// Dicionário de acordes: o diálogo e o diagrama que abre em cima de um acorde da cifra (PDF e texto).
import { test, expect, VOLTOU, pdfDeTexto, abrirExemplo, audio } from './fixtures.mjs';

const LETRA = ['Musica de Teste'];
for (const v of ['Abro a janela devagar', 'Vejo a rua clarear', 'Pego o meu violao', 'A noite vem me visitar']) LETRA.push('C            G7', v, 'Am7        D/F#', v);
test.use({ storage: VOLTOU });
test.beforeEach(async ({ page }) => { await page.goto('/'); });

const pop = page => page.locator('#acPop'), noPdf = (page, ac) => page.locator(`.acs [data-ac="${ac}"]`).first();
const res = page => page.locator('#acRes');
async function abrirLetra(page) {
  await page.locator('#pdfInput').setInputFiles({ name: 'Teste.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(LETRA) });
  await expect(page.locator('#pdfName')).toHaveText('Teste');
  await expect(page.locator('.acs [data-ac]')).toHaveCount(16);
}

test('sem cifra: busca, nota, tipo e instrumento, que fica guardado', async ({ page }) => {
  await page.locator('#acBtn').click();
  await expect(res(page)).toContainText('Escolha uma nota');
  await page.locator('#acBusca').fill('am7');
  await expect(res(page).locator('h3')).toHaveText('Am7');
  await expect(res(page).locator('.dg').first()).toHaveAttribute('aria-label', /^Am7 no violão, posição 1 de \d: 6ª corda não toca; 5ª corda solta; 4ª corda casa 2/);
  /* trocar a nota mantém o tipo */
  await page.locator('#acNotas [data-n=D]').click();
  await expect(page.locator('#acBusca')).toHaveValue('Dm7');
  await page.locator('#acTipos').getByRole('button', { name: 'D7', exact: true }).click();
  await expect(res(page).locator('h3')).toHaveText('D7');
  await page.getByRole('button', { name: 'Cavaquinho' }).click();
  await expect(res(page).locator('.dg').first()).toHaveAttribute('aria-label', /^D7 no cavaquinho/);
  await page.locator('#acBusca').fill('xis');
  await expect(res(page)).toContainText('Não reconheci “xis”');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('#acBtn').click();
  await expect(page.locator('#acInst [aria-pressed=true]')).toHaveText('Cavaquinho');
});

test('na primeira vez vale o instrumento do afinador', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('ce_afin', '{"inst":"bandolim","la":440}'));
  await page.reload();
  await page.locator('#acBtn').click();
  await expect(page.locator('#acInst [aria-pressed=true]')).toHaveText('Bandolim');
});

test('com cifra aberta mostra os acordes dela; em texto, no tom escolhido', async ({ page }) => {
  await abrirLetra(page);
  await page.locator('#acBtn').click();
  await expect(res(page).locator('[data-ir] > b')).toHaveText(['C', 'G7', 'Am7', 'D/F#']);
  await res(page).locator('[data-ir="G7"]').click();
  await expect(res(page).locator('h3')).toHaveText('G7');
  await res(page).locator('[data-volta]').click();
  await expect(res(page).locator('[data-ir]')).toHaveCount(4);
  await page.locator('#acX').click();
  await page.locator('#txtBtn').click();
  await page.getByRole('button', { name: 'Subir meio tom' }).click();
  await page.locator('#acBtn').click();
  await expect(res(page).locator('[data-ir] > b').first()).toHaveText('Db');
});

test('mouse em cima do acorde do PDF abre o diagrama, sair fecha, clicar deixa aberto', async ({ page }) => {
  await abrirLetra(page);
  await noPdf(page, 'Am7').hover();
  await expect(pop(page)).toBeVisible();
  await expect(page.locator('#apNome')).toHaveText('Am7');
  /* dá para levar o mouse até a janelinha e mexer nela */
  await page.locator('#apProx').click();
  await expect(page.locator('#apConta')).toHaveText(/^2 de/);
  await page.keyboard.press('Escape');
  await expect(pop(page)).toBeHidden();
  await noPdf(page, 'C').hover();
  await expect(page.locator('#apNome')).toHaveText('C');
  await page.locator('#pdfName').hover();
  await expect(pop(page)).toBeHidden();
  await noPdf(page, 'D/F#').click();
  await page.locator('#pdfName').hover();
  await page.waitForTimeout(500);
  await expect(pop(page)).toBeVisible();
  await page.locator('#apInst').selectOption('bandolim');
  await expect(page.locator('#apBaixo')).toHaveText('O baixo em F# fica com o violão.');
  await page.locator('#apMais').click();
  await expect(pop(page)).toBeHidden();
  await expect(res(page).locator('h3')).toHaveText('D/F#');
});

test('letra que parece acorde não abre nada; a página girada continua valendo', async ({ page }) => {
  await abrirLetra(page);
  /* o "A" de "A noite vem" é letra: só os acordes têm área */
  await expect(page.locator('.acs [data-ac="A"]')).toHaveCount(0);
  const antes = await noPdf(page, 'C').boundingBox();
  await page.locator('#rotBtn').click();
  await expect.poll(async () => { const b = await noPdf(page, 'C').boundingBox(); return b && b.height > b.width === antes.width > antes.height; }).toBe(true);
  await noPdf(page, 'G7').hover();
  await expect(page.locator('#apNome')).toHaveText('G7');
});

test('com Marcar ou Roteiro ligado o clique continua sendo deles', async ({ page }) => {
  await abrirExemplo(page);
  await page.locator('#zExit').click();
  await audio.pausar(page);
  const a = page.locator('.acs [data-ac="Bb"]').first();
  await expect(a).toBeAttached({ timeout: 30_000 });
  await page.locator('#roteiro').click();
  await expect(a).toHaveCSS('pointer-events', 'none');
  await page.locator('#roteiro').click();
  await a.click();
  await expect(page.locator('#apNome')).toHaveText('Bb');
  await page.locator('#ritmoBtn').click();
  await page.locator('#markBtn').click();
  await expect(pop(page)).toBeHidden();
  await expect(a).toHaveCSS('pointer-events', 'none');
});

/* o tamanho menor foi pedido só para o PC */
for (const [onde, largura, toque] of [['PC', 190, false], ['tablet', 236, true]]) test.describe('tamanho no ' + onde, () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: toque, isMobile: toque });
  test(`janelinha com ${largura} px`, async ({ page }) => {
    await abrirLetra(page);
    /* sem a Inter o aparelho usa outra fonte, que pode ser mais larga: o rodapé tem que caber igual */
    await page.addStyleTag({ content: '#acPop, #acPop * { font-family: "DejaVu Sans", Verdana, sans-serif !important; letter-spacing: .4px }' });
    await noPdf(page, 'G7').click();
    await page.locator('#apInst').selectOption('cavaquinho');
    expect((await pop(page).boundingBox()).width).toBe(largura);
    expect(await page.locator('.apPe').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  });
});

test.describe('celular', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  test('toque perto do acorde abre embaixo, sem cobrir o acorde nem sair da tela', async ({ page }) => {
    await abrirLetra(page);
    const r = await noPdf(page, 'G7').boundingBox();
    await page.touchscreen.tap(r.x + r.width + 8, r.y + r.height / 2);
    await expect(page.locator('#apNome')).toHaveText('G7');
    const b = await pop(page).boundingBox();
    expect(b.x).toBe(0); expect(b.width).toBe(360); expect(Math.round(b.y + b.height)).toBe(640);
    for (const id of ['apX', 'apProx', 'apInst', 'apMais']) await expect(page.locator('#' + id)).toBeInViewport({ ratio: 1 });
    const g = await noPdf(page, 'G7').boundingBox();
    expect(g.y + g.height).toBeLessThan(b.y);
    await page.locator('#apX').tap();
    await expect(pop(page)).toBeHidden();
    await page.locator('#ferBtn').tap();
    await page.locator('#acBtn').tap();
    await expect(res(page).locator('[data-ir]')).toHaveCount(4);
    expect(await page.evaluate(() => document.getElementById('acRolar').scrollWidth <= document.getElementById('acRolar').clientWidth)).toBe(true);
  });
});
