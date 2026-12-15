// Estudar com as tabs (etapa 2): velocidade, metrônomo e trecho repetido com o som do arquivo, modo estudo,
// tocar junto com a música da coluna da direita (com marcas de sincronia) e trocar entre cifra e tab.
import { test, expect, VOLTOU, enviarPasta, PDF, MP3, GP } from './fixtures.mjs';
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

test('velocidade, metrônomo e trecho repetido ficam guardados para a tab', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await page.locator('#tabRate').selectOption('0.75');
  expect(await tab(page, T => T.api.playbackSpeed)).toBe(0.75);
  await page.locator('#tabMetro').click();
  await expect(page.locator('#tabMetro')).toHaveAttribute('aria-pressed', 'true');
  expect(await tab(page, T => T.api.metronomeVolume)).toBe(1);
  /* marca o trecho como o arrastar faz: do 2º ao 3º compasso */
  await tab(page, T => { const bars = T.score.tracks[0].staves[0].bars; T.api.highlightPlaybackRange(bars[1].voices[0].beats[0], bars[2].voices[0].beats.at(-1)); T.api.applyPlaybackRangeFromHighlight(); return 1; });
  const trecho = await tab(page, T => [T.api.playbackRange.startTick, T.api.playbackRange.endTick]);
  expect(trecho[0]).toBe(3840); /* começo do 2º compasso (960 ticks por tempo, 4 tempos) */
  await page.locator('#tabLoop').click();
  await expect(page.locator('#tabLoop')).toHaveText('Repetindo o trecho');
  expect(await tab(page, T => T.api.isLooping)).toBe(true);

  await page.reload();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await page.locator('#tree button.f', { hasText: 'Tab de Teste' }).click();
  await desenhada(page);
  await somPronto(page);
  await expect(page.locator('#tabRate')).toHaveValue('0.75');
  await expect(page.locator('#tabMetro')).toHaveAttribute('aria-pressed', 'true');
  expect(await tab(page, T => T.api.playbackSpeed)).toBe(0.75);
  await expect.poll(() => tab(page, T => T.api.playbackRange && [T.api.playbackRange.startTick, T.api.playbackRange.endTick])).toEqual(trecho);
});

test('modo estudo: entra sozinho quando a tab toca, com os botões dela no menu flutuante', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await page.locator('#tabPlay').click();
  await expect(page.locator('html')).toHaveClass(/\bestudo\b/);
  await expect(page.locator('#zbar #tabTime')).toBeVisible();
  await expect(page.locator('#zbar #tabRate')).toBeVisible();
  await expect(page.locator('#zPlay')).toHaveAttribute('aria-label', 'Pausar');
  await page.locator('#zPlay').click();
  await expect(page.locator('#tabPlay')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#zExit').click();
  await expect(page.locator('html')).not.toHaveClass(/\bestudo\b/);
  await expect(page.locator('#tabbar #tabPlay')).toBeVisible();
  /* depois de sair à mão, não volta sozinho na mesma tab */
  await page.locator('#tabPlay').click();
  await expect(page.locator('#tabPlay')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(600);
  await expect(page.locator('html')).not.toHaveClass(/\bestudo\b/);
});

test('"Com a música": a tab segue o MP3 da pasta, e "Marcar" acerta a sincronia', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [
    ['Cifras/Tab de Teste.gp', GP, ''],
    ['Cifras/Tab de Teste.mp3', MP3, 'audio/mpeg']
  ]);
  await page.locator('#tree button.f.tab').click();
  await desenhada(page);
  await page.locator('#tabSom').selectOption('musica');
  /* a música dela vem da pasta (mesmo nome) e entra na aba Áudio (MP3) */
  await expect(page.locator('#tabFile')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tabRate')).toBeHidden();
  await expect(page.locator('#tabMark')).toBeVisible();
  await expect(page.locator('#tabTime')).toHaveText(/^0:00 \/ \d+:\d\d$/);
  await page.locator('#tabPlay').click();
  await expect.poll(() => page.evaluate(() => !document.getElementById('audio').paused)).toBe(true);
  /* o cursor da tab anda com a música */
  await expect.poll(() => tab(page, T => T.api.tickPosition), { timeout: 10_000 }).toBeGreaterThan(960);
  /* marcar: clicar numa nota com a música tocando guarda uma marca de sincronia */
  await page.locator('#zExit').click();
  await page.locator('#tabMark').click();
  await expect(page.locator('#tabMark')).toHaveAttribute('aria-pressed', 'true');
  /* onde o alphaTab desenhou a 1ª nota do 2º compasso (posição dentro da área .tabarea) */
  const nota = await tab(page, T => { const b = T.api.renderer.boundsLookup.findBeat(T.score.tracks[0].staves[0].bars[1].voices[0].beats[0]).visualBounds; return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; });
  const at = await page.locator('.tabsheet .tabarea').boundingBox();
  await page.mouse.click(at.x + nota.x, at.y + nota.y);
  await expect(page.locator('#tabMsg')).toContainText('Marca salva');
  await expect(page.locator('#tabMarkClr')).toBeVisible();
  const mem = await page.evaluate(() => JSON.parse(localStorage.getItem('ce_cifra:Tab de Teste.gp')));
  expect(mem.som).toBe('musica');
  expect(mem.sinc).toHaveLength(1);
  await page.locator('#tabMarkClr').click();
  await expect(page.locator('#tabMarkClr')).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ce_cifra:Tab de Teste.gp')).sinc)).toBeUndefined();
});

test('cifra e tab com o mesmo nome: "Ver a tab" e "Ver a cifra" trocam entre as duas', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [
    ['Cifras/PDF/Carinhoso - Pixinguinha.pdf', PDF, 'application/pdf'],
    ['Cifras/Tabs/Carinhoso - Pixinguinha.gp', GP, ''],
    ['Cifras/PDF/Outra.pdf', PDF, 'application/pdf']
  ]);
  await page.locator('#treeFilter').fill('outra');
  await page.locator('#tree button.f').click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await expect(page.locator('#pdfPar')).toBeHidden();
  await page.locator('#treeFilter').fill('carinhoso');
  await page.locator('#tree button.f:not(.tab)').click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await page.locator('#pdfPar').click();
  await desenhada(page);
  await expect(page.locator('#pdfName')).toHaveText('Carinhoso - Pixinguinha.gp');
  await expect(page.locator('#tree button.f.tab')).toHaveClass(/\bon\b/);
  await page.locator('#tabPar').click();
  await expect(page.locator('#pdfName')).toHaveText('Carinhoso - Pixinguinha.pdf');
  await expect(page.locator('#pdfbar')).toBeVisible();
  await expect(page.locator('#tabbar')).toBeHidden();
});
