// Cifra em texto: conversão do PDF, painel, correções guardadas, baixar e "Esquecer".
import { test, expect, VOLTOU, abrirExemplo, esperarCompassos, audio, pdfDeTexto } from './fixtures.mjs';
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
/* volta pelo botão que está na tela: o da barra do PDF ou, no celular e no modo estudo, o do painel */
const verPdf = page => page.locator('#txtBtn:visible, #vPdf:visible, .cxPainel [data-a=fechar]:visible').first().click();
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
  await expect(page.locator('#txtBtn')).toHaveText('PDF');
  await verPdf(page);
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

const rolado = page => page.locator('.cxFolha').evaluate(el => el.scrollTop);
const ligado = page => page.locator('.cxFolha .cxOn');
/* índice do compasso ou da linha em destaque */
const qual = page => page.evaluate(() => [...document.querySelectorAll('.cxFolha .cxC,.cxFolha .cxL')].indexOf(document.querySelector('.cxOn')));

test('partitura: o texto rola com a música e o compasso que toca fica em destaque', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 560 });
  await abrirExemplo(page);
  await page.locator('#zExit').click();
  await esperarCompassos(page);
  await verTexto(page);
  await audio.pausar(page);
  await audio.irPara(page, 0);
  await expect.poll(() => qual(page)).toBe(0);
  /* perto do fim: o mesmo acorde que o quadro do PDF marca, dentro da tela */
  await audio.irPara(page, 85);
  await expect.poll(() => qual(page)).toBeGreaterThan(20);
  await expect(ligado(page)).toBeInViewport({ ratio: 1 });
  expect(await rolado(page)).toBeGreaterThan(50);
  /* mudar o tom redesenha a cifra: o destaque continua no mesmo compasso */
  const n = await qual(page);
  await page.getByRole('button', { name: 'Subir meio tom' }).click();
  await expect.poll(() => qual(page)).toBe(n);

  /* rolar à mão pausa; depois volta sozinha */
  await audio.irPara(page, 80);
  await audio.tocar(page);
  await page.locator('.cxFolha').hover();
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(700);
  expect(await rolado(page)).toBeLessThan(30); /* o quadro que já estava em andamento ainda anda uns pixels */
  await expect.poll(() => rolado(page), { timeout: 8000 }).toBeGreaterThan(50);

  /* desligar a rolagem apaga o destaque e para de rolar */
  await page.locator('#scrollOn').evaluate(b => b.click());
  await expect(ligado(page)).toHaveCount(0);
  await audio.irPara(page, 0);
  await page.waitForTimeout(500);
  expect(await rolado(page)).toBeGreaterThan(50);
});

test('cifra com letra: segue a linha da música, também com linhas incluídas pela pessoa', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 560 });
  await abrirExemplo(page); /* deixa o áudio carregado */
  await page.locator('#zExit').click();
  await abrirLetra(page);
  /* o nome aparece antes da cifra, e a busca da música muda para a aba YouTube no fim: espera as duas coisas */
  await expect(page.locator('.sheet[aria-label="Cifra: Teste.pdf"] .pg canvas')).toBeVisible();
  await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#tabFile').click();
  await audio.pausar(page);
  await verTexto(page);
  /* o PDF de teste tem as letras na metade de cima da página: aos 20% da música toca a 3ª estrofe */
  await audio.irPara(page, 20);
  await expect(ligado(page)).toHaveCount(1);
  const verso = await ligado(page).innerText();
  await page.locator('.cxPainel [data-a=editar]').click();
  /* editando, a folha não anda */
  await expect(ligado(page)).toHaveCount(0);
  const txt = await area(page).inputValue();
  await area(page).fill(txt.replace('[C]Abro', 'Linha nova\nOutra linha nova\n[C]Abro'));
  await page.locator('.cxPainel [data-a=editar]').click();
  await expect(page.locator('.cxFolha')).toContainText('Outra linha nova');
  await expect.poll(async () => await ligado(page).count() && ligado(page).innerText()).toBe(verso);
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
  await expect(page.locator('#txtBtn')).toHaveText('TEXTO');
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

