// Memória por cifra: o que você ajustou numa cifra volta quando ela é aberta de novo, e dá para esquecer.
import { test, expect, VOLTOU, abrirExemplo, audio, PDF } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const pdf = async name => ({ name, mimeType: 'application/pdf', buffer: await readFile(PDF) });
/* a cifra de exemplo toca o MP3 e entra no modo estudo; o botão da memória fica na barra normal */
const sairEstudo = async page => { await audio.pausar(page); if (await page.locator('html.estudo').count()) await page.locator('#zExit').click(); await expect(page.locator('#memBtn')).toBeVisible(); };
const mem = (page, name) => page.evaluate(n => JSON.parse(localStorage.getItem('ce_cifra:' + n) || '{}'), name);

test.describe('memória por cifra', () => {
  test.use({ storage: VOLTOU });

  test('velocidade, zoom e giro voltam ao reabrir a cifra; "Esquecer" volta ao original', async ({ page }) => {
    await page.goto('/');
    await abrirExemplo(page);
    await sairEstudo(page);
    await expect(page.locator('#memBtn')).not.toHaveClass(/has/);
    await page.locator('#rate').fill('80');
    await page.locator('#zoomPct').fill('150%');
    await page.locator('#zoomPct').press('Enter');
    await page.locator('#rotBtn').click();
    expect(await mem(page, 'Chorinho de Boas-Vindas.pdf')).toEqual({ rate: 0.8, zoom: 150, rot: 270 });

    /* outra cifra começa do padrão (velocidade 100%, sem giro) */
    await page.locator('#pdfInput').setInputFiles(await pdf('Outra cifra.pdf'));
    await expect(page.locator('#pdfName')).toHaveText('Outra cifra');
    await expect(page.locator('#rate')).toHaveValue('100');
    expect(await mem(page, 'Outra cifra.pdf')).toEqual({});

    /* dia seguinte: abre o app de novo e a cifra volta do jeito que ficou */
    await page.reload();
    await abrirExemplo(page);
    await sairEstudo(page);
    await expect(page.locator('#rate')).toHaveValue('80');
    await expect(page.locator('#rateOut')).toHaveText('80%');
    await expect(page.locator('#zoomPct')).toHaveValue('150%');
    await expect(page.locator('#status')).toContainText('Do jeito que você deixou');
    await expect(page.locator('#memBtn')).toHaveClass(/has/);

    await page.locator('#memBtn').click();
    await expect(page.locator('#memPop')).toBeVisible();
    await expect(page.locator('#memList li')).toHaveText(['Velocidade 80%', 'Zoom 150%', 'Cifra girada']);
    /* pergunta antes de apagar: "Cancelar" não muda nada */
    await page.locator('#memForget').click();
    await expect(page.locator('#memPop')).toBeHidden();
    await expect(page.locator('#memConfirm')).toBeVisible();
    await expect(page.locator('#memConfirmName')).toHaveText('Chorinho de Boas-Vindas');
    await expect(page.locator('#memConfirmList li')).toHaveText(['Velocidade 80%', 'Zoom 150%', 'Cifra girada']);
    await page.locator('#memConfirm button[value=cancel]').click();
    await expect(page.locator('#memConfirm')).toBeHidden();
    await expect(page.locator('#rate')).toHaveValue('80');
    expect(await mem(page, 'Chorinho de Boas-Vindas.pdf')).toEqual({ rate: 0.8, zoom: 150, rot: 270 });
    /* Esc também cancela */
    await page.locator('#memBtn').click();
    await page.locator('#memForget').click();
    await expect(page.locator('#memConfirm')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#memConfirm')).toBeHidden();
    expect(await mem(page, 'Chorinho de Boas-Vindas.pdf')).toEqual({ rate: 0.8, zoom: 150, rot: 270 });
    /* "Sim, esquecer" apaga */
    await page.locator('#memBtn').click();
    await page.locator('#memForget').click();
    await page.locator('#memConfirmOk').click();
    await expect(page.locator('#memConfirm')).toBeHidden();
    await expect(page.locator('#rate')).toHaveValue('100');
    await expect(page.locator('#memBtn')).not.toHaveClass(/has/);
    expect(await mem(page, 'Chorinho de Boas-Vindas.pdf')).toEqual({});
    await page.locator('#memBtn').click();
    await expect(page.locator('#memList li')).toHaveText(['Nada ainda.']);
    await expect(page.locator('#memForget')).toBeDisabled();
  });

  test('esquecer apaga também marcas e BPM da cifra', async ({ page }) => {
    await page.addInitScript(() => { if (!sessionStorage.__m) { localStorage.setItem('ce_marks:Chorinho de Boas-Vindas.pdf', '[{"t":1000,"pf":0.2}]'); localStorage.setItem('ce_bpm:Chorinho de Boas-Vindas.pdf', '96'); sessionStorage.__m = 1; } });
    await page.goto('/');
    await abrirExemplo(page);
    await sairEstudo(page);
    await page.locator('#memBtn').click();
    await expect(page.locator('#memList li')).toHaveText(['1 marca na cifra', '96 BPM']);
    await page.locator('#memForget').click();
    await page.locator('#memConfirmOk').click();
    await expect(page.locator('#bpmIn')).toHaveValue('');
    expect(await page.evaluate(() => [localStorage.getItem('ce_marks:Chorinho de Boas-Vindas.pdf'), localStorage.getItem('ce_bpm:Chorinho de Boas-Vindas.pdf')])).toEqual([null, null]);
  });

  test('o trecho A–B fica guardado na cifra', async ({ page }) => {
    await page.addInitScript(() => { if (!sessionStorage.__m) { localStorage.setItem('ce_cifra:Chorinho de Boas-Vindas.pdf', '{"lp":[2000,6000]}'); sessionStorage.__m = 1; } });
    await page.goto('/');
    await abrirExemplo(page);
    await expect(page.locator('#lpAt')).toHaveText('0:02');
    await expect(page.locator('#lpBt')).toHaveText('0:06');
    await page.locator('#lpA').click(); /* com o início marcado, o toque abre os ajustes */
    await page.locator('#lpClr').click();
    expect(await mem(page, 'Chorinho de Boas-Vindas.pdf')).toEqual({});
  });
});

test.describe('memória da música (YouTube)', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'nao' } });

  test('o vídeo escolhido para a cifra volta ao reabrir, sem nova busca', async ({ page }) => {
    const buscas = [];
    page.on('request', r => { if (r.url().includes('/youtube/v3/search')) buscas.push(r.url()); });
    await page.goto('/');
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('#ytResults li')).toHaveCount(2);
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    /* não era a gravação certa: escolhe a outra e toca junto com a cifra */
    await page.locator('#ytResults button[data-y=BBBBBBBBBBB]').click();
    await expect(page.locator('#yTitle')).toHaveText('Outro choro');
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
    await page.evaluate(() => window.__ytPlayers[0].playVideo());
    await expect.poll(() => mem(page, 'Espelho - João Nogueira.pdf').then(m => m.musicas?.yt?.id), { timeout: 10_000 }).toBe('BBBBBBBBBBB');
    await page.evaluate(() => window.__ytPlayers[0].pauseVideo());

    /* outra cifra: busca normal, cai no primeiro vídeo */
    await page.locator('#pdfInput').setInputFiles(await pdf('Outra cifra.pdf'));
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    const n = buscas.length;

    /* volta para a primeira: o vídeo dela, sem buscar */
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('#yTitle')).toHaveText('Outro choro');
    await expect(page.locator('#yInfo')).toContainText('O vídeo que você usou com esta cifra');
    expect(buscas.length).toBe(n);
  });
});

test.describe('memória da música não troca de aba', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'sim', ce_tab: 'yt' } });

  test('vídeo guardado no YouTube não puxa a cifra de volta para o YouTube quando você está em outra aba', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
    await page.evaluate(() => window.__ytPlayers[0].playVideo());
    await expect.poll(() => mem(page, 'Espelho - João Nogueira.pdf').then(m => m.musicas?.yt?.id), { timeout: 10_000 }).toBe('AAAAAAAAAAA');
    await page.evaluate(() => window.__ytPlayers[0].pauseVideo());

    /* vai para o Link Spotify e abre a mesma cifra: fica no Link Spotify, com a busca dele */
    await page.locator('#tabLink').click();
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
    await expect(page.locator('#eMsg')).toContainText('Espelho João Nogueira');
    await expect(page.locator('#tabLink')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'false');

    /* de volta ao YouTube, a mesma cifra ainda traz o vídeo dela */
    await page.locator('#tabYt').click();
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('#yInfo')).toContainText('O vídeo que você usou com esta cifra');
    await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
  });
});
