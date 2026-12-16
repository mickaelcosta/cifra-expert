// Tabs: atalhos de teclado (espaço toca/para, setas trocam de compasso), um só botão de tocar no modo estudo
// e trilhas silenciadas no som do arquivo.
import { test, expect, VOLTOU, GP } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

const desenhada = page => expect(page.locator('.tabsheet[data-pronto="1"] .tabarea svg').first()).toBeVisible({ timeout: 30_000 });
const somPronto = page => expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 30_000 });
/* o estado da tab aberta (js/tab.js), lido direto do módulo */
const tab = (page, fn) => page.evaluate(async f => { const { T } = await import('/js/tab.js'); return new Function('return ' + f)()(T); }, fn.toString());
async function abrirGp(page) {
  await page.locator('#pdfInput').setInputFiles({ name: 'Tab de Teste.gp', mimeType: '', buffer: await readFile(GP) });
  await desenhada(page);
  await somPronto(page);
}
/* 4 tempos de 960 ticks por compasso na tab de teste */
const COMPASSO = 3840;
/* em que compasso o cursor está (a posição vai e volta por milissegundos: pode sobrar 1 tick) */
const compasso = page => tab(page, T => Math.round(T.api.tickPosition / 3840));

test('setas mudam de compasso e espaço toca e para', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => compasso(page)).toBe(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => compasso(page)).toBe(3);
  /* no último compasso, → não passa do fim */
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => compasso(page)).toBe(3);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => compasso(page)).toBe(2);

  /* espaço toca, mesmo com o foco no botão de tocar (sem clicar nele de novo) */
  await page.locator('#tabPlay').focus();
  await page.keyboard.press(' ');
  await expect(page.locator('#tabPlay')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => tab(page, T => T.api.playerState)).toBe(1);
  await page.keyboard.press(' ');
  await expect.poll(() => tab(page, T => T.api.playerState)).toBe(0);
});

test('depois de um clique na coluna da música, as teclas são do player de lá', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await page.locator('.music').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(' ');
  expect(await compasso(page)).toBe(0);
  expect(await tab(page, T => T.api.playerState)).toBe(0);
  /* um clique na tab devolve as teclas para ela */
  await page.locator('.tabsheet').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => compasso(page)).toBe(1);
});

test('modo estudo: só o botão verde de tocar, e o espaço continua com a tab', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await page.locator('#tabZ').click();
  await expect(page.locator('#zbar')).toBeVisible();
  await expect(page.locator('#zPlay')).toBeVisible();
  await expect(page.locator('#zbar #tabPlay')).toBeHidden();
  await page.locator('#zPlay').click();
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Pausar');
  await page.keyboard.press(' ');
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Tocar');
});

test('trilhas silenciadas: lista com uma caixa por trilha, vale para o som e fica guardada', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await page.locator('#tabMix').click();
  await expect(page.locator('#tabMixPop')).toBeVisible();
  await expect(page.locator('#tabMixList label')).toHaveText(['Cavaquinho', 'Baixo']);
  /* espia o mudo dado ao alphaTab */
  await tab(page, T => { window.__mudas = []; const f = T.api.changeTrackMute.bind(T.api); T.api.changeTrackMute = (trs, m) => { window.__mudas.push([trs[0].name, m]); f(trs, m); }; return 1; });
  await page.locator('#tabMixList label', { hasText: 'Cavaquinho' }).click();
  expect(await page.evaluate(() => window.__mudas)).toContainEqual(['Cavaquinho', true]);
  await expect(page.locator('#tabMix')).toHaveClass(/\bhas\b/);
  await expect(page.locator('#tabMix')).toHaveAttribute('aria-label', '1 trilha silenciada');
  /* a faixa mostrada não muda: silenciar é só do som */
  await expect(page.locator('#tabTrack')).toHaveValue('0');
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await expect(page.locator('#tabMixPop')).toBeHidden();

  /* com a música da coluna da direita não há som do arquivo para silenciar */
  await page.locator('#tabSom').selectOption('musica');
  await expect(page.locator('#tabMix')).toBeHidden();
  await page.locator('#tabSom').selectOption('arquivo');
  await expect(page.locator('#tabMix')).toBeVisible();

  await page.reload();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await page.locator('#tree button.f', { hasText: 'Tab de Teste' }).click();
  await desenhada(page);
  await somPronto(page);
  await expect(page.locator('#tabMix')).toHaveClass(/\bhas\b/);
  await page.locator('#tabMix').click();
  await expect(page.locator('#tabMixList input[data-i="0"]')).not.toBeChecked();
  await expect(page.locator('#tabMixList input[data-i="1"]')).toBeChecked();
  expect(await tab(page, T => [...T.mudas])).toEqual([0]);
});
