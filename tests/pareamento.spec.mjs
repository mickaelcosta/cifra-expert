// Parear cifra e música: YouTube (busca automática), pasta de músicas (MP3) e Link Spotify.
import { test, expect, VOLTOU, enviarPasta, PDF, MP3 } from './fixtures.mjs';

const CIFRAS = [
  ['Cifras/Chorinho de Boas-Vindas.pdf', PDF, 'application/pdf'],
  ['Cifras/Espelho - João Nogueira.pdf', PDF, 'application/pdf']
];

test.describe('sem Spotify Premium (YouTube)', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'nao' } });

  test('abrir a cifra procura a música no YouTube e o vídeo faz a cifra andar', async ({ page }) => {
    const buscas = [];
    page.on('request', r => { if (r.url().includes('/youtube/v3/search')) buscas.push(new URL(r.url()).searchParams.get('q')); });
    await page.goto('/');
    await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
    await page.locator('#pdfInput').setInputFiles({ name: 'Espelho - João Nogueira.pdf', mimeType: 'application/pdf', buffer: await (await import('node:fs/promises')).readFile(PDF) });
    await expect(page.locator('#ytInput')).toHaveValue('Espelho João Nogueira');
    await expect(page.locator('#ytResults li')).toHaveCount(2);
    await expect(page.locator('#yInfo')).toContainText('Encontrado');
    expect(buscas).toEqual(['Espelho João Nogueira']);
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    await expect(page.locator('#ytBox')).toBeVisible();
    await expect(page.locator('#ytResults button.on')).toHaveCount(1);

    /* play no vídeo: o tempo anda, o modo estudo abre sozinho e o quadro do compasso aparece na partitura */
    await expect(page.locator('#roteiro')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => window.__ytPlayers[0].playVideo());
    await expect(page.locator('#yCur')).toHaveText('0:02', { timeout: 5000 });
    await expect(page.locator('#yDur')).toHaveText('3:00');
    await expect(page.locator('html')).toHaveClass(/estudo/);
    await expect(page.locator('.sheet .mbox')).toBeVisible();

    /* a mesma busca de novo vem do que ficou guardado: não gasta a cota de 100 buscas por dia */
    await page.locator('#ytForm button[type=submit], #ytForm button').first().click();
    await expect(page.locator('#ytResults li')).toHaveCount(2);
    expect(buscas).toHaveLength(1);
  });
});

test.describe('Áudio (MP3)', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'sim', ce_tab: 'prem' } });

  test('pasta de músicas: tocar uma música abre a cifra dela', async ({ page }) => {
    await page.goto('/');
    await enviarPasta(page, 'dirInput', CIFRAS);
    await expect(page.locator('#dirName')).toHaveText('Cifras · 2 cifras');
    await enviarPasta(page, 'fDir', [
      ['Musicas/01 - Chorinho de Boas-Vindas.mp3', MP3, 'audio/mpeg'],
      ['Musicas/02 - Outra Música Qualquer.mp3', MP3, 'audio/mpeg']
    ]);
    await expect(page.locator('#tabFile')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#aBox')).toBeVisible();
    await expect(page.locator('#aCount')).toHaveText('2 músicas · 1 com cifra');
    const itens = page.locator('#aList button');
    await expect(itens.nth(0)).toContainText('tem cifra');
    await expect(itens.nth(1)).toContainText('sem cifra');

    await itens.nth(0).click();
    await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas.pdf');
    await expect(page.locator('#fTitle')).toHaveText('01 - Chorinho de Boas-Vindas');
    await expect.poll(() => page.evaluate(() => !document.getElementById('audio').paused)).toBe(true);

    /* música sem cifra: convite para enviar o PDF */
    await itens.nth(1).click();
    await expect(page.locator('#aState')).toContainText('não tem cifra');
  });

  test('abrir a cifra toca a música da lista que combina com ela', async ({ page }) => {
    await page.goto('/');
    await enviarPasta(page, 'fDir', [['Musicas/Chorinho de Boas-Vindas.mp3', MP3, 'audio/mpeg']]);
    await enviarPasta(page, 'dirInput', CIFRAS);
    await page.locator('#tree button.f', { hasText: 'Chorinho' }).click();
    await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas.pdf');
    await expect(page.locator('#fTitle')).toHaveText('Chorinho de Boas-Vindas');
    await expect(page.locator('#aList button.on')).toHaveCount(1);
  });

  test('escolher um arquivo de áudio', async ({ page }) => {
    await page.goto('/');
    await page.locator('#fInput').setInputFiles({ name: 'Carinhoso - Pixinguinha.mp3', mimeType: 'audio/mpeg', buffer: await (await import('node:fs/promises')).readFile(MP3) });
    await expect(page.locator('#tabFile')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#fTitle')).toHaveText('Carinhoso - Pixinguinha');
    await expect(page.locator('#fDur')).toHaveText('1:38');
    await page.locator('#fPlay').click();
    await expect(page.locator('#fPlay')).toHaveAttribute('aria-label', 'Pausar');
    await page.locator('#fPlay').click();
    await expect(page.locator('#fPlay')).toHaveAttribute('aria-label', 'Tocar');
  });
});

