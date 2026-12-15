// Modo estudo (só a cifra na tela) e atalhos de teclado do player.
import { test, expect, VOLTOU, abrirExemplo, audio } from './fixtures.mjs';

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

test('atalhos do MP3 valem depois de clicar na coluna da música', async ({ page }) => {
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

  /* clicou na cifra: as setas voltam a ser da cifra */
  await page.locator('.sheet').click({ position: { x: 5, y: 5 } });
  const t = await audio.tempo(page);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  expect(await audio.tempo(page)).toBeCloseTo(t, 1);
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
