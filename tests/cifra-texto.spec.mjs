// Cifra em texto: conversão do PDF, painel, correções guardadas, baixar e "Esquecer".
import { test, expect, VOLTOU, abrirExemplo, pdfDeTexto } from './fixtures.mjs';
import { pagina, pdfDeImagem } from './grade-em-imagem.mjs';
import { readFile } from 'node:fs/promises';

const LETRA = ['Musica de Teste'];
for (const v of ['Abro a janela devagar', 'Vejo a rua clarear', 'Pego o meu violao', 'Canto junto o refrao', 'Passa o dia sem parar', 'Volta a noite pra ficar']) LETRA.push('C            G7', v);
test.use({ storage: VOLTOU });
test.beforeEach(async ({ page }) => { await page.goto('/'); });

const enviar = (page, name, buffer) => page.locator('#pdfInput').setInputFiles({ name, mimeType: 'application/pdf', buffer });
async function abrirLetra(page) {
  await enviar(page, 'Teste.pdf', pdfDeTexto(LETRA));
  await expect(page.locator('#pdfName')).toHaveText('Teste');
}
/* no celular e no tablet estreito o botão fica no menu ⋮ */
async function verTexto(page) {
  if (await page.locator('#maisBtn').isVisible()) await page.locator('#maisBtn').click();
  await page.locator('#txtBtn').click();
  await expect(page.locator('.cxPainel [data-a=editar]')).toBeEnabled({ timeout: 30_000 });
}
const area = page => page.getByLabel('Texto da cifra');

test('cifra com letra vira texto, a correção fica guardada e volta ao reabrir', async ({ page }) => {
  await abrirLetra(page);
  await verTexto(page);
  await expect(page.locator('.cxFolha .cxA')).toHaveCount(6);
  await expect(page.locator('.cxFolha .cxA').first()).toContainText('G7');
  await expect(page.locator('.cxPainel [data-a=volta]')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('ce_texto:Teste.pdf'))).toBeNull();

  await page.locator('.cxPainel [data-a=editar]').click();
  await expect(area(page)).toHaveValue(/\[C\]Abro a/);
  await area(page).fill('{title: Minha versão}\n[Dm7]Abro a [Xis]janela\n');
  await expect(page.locator('.cxAv')).toHaveText('Linha 2: acorde desconhecido: Xis');
  await area(page).fill('{title: Minha versão}\n[Dm7]Abro a [E7]janela\n');
  await expect(page.locator('.cxAv')).toBeHidden();
  /* fechar logo depois de digitar não perde nada */
  await page.locator('.cxPainel [data-a=fechar]').click();
  await expect(page.locator('.cxPainel')).toHaveCount(0);
  await expect(page.locator('.sheet')).toBeVisible();

  await page.reload();
  await abrirLetra(page);
  await verTexto(page);
  await expect(page.locator('.cxFolha h2')).toHaveText('Minha versão');
  await expect(page.locator('.cxFolha')).toContainText('Dm7');

  /* volta ao que foi convertido: pede um segundo toque, porque apaga o que a pessoa escreveu */
  const volta = page.locator('.cxPainel [data-a=volta]');
  await volta.click();
  await expect(volta).toHaveText('Apagar mesmo?');
  await expect(page.locator('.cxFolha h2')).toHaveText('Minha versão');
  await volta.click();
  await expect(page.locator('.cxFolha .cxA')).toHaveCount(6);
  expect(await page.evaluate(() => localStorage.getItem('ce_texto:Teste.pdf'))).toBeNull();
});

test('partitura vira grade de compassos e baixa em ChordPro', async ({ page }) => {
  await abrirExemplo(page);
  /* o exemplo já abre tocando, e o modo estudo esconde a barra do PDF */
  await page.locator('#zExit').click();
  await verTexto(page);
  await expect(page.locator('.cxFolha .cxC').first()).toBeVisible();
  await expect(page.locator('.cxFolha .cxAb').first()).toBeVisible();
  const espera = page.waitForEvent('download');
  await page.locator('.cxPainel [data-a=baixar]').click();
  const arq = await espera;
  expect(arq.suggestedFilename()).toMatch(/\.cho$/);
  const txt = await readFile(await arq.path(), 'utf8');
  expect(txt).toMatch(/\{start_of_grid\}\n[\s\S]*\|: /);
  expect(txt).toMatch(/\|1 .*:\|2 /);
  /* o exemplo é do LilyPond: o bemol vem da fonte de música dele, com um código que só serve naquele PDF */
  expect(txt).toMatch(/\| F7 \| Bb \|\n\| Bbm \|/);
});

