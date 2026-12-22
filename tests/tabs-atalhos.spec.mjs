// Tabs: atalhos de teclado (espaço toca/para, setas trocam de compasso), um só botão de tocar no modo estudo
// e trilhas silenciadas e volumes no som do arquivo.
import { test, expect, VOLTOU, GP } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

const desenhada = page => expect(page.locator('.tabsheet[data-pronto="1"] .tabarea svg').first()).toBeVisible({ timeout: 30_000 });
const somPronto = page => expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 30_000 });
/* o estado da tab aberta (js/tab.js), lido direto do módulo */
const tab = async (page, fn) => (await page.evaluateHandle(async () => (await import('/js/tab.js')).T)).evaluate(fn);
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

test('volume de cada trilha e volume geral: valem para o som, ↑ e ↓ mudam o geral, e ficam guardados', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  /* espia o volume dado ao alphaTab */
  await tab(page, T => { window.__vols = []; const f = T.api.changeTrackVolume.bind(T.api); T.api.changeTrackVolume = (trs, v) => { window.__vols.push([trs[0].name, v]); f(trs, v); }; return 1; });
  await page.locator('#tabMix').click();
  const cavaquinho = page.getByRole('slider', { name: 'Volume: Cavaquinho' }), geral = page.getByRole('slider', { name: 'Volume geral' });
  await expect(cavaquinho).toHaveValue('100');
  await cavaquinho.fill('40');
  expect(await page.evaluate(() => window.__vols)).toContainEqual(['Cavaquinho', 0.4]);
  await expect(page.locator('#tabMixList li').first().locator('output')).toHaveText('40%');
  /* o volume geral fica embaixo da última trilha */
  expect((await geral.boundingBox()).y).toBeGreaterThan((await page.getByRole('slider', { name: 'Volume: Baixo' }).boundingBox()).y);
  await geral.fill('80');
  expect(await tab(page, T => T.api.masterVolume)).toBeCloseTo(0.8);
  /* trilha silenciada: o volume dela espera ela voltar a tocar */
  await page.locator('#tabMixList label', { hasText: 'Baixo' }).click();
  await expect(page.getByRole('slider', { name: 'Volume: Baixo' })).toBeDisabled();
  /* ↑ e ↓ mudam o geral, com a lista aberta (fora dos controles) ou fechada */
  await page.keyboard.press('ArrowUp');
  await expect(geral).toHaveValue('85');
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => tab(page, T => T.api.masterVolume)).toBeCloseTo(0.75);
  await expect(page.locator('#aviso')).toHaveText('Volume da tab: 75%');
  /* com o foco no volume de uma trilha, as setas são dele */
  await page.locator('#tabMix').click();
  await cavaquinho.focus();
  await page.keyboard.press('ArrowUp');
  await expect(cavaquinho).toHaveValue('45');
  await expect(geral).toHaveValue('75');

  await page.reload();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await page.locator('#tree button.f', { hasText: 'Tab de Teste' }).click();
  await desenhada(page);
  await somPronto(page);
  await page.locator('#tabMix').click();
  await expect(cavaquinho).toHaveValue('45');
  await expect(geral).toHaveValue('75');
  expect(await tab(page, T => T.api.masterVolume)).toBeCloseTo(0.75);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ce_cifra:Tab de Teste.gp')).vols)).toEqual({ 0: 45 });
});

test('no celular, em modo estudo, a lista de volumes cabe na tela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await abrirGp(page);
  await page.locator('#tabZ').click();
  await page.locator('#zMore').click();
  await page.locator('#tabMix').click();
  const r = await page.locator('#tabMixPop').boundingBox();
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(390);
  expect(r.y).toBeGreaterThanOrEqual(0);
});