test.describe('Spotify', () => {
  test.use({ storage: VOLTOU });

  test('Link Spotify: aceita link de música e recusa outro link', async ({ page }) => {
    await page.goto('/');
    await page.locator('#tabLink').click();
    await expect(page.locator('#paneLink')).toBeVisible();
    await page.locator('#linkInput').fill('https://open.spotify.com/album/xyz');
    await page.locator('#linkInput').press('Enter');
    await expect(page.locator('#eMsg')).toContainText('Link não reconhecido');
    await page.locator('#linkInput').fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc');
    await page.locator('#linkInput').press('Enter');
    await expect(page.locator('#eTitle')).toHaveText('Música carregada');
    await expect(page.locator('#eMsg')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('ce_link'))).toBe('spotify:track:4uLU6hMCjMI75M1A2tKUQC');
  });

  test('Link Spotify: visual do Premium (capa, nome, controles) comandando o player do Spotify escondido', async ({ page }) => {
    /* iFrame API falsa: guarda o que o app pede e responde com playback_update como a de verdade */
    await page.route('https://open.spotify.com/embed/iframe-api/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: `
      window.__eCmd = [];
      setTimeout(() => window.onSpotifyIframeApiReady({ createController(el, o, cb) {
        let L = null, pos = 0, paused = true;
        const up = () => L && L({ data: { isPaused: paused, position: pos, duration: 227000 } });
        const c = { addListener(e, f) { if (e === 'playback_update') L = f; }, loadUri(u) { __eCmd.push('load ' + u); },
          togglePlay() { paused = !paused; __eCmd.push(paused ? 'pause' : 'play'); up(); }, pause() { paused = true; up(); },
          seek(s) { pos = s * 1000; __eCmd.push('seek ' + s); up(); } };
        el.appendChild(document.createElement('iframe')); cb(c); up();
      } }), 0);` }));
    await page.route('https://open.spotify.com/oembed**', r => r.fulfill({ json: { title: 'Pra São Jorge', thumbnail_url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' } }));
    await page.goto('/');
    await page.locator('#tabLink').click();
    await page.locator('#linkInput').fill('https://open.spotify.com/intl-pt/track/4uLU6hMCjMI75M1A2tKUQC?si=abc');
    await page.locator('#linkInput').press('Enter');
    await expect(page.locator('#eTitle')).toHaveText('Pra São Jorge');
    await expect(page.locator('#eArt')).toHaveCSS('background-image', /data:image/);

    /* o player do Spotify fica na página, mas fechado; o botão mostra e esconde */
    await expect(page.locator('#embedBox')).toHaveCSS('height', '0px');
    await page.locator('#embedBtn').click();
    expect(await page.locator('#embedBox').evaluate(e => e.offsetHeight)).toBeGreaterThan(100);
    await page.locator('#embedBtn').click();
    await expect(page.locator('#embedBox')).toHaveCSS('height', '0px');

    await page.locator('#ePlay').click();
    await expect(page.locator('#ePlay')).toHaveAttribute('aria-label', 'Pausar');
    await expect(page.locator('#eDur')).toHaveText('3:47');
    await page.locator('#eFwd').click();
    await page.locator('#eRestart').click();
    expect(await page.evaluate(() => window.__eCmd)).toEqual(['play', 'seek 10', 'seek 0']);

    /* um link errado avisa embaixo do campo, sem apagar a música carregada */
    await page.locator('#linkInput').fill('https://open.spotify.com/album/xyz');
    await page.locator('#linkInput').press('Enter');
    await expect(page.locator('#eMsg')).toContainText('Link não reconhecido');
    await expect(page.locator('#eTitle')).toHaveText('Pra São Jorge');
  });

  test('Spotify Premium sem login: mostra o botão de entrar', async ({ page }) => {
    await page.goto('/');
    await page.locator('#tabPrem').click();
    await expect(page.locator('#panePrem')).toBeVisible();
    await expect(page.locator('#appLoginBtn')).toBeVisible();
    await expect(page.locator('#player')).toBeHidden();
  });
});