test('grade escaneada: lê os acordes da imagem mesmo sem o OCR', async ({ page }) => {
  const papel = { W: 1400, H: 1981, x: 100 };
  const { img } = pagina([['GC'], ['GA', 'Gm', 'p7'], ['GF', 'p7'], ['GE', 'p7'], ['GG', 'p7'], ['GC']], { ...papel, y1: 400 });
  const linha2 = pagina([['GD', 'Gm'], ['GG', 'p7'], ['GC'], ['GA', 'p7'], ['GD', 'p7'], ['GG']], { ...papel, y1: 560 }).img;
  linha2.d.forEach((v, i) => { if (v) img.d[i] = v; });
  await enviar(page, 'GRADE - FULANO.pdf', pdfDeImagem(img));
  await expect(page.locator('#pdfName')).toHaveText('GRADE - FULANO');
  await verTexto(page);
  await expect(page.locator('.cxFolha h2')).toHaveText('GRADE');
  await expect(page.locator('.cxFolha .cxC')).toHaveText(['C', 'Am7', 'F7', 'E7', 'G7', 'C', 'Dm', 'G7', 'C', 'A7', 'D7', 'G']);
  await expect(page.locator('.cxBar small')).toContainText('lidos da imagem');
});

test('muda o tom: sobe, desce, fica guardado, baixa no tom novo e edita no original', async ({ page }) => {
  await abrirLetra(page);
  await verTexto(page);
  const tom = page.locator('.cxTom [data-a=original]'), sobe = page.getByRole('button', { name: 'Subir meio tom' }), desce = page.getByRole('button', { name: 'Descer meio tom' });
  const acordes = page.locator('.cxFolha .cxA').first();
  await expect(tom).toHaveText('Tom C');
  await expect(tom).toBeDisabled();
  await desce.click();
  await expect(tom).toHaveText('Tom B −1');
  await expect(acordes).toContainText('F#7');
  await sobe.click(); await sobe.click();
  await expect(tom).toHaveText('Tom Db +1');
  await expect(acordes).toContainText('Ab7');
  expect(await page.evaluate(() => localStorage.getItem('ce_tom:Teste.pdf'))).toBe('1');
  /* mudar o tom não conta como correção da cifra */
  expect(await page.evaluate(() => localStorage.getItem('ce_texto:Teste.pdf'))).toBeNull();

  const espera = page.waitForEvent('download');
  await page.locator('.cxPainel [data-a=baixar]').click();
  const arq = await espera;
  expect(arq.suggestedFilename()).toBe('Teste (tom Db).cho');
  expect(await readFile(await arq.path(), 'utf8')).toMatch(/\[Db\]Abro a.*\[Ab7\]/);

  /* editando, a cifra volta ao tom original, que é o que está escrito no texto */
  const editar = page.locator('.cxPainel [data-a=editar]');
  await editar.click();
  await expect(area(page)).toHaveValue(/\[C\]Abro a/);
  await expect(tom).toHaveText('Tom C');
  await expect(sobe).toBeDisabled();
  await expect(page.locator('.cxBar small')).toContainText('tom original');
  await area(page).fill('{key: C}\n[C]Abro a [F]janela\n');
  await editar.click();
  await expect(acordes).toContainText('Gb');
  await expect(page.locator('.cxInf')).toHaveText('Tom: Db');

  await page.reload();
  await abrirLetra(page);
  await verTexto(page);
  await expect(tom).toHaveText('Tom Db +1');
  await tom.click();
  await expect(tom).toHaveText('Tom C');
  await expect(acordes).toContainText('F');
  expect(await page.evaluate(() => localStorage.getItem('ce_tom:Teste.pdf'))).toBeNull();
});

test('PDF sem acordes: avisa e deixa escrever; abrir outra cifra fecha o painel', async ({ page }) => {
  await enviar(page, 'Carta.pdf', pdfDeTexto(['Uma carta comum', 'sem nenhum acorde', 'so texto corrido']));
  await expect(page.locator('#pdfName')).toHaveText('Carta');
  await verTexto(page);
  await expect(page.locator('.cxFolha')).toContainText('Não encontrei acordes');
  await expect(page.locator('.cxTom')).toBeHidden();
  await page.locator('.cxPainel [data-a=editar]').click();
  await expect(area(page)).toHaveValue(/\{title: /);
  await abrirLetra(page);
  await expect(page.locator('.cxPainel')).toHaveCount(0);
  await expect(page.locator('#txtBtn')).toHaveAttribute('aria-pressed', 'false');
});

test('"Esquecer" apaga também a cifra em texto, mesmo com o painel aberto', async ({ page }) => {
  await abrirLetra(page);
  await verTexto(page);
  await page.locator('.cxPainel [data-a=editar]').click();
  await area(page).fill('[C]Outra coisa');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ce_texto:Teste.pdf'))).toBe('[C]Outra coisa');
  if (await page.locator('#maisBtn').isVisible()) await page.locator('#maisBtn').click();
  await page.locator('#memBtn').click();
  await expect(page.locator('#memList')).toContainText('Cifra em texto com as suas correções');
  await page.locator('#memForget').click();
  await page.locator('#memConfirm button[value=ok]').click();
  await expect(page.locator('.cxPainel')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ce_texto:Teste.pdf'))).toBeNull();
});
