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

test.describe('YouTube no celular', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'nao', ce_tab: 'yt' } });
  for (const [nome, viewport] of [['em pé', { width: 390, height: 844 }], ['deitado', { width: 740, height: 360 }]])
    test('o vídeo fica inteiro na tela enquanto toca, sem cobrir a cifra: ' + nome, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await page.locator('#pdfInput').setInputFiles(await pdf('Espelho - João Nogueira.pdf'));
      await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
      await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
      await page.evaluate(() => window.__ytPlayers[0].playVideo());
      await expect(page.locator('html.estudo.ytPreso')).toHaveCount(1);
      const medir = () => page.evaluate(() => { const r = e => { const b = document.querySelector(e).getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }; return { v: r('#ytBox'), s: r('.score'), W: innerWidth, H: innerHeight }; });
      const { v, s, W, H } = await medir();
      expect(v.w).toBeGreaterThanOrEqual(200); expect(v.h).toBeGreaterThanOrEqual(200);
      expect(v.x >= 0 && v.y >= 0 && v.r <= W && v.b <= H).toBe(true);
      expect(s.y >= v.b - 1 || s.r <= v.x + 1).toBe(true);
      /* rolar a página não tira o vídeo da tela */
      await page.evaluate(() => scrollTo(0, 99999));
      expect((await medir()).v.y).toBe(0);
      await page.locator('#tabPrem').evaluate(b => b.click());
      await expect(page.locator('html.ytPreso')).toHaveCount(0);
    });
});

test.describe('Spotify', () => {
  test.use({ storage: VOLTOU });
  test('Link Spotify: o player oficial aparece inteiro', async ({ page }) => {
    await page.goto('/');
    await page.locator('#tabLink').click();
    await page.locator('#linkInput').fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    await page.evaluate(() => window.onSpotifyIframeApiReady({ createController() {} }));
    await page.locator('#linkInput').press('Enter');
    expect(await page.locator('#embedBox').evaluate(e => e.offsetHeight)).toBeGreaterThanOrEqual(152);
  });

  test('o app não usa o verde do Spotify', async ({ page }) => {
    for (const arq of ['/css/app.css', '/icones/icone.svg']) {
      const css = (await (await page.request.get(arq)).text()).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css).not.toMatch(/#1ed760|#1db954|#1fdf64/i);
    }
    await page.goto('/');
    await expect(page.locator('#player .play')).toHaveCSS('background-color', 'rgb(151, 207, 230)');
  });
});
