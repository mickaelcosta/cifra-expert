// Roteiro: compassos numerados, ordem de execução (ritornelos, casas) e ajustes à mão.
import { test, expect, VOLTOU, abrirExemplo, esperarCompassos, audio } from './fixtures.mjs';

test.use({ storage: VOLTOU });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await esperarCompassos(page);
  await audio.pausar(page);
});

test('mostra os compassos numerados e a ordem tocada', async ({ page }) => {
  const btn = page.locator('#roteiro'), nums = page.locator('.sheet .mnum:not(.ign)');
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(nums).toHaveCount(50);
  await expect(nums.first().locator('span')).toHaveText('1');
  await expect(nums.last().locator('span')).toHaveText('50');
  await expect(page.locator('#syncInfo')).toContainText('Ordem tocada (65 compassos):');
  /* o choro de exemplo tem ritornelo com casas 1 e 2 */
  await expect(page.locator('.sheet .mnum em', { hasText: 'casa 1' }).first()).toBeVisible();
  await expect(page.locator('.sheet .mnum em', { hasText: 'casa 2' }).first()).toBeVisible();
  await expect(page.locator('.sheet .mnum em', { hasText: '𝄆' }).first()).toBeVisible();

  /* Esc fecha o roteiro */
  await page.keyboard.press('Escape');
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await expect(nums).toHaveCount(0);
});

test('ajustar um compasso muda a ordem e fica guardado', async ({ page }) => {
  await page.locator('#roteiro').click();
  const info = page.locator('#syncInfo');
  await expect(info).toContainText('Ordem tocada (65 compassos)');
  await page.locator('.sheet .mnum:not(.ign)').nth(4).click();
  const pop = page.locator('.sheet .pop');
  await expect(pop).toBeVisible();
  await expect(pop.locator('b')).toHaveText('Compasso 5');

  /* ignorar o compasso 5 (dentro do ritornelo, tocado 2 vezes): sai da contagem */
  await pop.locator('input[data-k=ignore]').check();
  await expect(info).toContainText('Ordem tocada (63 compassos)');
  await expect(page.locator('.sheet .mnum:not(.ign)')).toHaveCount(49);
  const edits = await page.evaluate(() => JSON.parse(localStorage.getItem('ce_score:Chorinho de Boas-Vindas.pdf')));
  expect(Object.values(edits)).toContainEqual({ ignore: true });

  /* abrir a cifra de novo mantém o ajuste */
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.reload();
  await abrirExemplo(page);
  await esperarCompassos(page);
  await page.locator('#roteiro').click();
  await expect(page.locator('#syncInfo')).toContainText('Ordem tocada (63 compassos)');

  /* voltar ao automático */
  await page.locator('.sheet .mnum.ign').first().click();
  await page.locator('.sheet .pop input[data-k=ignore]').uncheck();
  await expect(page.locator('#syncInfo')).toContainText('Ordem tocada (65 compassos)');
});
