// Regras de uso do YouTube e do Spotify que o app precisa cumprir (ver "Regras de uso dos serviços" na DOCUMENTACAO.md).
import { readFile } from 'node:fs/promises';
import { test, expect, VOLTOU, PDF } from './fixtures.mjs';

const pdf = async name => ({ name, mimeType: 'application/pdf', buffer: await readFile(PDF) });

const DIA = 864e5;
test.describe('YouTube', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'nao', ce_tab: 'yt',
    'ce_ytq:velha': JSON.stringify({ at: Date.now() - 31 * DIA, list: [{ id: 'AAAAAAAAAAA', title: 'Velha' }] }),
    'ce_ytq:formato antigo': JSON.stringify([{ id: 'AAAAAAAAAAA', title: 'Sem data' }]),
    'ce_ytq:nova': JSON.stringify({ at: Date.now() - 5 * DIA, list: [{ id: 'AAAAAAAAAAA', title: 'Nova' }] }) } });

  test('busca guardada some depois de 30 dias e o título do vídeo não fica guardado', async ({ page }) => {
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ce_ytq:')))).toEqual(['ce_ytq:nova']);
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    const ultimo = JSON.parse(await page.evaluate(() => localStorage.getItem('ce_ytlast')));
    expect(ultimo).toEqual({ id: 'AAAAAAAAAAA', meta: { title: 'Espelho', artist: 'João Nogueira', daCifra: true } });
  });

  test('marca do YouTube com link para o vídeo, termos e privacidade à vista', async ({ page }) => {
    await page.goto('/');
    await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
    await expect(page.locator('#yLogo')).toHaveAttribute('href', 'https://www.youtube.com/watch?v=AAAAAAAAAAA');
    expect(await page.locator('#yLogo img').evaluate(i => i.complete && i.naturalWidth > 0 && i.offsetHeight)).toBeGreaterThanOrEqual(20);
    await expect(page.locator('#paneYt a[href="https://www.youtube.com/t/terms"]')).toBeVisible();
    await expect(page.locator('#paneYt a[href="https://policies.google.com/privacy"]')).toBeVisible();
  });
});

test.describe('Spotify', () => {
  test.use({ storage: VOLTOU });
  test('marca do Spotify com link de volta para a música', async ({ page }) => {
    await page.goto('/');
    await page.locator('#tabLink').click();
    await page.locator('#linkInput').fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    await page.evaluate(() => window.onSpotifyIframeApiReady({ createController() {} }));
    await page.locator('#linkInput').press('Enter');
    await expect(page.locator('#eOpen')).toHaveAttribute('href', 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    expect(await page.locator('#eOpen img').evaluate(i => i.offsetWidth)).toBeGreaterThanOrEqual(70);
  });
});
