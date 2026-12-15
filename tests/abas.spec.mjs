// Música da cifra em cada aba: trocar de aba com a cifra aberta busca a música lá também,
// e cada aba guarda a sua (botão do relógio), seja a cifra aberta por "Abrir PDF", arrastada ou enviada pelo app.
import { test, expect, VOLTOU, PDF } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const NOME = 'Espelho - João Nogueira.pdf';
const mem = page => page.evaluate(n => JSON.parse(localStorage.getItem('ce_cifra:' + n) || '{}'), NOME);

/* Spotify Web Playback SDK falso: "toca" o que a API mandar e avisa o app como o de verdade */
const FAKE_SP = `
window.Spotify = { Player: function () {
  const p = this, L = {};
  let playing = false, pos = 0, at = 0, track = null;
  const emit = () => L.player_state_changed && L.player_state_changed({ paused: !playing, position: playing ? pos + performance.now() - at : pos, duration: 180000, track_window: { current_track: track } });
  const ok = () => Promise.resolve();
  Object.assign(p, {
    addListener(e, f) { L[e] = f; }, connect() { setTimeout(() => L.ready && L.ready({ device_id: 'dev1' }), 10); return Promise.resolve(true); },
    setVolume: ok, seek: ok, activateElement() {}, disconnect() {}, previousTrack() {}, nextTrack() {},
    pause() { if (playing) pos += performance.now() - at; playing = false; emit(); return ok(); },
    resume() { playing = true; at = performance.now(); emit(); return ok(); },
    togglePlay() { return playing ? p.pause() : p.resume(); },
    _load(uri) { track = { uri, name: 'Espelho (Spotify)', artists: [{ name: 'João Nogueira' }], album: { images: [] } }; playing = true; pos = 0; at = performance.now(); emit(); }
  });
  window.__sp = p;
} };
setTimeout(() => window.onSpotifyWebPlaybackSDKReady && window.onSpotifyWebPlaybackSDKReady(), 0);
`;
const FAIXA = { uri: 'spotify:track:ESPELHO0000000000000001', name: 'Espelho (Spotify)', artists: [{ name: 'João Nogueira' }], album: { images: [] } };

test.use({ storage: { ...VOLTOU, ce_premium: 'sim', ce_tab: 'yt', ce_tok: JSON.stringify({ a: 'tok', r: 'ref', x: 4102444800000 }) } });

test.beforeEach(async ({ page }) => {
  await page.route('https://sdk.scdn.co/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SP }));
  await page.route('https://api.spotify.com/**', async r => {
    const u = r.request().url();
    if (u.includes('/search?')) return r.fulfill({ json: { tracks: { items: [FAIXA] } } });
    if (u.includes('/me/player/play')) {
      const uri = JSON.parse(r.request().postData() || '{}').uris?.[0];
      await r.fulfill({ status: 204 });
      if (uri) await page.evaluate(u => window.__sp._load(u), uri);
      return;
    }
    return r.fulfill({ json: { items: [] } });
  });
});

async function soltar(page) {
  const b64 = (await readFile(PDF)).toString('base64');
  await page.evaluate(([nome, b64]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], nome, { type: 'application/pdf' }));
    document.getElementById('drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [NOME, b64]);
}
const ORIGENS = {
  'Abrir PDF': async page => page.locator('#pdfInput').setInputFiles({ name: NOME, mimeType: 'application/pdf', buffer: await readFile(PDF) }),
  'arrastada': soltar,
  /* já enviada antes: fica em "Enviadas pelo app" e é aberta pela árvore */
  'enviada pelo app': async page => {
    await soltar(page);
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    await page.reload();
    await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
    await page.locator('#tree button.f', { hasText: 'Espelho' }).click();
  }
};

for (const [origem, abrir] of Object.entries(ORIGENS)) {
  test(`cifra ${origem}: a outra aba busca a música sozinha e cada aba guarda a sua`, async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#devState')).toHaveText('Player conectado à sua conta.');
    await abrir(page);
    await expect(page.locator('#pdfName')).toHaveText(NOME);
    /* aberta no YouTube: a busca acha o vídeo */
    await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#yTitle')).toHaveText('Chorinho de Boas-Vindas');
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
    await page.evaluate(() => window.__ytPlayers.at(-1).playVideo());
    await expect.poll(() => mem(page).then(m => m.musicas?.yt?.id), { timeout: 10_000 }).toBe('AAAAAAAAAAA');

    /* troca para o Spotify Premium: a música é procurada lá também, sem clicar em nada */
    await page.locator('#tabPrem').click();
    await expect(page.locator('#pTitle')).toHaveText('Espelho (Spotify)');
    await expect(page.locator('#searchInput')).toHaveValue('Espelho João Nogueira');
    await page.locator('#pPlay').click();
    await expect.poll(() => mem(page).then(m => m.musicas?.prem?.uri), { timeout: 10_000 }).toBe(FAIXA.uri);
    /* a do YouTube continua guardada */
    expect((await mem(page)).musicas.yt.id).toBe('AAAAAAAAAAA');
    await page.locator('#pPlay').click();

    /* tocar a música entra no modo estudo; o relógio fica na barra normal */
    if (await page.locator('html.estudo').count()) await page.locator('#zExit').click();
    await page.locator('#memBtn').click();
    await expect(page.locator('#memList li')).toContainText(['Música no YouTube: Chorinho de Boas-Vindas', 'Música no Spotify Premium: Espelho (Spotify) - João Nogueira']);
  });
}

test('voltando para a cifra, cada aba põe de volta a sua música, sem nova busca', async ({ page }) => {
  const buscas = [];
  page.on('request', r => { if (/youtube\/v3\/search|api\.spotify\.com\/v1\/search/.test(r.url())) buscas.push(r.url()); });
  await page.addInitScript(([n, f]) => { if (!sessionStorage.__m) { localStorage.setItem('ce_cifra:' + n, JSON.stringify({ musicas: {
    yt: { aba: 'yt', id: 'BBBBBBBBBBB', title: 'Outro choro' }, prem: { aba: 'prem', uri: f.uri, title: 'Espelho (Spotify) - João Nogueira' } } })); sessionStorage.__m = 1; } }, [NOME, FAIXA]);
  await page.goto('/');
  await expect(page.locator('#devState')).toHaveText('Player conectado à sua conta.');
  await ORIGENS['Abrir PDF'](page);
  await expect(page.locator('#yTitle')).toHaveText('Outro choro');
  await page.locator('#tabPrem').click();
  await expect(page.locator('#pTitle')).toHaveText('Espelho (Spotify)');
  expect(buscas).toEqual([]);
});

test('"Esconder lista" esconde as playlists do Spotify Premium', async ({ page }) => {
  await page.route('https://api.spotify.com/v1/me/playlists**', r => r.fulfill({ json: { items: [
    { id: 'pl1', uri: 'spotify:playlist:pl1', name: 'Choros para estudar', images: [], tracks: { total: 3 }, owner: { display_name: 'Eu' } }] } }));
  await page.goto('/');
  await page.locator('#tabPrem').click();
  const lista = page.locator('#plList');
  await page.locator('#plBtn').click();
  await expect(lista).toBeVisible();
  await expect(lista).toContainText('Choros para estudar');
  await expect(page.locator('#plBtn')).toHaveText('Esconder lista');
  await page.locator('#plBtn').click();
  await expect(lista).toBeHidden();
  await expect(page.locator('#plBtn')).toHaveText('Escolher playlist');
  /* abre de novo sem carregar outra vez */
  await page.locator('#plBtn').click();
  await expect(lista).toContainText('Choros para estudar');
});
