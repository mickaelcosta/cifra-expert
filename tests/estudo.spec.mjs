// Modo estudo (só a cifra na tela) e atalhos de teclado do player.
import { test, expect, VOLTOU, abrirExemplo, audio, pdfDeTexto } from './fixtures.mjs';

test.use({ storage: VOLTOU });

test('entra sozinho quando a música toca; Esc sai e não volta sozinho na mesma cifra', async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  const html = page.locator('html');
  await expect(html).toHaveClass(/estudo/);
  await expect(page.locator('#zbar')).toBeVisible();
  /* os botões da cifra vão para o menu flutuante */
  await expect(page.locator('#zbar #toggles')).toHaveCount(1);
  await expect(page.locator('#pdfbar')).toBeHidden();

  await page.keyboard.press('Escape');
  await expect(html).not.toHaveClass(/estudo/);
  await expect(page.locator('#zbar')).toBeHidden();
  await expect(page.locator('#zbar #toggles')).toHaveCount(0);
  await expect(page.locator('#toggles')).toBeVisible();
  await audio.pausar(page);
  await audio.tocar(page);
  await page.waitForTimeout(800);
  await expect(html).not.toHaveClass(/estudo/);

  /* botão do cabeçalho entra; "Sair" volta */
  await page.locator('#zHead').click();
  await expect(html).toHaveClass(/estudo/);
  await page.locator('#zExit').click();
  await expect(html).not.toHaveClass(/estudo/);
});

test('play/pausa pelo menu do modo estudo', async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Pausar');
  await page.locator('#zPlay').click();
  await expect.poll(() => audio.tocando(page)).toBe(false);
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Tocar');
  await page.locator('#zPlay').click();
  await expect.poll(() => audio.tocando(page)).toBe(true);
});

test('atalhos do MP3 depois de clicar na coluna da música: ↑ ↓ também mudam o volume', async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await page.keyboard.press('Escape');
  await audio.pausar(page);
  await audio.irPara(page, 20);

  await page.locator('#fTitle').click();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => audio.tempo(page)).toBeCloseTo(30, 0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => audio.tempo(page)).toBeCloseTo(10, 0);
  await page.keyboard.press(' ');
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await page.keyboard.press(' ');
  await expect.poll(() => audio.tocando(page)).toBe(false);
  await page.evaluate(() => { document.getElementById('audio').volume = 0.5; });
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => page.evaluate(() => document.getElementById('audio').volume)).toBeCloseTo(0.55, 2);
  await expect(page.locator('#fVolBox')).toHaveClass(/open/);

  /* clicou na cifra: ↑ ↓ voltam a rolar a página, sem mexer no volume */
  await page.locator('.sheet').click({ position: { x: 5, y: 5 } });
  const topo = await page.locator('.sheet').evaluate(e => e.scrollTop);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.locator('.sheet').evaluate(e => e.scrollTop)).toBeGreaterThan(topo);
  expect(await page.evaluate(() => document.getElementById('audio').volume)).toBeCloseTo(0.55, 2);
});

/* espaço e ← → sem ter clicado na coluna da música */
async function teclasNaCifra(page) {
  await audio.pausar(page);
  await audio.irPara(page, 20);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => audio.tempo(page)).toBeCloseTo(30, 0);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => audio.tempo(page)).toBeCloseTo(10, 0);
  await page.keyboard.press(' ');
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await page.keyboard.press(' ');
  await expect.poll(() => audio.tocando(page)).toBe(false);
}

test('espaço e ← → comandam a música com o foco na cifra, no PDF e no texto', async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await teclasNaCifra(page); /* logo depois de abrir, no modo estudo e sem clique nenhum */
  await page.keyboard.press('Escape');
  await page.locator('.sheet').click({ position: { x: 5, y: 5 } });
  await teclasNaCifra(page);

  await page.locator('#txtBtn').click();
  await expect(page.locator('.cxPainel [data-a=editar]')).toBeEnabled({ timeout: 30_000 });
  await teclasNaCifra(page); /* o foco ainda está no botão clicado: o espaço toca, não clica nele de novo */
  await expect(page.locator('.cxPainel')).toBeVisible();
  await page.locator('.cxFolha').click({ position: { x: 5, y: 5 } });
  await teclasNaCifra(page);

  /* corrigindo o texto, as teclas são da escrita */
  await page.locator('.cxPainel [data-a=editar]').click();
  const t = await audio.tempo(page), area = page.getByLabel('Texto da cifra');
  await area.fill('ab');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press(' ');
  await expect(area).toHaveValue('a b');
  expect(await audio.tocando(page)).toBe(false);
  expect(await audio.tempo(page)).toBeCloseTo(t, 1);
});

test('atalhos da cifra: quem navega pelo teclado continua acionando botões e a divisória', async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await page.keyboard.press('Escape');
  await audio.pausar(page);
  await audio.irPara(page, 20);
  const zoom = page.locator('#zoomIn'), largura = () => page.locator('.sheet .pg').first().evaluate(e => e.offsetWidth);
  const l0 = await largura();
  await page.locator('#zoomOut').focus();
  await page.keyboard.press('Tab');
  await zoom.focus();
  await page.keyboard.press(' ');
  await expect.poll(largura).toBeGreaterThan(l0);
  expect(await audio.tocando(page)).toBe(false);
  await page.locator('#splitMusic').focus();
  await page.keyboard.press('ArrowLeft');
  expect(await audio.tempo(page)).toBeCloseTo(20, 0);

  /* com o mouse, o botão clicado fica com o foco, mas o espaço toca */
  await zoom.click();
  const l1 = await largura();
  await page.keyboard.press(' ');
  await expect.poll(() => audio.tocando(page)).toBe(true);
  expect(await largura()).toBe(l1);
});

test('atalhos da cifra sem música aberta: avisa o que falta', async ({ page }) => {
  await page.goto('/');
  await page.locator('#pdfInput').setInputFiles({ name: 'Teste.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(['C   G7', 'Abro a janela']) });
  await expect(page.locator('#pdfName')).toHaveText('Teste');
  await page.locator('#tabFile').click();
  await page.locator('.sheet').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(' ');
  await expect(page.getByText('Escolha um arquivo de áudio primeiro.')).toBeVisible();
});

test('a tela fica acesa enquanto a música toca e é liberada na pausa', async ({ page }) => {
  /* Wake Lock falso: o Chromium dos testes não tem tela para manter acesa */
  await page.addInitScript(() => {
    window.__tela = { pedidos: 0, ativa: false };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      __tela.pedidos++; __tela.ativa = true;
      const l = new EventTarget(); l.release = async () => { __tela.ativa = false; l.dispatchEvent(new Event('release')); }; return l;
    } } });
  });
  await page.goto('/');
  await abrirExemplo(page);
  await expect.poll(() => page.evaluate(() => __tela.ativa)).toBe(true);
  await audio.pausar(page);
  await expect.poll(() => page.evaluate(() => __tela.ativa)).toBe(false);
  await audio.tocar(page);
  await expect.poll(() => page.evaluate(() => __tela.ativa)).toBe(true);
  expect(await page.evaluate(() => __tela.pedidos)).toBe(2);
});
