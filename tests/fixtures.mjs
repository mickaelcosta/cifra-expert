// Ambiente controlado para os testes: nada sai para a internet.
// - pdf.js (cdnjs) vem do pacote npm pdfjs-dist, mesma versão do app
// - YouTube, Spotify, Google, Deezer e LRCLIB são trocados por versões falsas ou bloqueados
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pdfBuild = name => require.resolve('pdfjs-dist/build/' + name);
const js = body => ({ status: 200, contentType: 'text/javascript', body });

/* YouTube IFrame API falsa: um "vídeo" de 3 minutos cujo relógio anda com o tempo real */
const FAKE_YT = `
window.YT = { PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
  Player: function (el, opt) {
    const p = this, ev = opt.events || {};
    (window.__ytPlayers ||= []).push(p); /* o teste usa para "apertar o play no vídeo" */
    let t = 0, at = 0, playing = false, vol = 100, muted = false, rate = 1, id = opt.videoId || '';
    const now = () => playing ? t + (performance.now() - at) / 1000 * rate : t;
    const state = s => { p._state = s; ev.onStateChange && ev.onStateChange({ target: p, data: s }); };
    Object.assign(p, {
      _state: -1,
      loadVideoById(v) { id = typeof v === 'string' ? v : v.videoId; t = 0; playing = true; at = performance.now(); state(1); },
      cueVideoById(v) { id = typeof v === 'string' ? v : v.videoId; t = 0; playing = false; state(5); },
      playVideo() { if (!playing) { at = performance.now(); playing = true; } state(1); },
      pauseVideo() { t = now(); playing = false; state(2); },
      stopVideo() { t = 0; playing = false; state(-1); },
      seekTo(s) { t = s; at = performance.now(); },
      getCurrentTime: () => now(), getDuration: () => 180, getPlayerState: () => p._state,
      getVideoData: () => ({ video_id: id, title: (window.__ytTitles || {})[id] || 'Vídeo de teste', author: 'Canal de Teste' }), getVideoUrl: () => 'https://www.youtube.com/watch?v=' + id,
      setVolume(v) { vol = v; }, getVolume: () => vol, mute() { muted = true; }, unMute() { muted = false; }, isMuted: () => muted,
      setPlaybackRate(r) { rate = r; }, getPlaybackRate: () => rate, getAvailablePlaybackRates: () => [0.5, 0.75, 1, 1.25],
      getIframe: () => document.getElementById(typeof el === 'string' ? el : el.id), destroy() {}
    });
    setTimeout(() => ev.onReady && ev.onReady({ target: p }), 10);
  }
};
setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);
`;

/* resultados da busca do YouTube (Data API) */
export const YT_RESULTS = {
  items: [
    { id: { videoId: 'AAAAAAAAAAA' }, snippet: { title: 'Chorinho de Boas-Vindas', channelTitle: 'Canal de Teste', thumbnails: { default: { url: '' } } } },
    { id: { videoId: 'BBBBBBBBBBB' }, snippet: { title: 'Outro choro', channelTitle: 'Outro canal', thumbnails: { default: { url: '' } } } }
  ]
};

export const test = base.extend({
  /* primeiro acesso por padrão; use `storage` para começar com algo no localStorage */
  storage: [{}, { option: true }],
  /* convite para instalar o app (celular/tablet): desligado, porque cobriria botões no projeto tablet */
  convite: [false, { option: true }],
  page: async ({ page, storage, convite }, use) => {
    if (!convite) await page.addInitScript(() => { try { localStorage.setItem('ce_instalar', 'ok'); } catch {} });
    const [pdfJs, pdfWorker] = await Promise.all([readFile(pdfBuild('pdf.min.js'), 'utf8'), readFile(pdfBuild('pdf.worker.min.js'), 'utf8')]);
    await page.route(u => !/^http:\/\/localhost[:/]/.test(u.href), route => {
      const url = route.request().url();
      if (url.includes('/pdf.js/3.11.174/pdf.min.js')) return route.fulfill(js(pdfJs));
      if (url.includes('/pdf.js/3.11.174/pdf.worker.min.js')) return route.fulfill(js(pdfWorker));
      if (url.startsWith('https://www.youtube.com/iframe_api')) return route.fulfill(js(FAKE_YT + `window.__ytTitles = ${JSON.stringify(Object.fromEntries(YT_RESULTS.items.map(i => [i.id.videoId, i.snippet.title])))};`));
      if (url.startsWith('https://www.googleapis.com/youtube/v3/search')) return route.fulfill({ json: YT_RESULTS });
      if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) return route.fulfill({ json: { items: YT_RESULTS.items.map(i => ({ id: i.id.videoId, contentDetails: { duration: 'PT3M' } })) } });
      if (url.startsWith('https://open.spotify.com/embed/iframe-api') || url.startsWith('https://sdk.scdn.co/')) return route.fulfill(js(''));
      if (url.startsWith('https://lrclib.net/')) return route.fulfill({ status: 404, json: {} });
      if (url.startsWith('https://fonts.')) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      return route.abort();
    });
    if (Object.keys(storage).length) await page.addInitScript(s => { if (!sessionStorage.__seeded) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.__seeded = 1; } }, storage);
    await use(page);
  }
});
export { expect };

/* já passou pela tela de boas-vindas */
export const VOLTOU = { ce_welcome: '1' };

/* abre a cifra de exemplo (PDF + MP3) pelo botão da tela inicial e espera as páginas aparecerem */
export async function abrirExemplo(page) {
  await page.locator('#dropDemo').click();
  await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas.pdf');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
}

/* espera o app ler os compassos da partitura (o botão Roteiro aparece) */
export async function esperarCompassos(page) {
  await expect(page.locator('#roteiro')).toBeVisible({ timeout: 30_000 });
}

/* o teste não consegue escolher uma pasta de verdade: manda os arquivos com o caminho relativo, como o input de pasta faz.
   arquivos: [[caminho, URL do arquivo no disco, tipo]] */
export async function enviarPasta(page, inputId, arquivos) {
  const { readFile } = await import('node:fs/promises');
  const lista = await Promise.all(arquivos.map(async ([path, url, type]) => ({ path, type, bytes: [...await readFile(url)] })));
  await page.evaluate(({ inputId, lista }) => {
    const dt = new DataTransfer();
    for (const { path, type, bytes } of lista) {
      const f = new File([new Uint8Array(bytes)], path.split('/').pop(), { type });
      Object.defineProperty(f, 'webkitRelativePath', { value: path });
      dt.items.add(f);
    }
    const inp = document.getElementById(inputId);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change'));
  }, { inputId, lista });
}

export const PDF = new URL('../demo/chorinho-de-boas-vindas.pdf', import.meta.url);
export const MP3 = new URL('../demo/chorinho-de-boas-vindas.mp3', import.meta.url);

/* controla o <audio> da aba Áudio (MP3) direto, como se a pessoa mexesse no player */
export const audio = {
  pausar: page => page.evaluate(() => document.getElementById('audio').pause()),
  tocar: page => page.evaluate(() => document.getElementById('audio').play()),
  irPara: (page, s) => page.evaluate(s => { document.getElementById('audio').currentTime = s; }, s),
  tempo: page => page.evaluate(() => document.getElementById('audio').currentTime),
  tocando: page => page.evaluate(() => !document.getElementById('audio').paused)
};