test.describe('letra, impressão e aviso do tom', () => {
  const pct = page => page.locator('#zoomPct');
  const letra = page => page.locator('.cxFolha .cxS b').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize));

  test('com o texto aberto, − e + mudam a letra, que fica guardada, e o zoom do PDF não muda', async ({ page }) => {
    await abrirLetra(page);
    /* antes de a página ser desenhada a caixa ainda tem o valor inicial */
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
    const zoom = await pct(page).inputValue(), guardado = await page.evaluate(() => localStorage.getItem('ce_zoom2'));
    await verTexto(page);
    await expect(pct(page)).toHaveValue('100%');
    const antes = await letra(page);
    await page.getByRole('button', { name: 'Aumentar a letra' }).click();
    await page.getByRole('button', { name: 'Aumentar a letra' }).click();
    await expect(pct(page)).toHaveValue('125%');
    expect(await letra(page) / antes).toBeCloseTo(1.25, 1);
    await pct(page).fill('999'); await pct(page).press('Enter'); await pct(page).blur();
    await expect(pct(page)).toHaveValue('250%');
    expect(await page.evaluate(() => document.querySelector('.cxFolha').scrollWidth <= document.querySelector('.cxFolha').clientWidth)).toBe(true);
    await verPdf(page);
    await expect(pct(page)).toHaveValue(zoom);
    expect(await page.evaluate(() => localStorage.getItem('ce_zoom2'))).toBe(guardado);
    await expect(page.getByRole('button', { name: 'Aumentar zoom' })).toBeVisible();
    await page.reload();
    await abrirLetra(page);
    await verTexto(page);
    await expect(pct(page)).toHaveValue('250%');
  });

  test('imprimir com o texto aberto leva para o papel só a cifra, no tom escolhido', async ({ page }) => {
    await abrirLetra(page);
    await verTexto(page);
    await page.locator('[data-a=sobe]').click(); await page.locator('[data-a=sobe]').click();
    /* com o editor aberto a tela volta ao tom original, mas o papel não */
    await page.locator('.cxPainel [data-a=editar]').click();
    await page.evaluate(() => { window.print = () => { window.impresso = document.title; }; });
    if (await page.locator('#maisBtn').isVisible()) await page.locator('#maisBtn').click();
    await page.locator('#printBtn').click();
    expect(await page.evaluate(() => window.impresso)).toBe('Teste (tom D)');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.cxPapel')).toBeVisible();
    await expect(page.locator('.app')).toBeHidden();
    await expect(page.locator('.cxPapel .cxInf')).toHaveText('Tom: D (original: C)');
    await expect(page.locator('.cxPapel .cxA').first()).toContainText('A7');
    await page.emulateMedia({ media: null });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await expect(page.locator('.cxPapel')).toHaveCount(0);
    await expect(page.locator('.app')).toBeVisible();
    /* de volta ao PDF, imprime o original */
    await verPdf(page);
    if (await page.locator('#maisBtn').isVisible()) await page.locator('#maisBtn').click();
    await page.locator('#printBtn').click();
    await expect(page.locator('body > iframe[src^=blob]')).toHaveCount(1);
    await expect(page.locator('.cxPapel')).toHaveCount(0);
  });

  test('o PDF avisa que está em outro tom e leva de volta para a cifra transposta', async ({ page }) => {
    await abrirLetra(page);
    const aviso = page.locator('#avTom');
    await expect(aviso).toBeHidden();
    await verTexto(page);
    await page.locator('[data-a=sobe]').click();
    await expect(aviso).toBeHidden();
    await verPdf(page);
    await expect(aviso).toContainText('PDF no tom original, C');
    await page.reload();
    await abrirLetra(page);
    await aviso.getByRole('button', { name: 'Ver em ' }).click();
    await expect(page.locator('.cxPainel [data-a=original]')).toContainText('+1');
    await page.locator('.cxPainel [data-a=original]').click();
    await verPdf(page);
    await expect(aviso).toBeHidden();
  });
});
