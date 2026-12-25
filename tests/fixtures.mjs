// Ambiente controlado para os testes: nada sai para a internet.
// - pdf.js (cdnjs) vem do pacote npm pdfjs-dist, mesma versão do app; o alphaTab (jsDelivr), do pacote @coderline/alphatab
// - YouTube, Spotify, Google, Deezer e LRCLIB são trocados por versões falsas ou bloqueados
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { VERSAO } from '../js/termos.js';

const require = createRequire(import.meta.url);
const pdfBuild = name => require.resolve('pdfjs-dist/build/' + name);
/* alphaTab (tabs do Guitar Pro/MusicXML, js/tab.js): o endereço do jsDelivr vira a pasta dist do pacote npm de mesma versão.
   CORS liberado como no jsDelivr, porque o som (AudioWorklet) e a fonte das notas exigem. */
const AT_CDN = 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.9.0/dist/';
const AT_DIST = path.join(path.dirname(require.resolve('@coderline/alphatab')));
const AT_TIPOS = { js: 'text/javascript', mjs: 'text/javascript', woff2: 'font/woff2', woff: 'font/woff', otf: 'font/otf', sf2: 'application/octet-stream', sf3: 'application/octet-stream' };
/* CORS liberado como nos CDNs: os scripts com hash (integrity) são pedidos em modo CORS */
const js = body => ({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body });
const alphaTabLocal = route => {
  const arq = path.join(AT_DIST, new URL(route.request().url()).pathname.slice(new URL(AT_CDN).pathname.length));
  return readFile(arq).then(body => route.fulfill({ status: 200, body, headers: { 'content-type': AT_TIPOS[arq.split('.').pop()] || 'application/octet-stream', 'access-control-allow-origin': '*' } }), () => route.fulfill({ status: 404, body: '' }));
};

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
  /* aviso dos termos para quem já usava o app: desligado pelo mesmo motivo */
  avisoTermos: [false, { option: true }],
  page: async ({ page, storage, convite, avisoTermos }, use) => {
    await prepararPagina(page, { storage, convite, avisoTermos });
    await use(page);
  }
});

/* rotas sem internet e localStorage inicial de uma página; exportado para testes que abrem um segundo aparelho
   (outro contexto do navegador, ver nuvem.spec.mjs) */
export async function prepararPagina(page, { storage = {}, convite = false, avisoTermos = false } = {}) {
  if (!avisoTermos) await page.addInitScript(v => { try { localStorage.setItem('ce_termos', v); } catch {} }, VERSAO);
  if (!convite) await page.addInitScript(() => { try { localStorage.setItem('ce_instalar', 'ok'); } catch {} });
  const [pdfJs, pdfWorker] = await Promise.all([readFile(pdfBuild('pdf.min.js'), 'utf8'), readFile(pdfBuild('pdf.worker.min.js'), 'utf8')]);
  /* no contexto, e não só na página: o alphaTab busca arquivos também de dentro dos workers dele */
  await page.context().route(u => u.href.startsWith(AT_CDN), alphaTabLocal);
  /* o som da tab roda num AudioWorklet, e o Playwright não intercepta o pedido do worklet: aqui ele é buscado
     pela página (que passa pelas rotas) e entregue ao worklet como blob */
  await page.addInitScript(cdn => {
    const orig = window.AudioWorklet?.prototype.addModule;
    if (orig) AudioWorklet.prototype.addModule = async function (url, o) {
      if (String(url).startsWith(cdn)) url = URL.createObjectURL(new Blob([await (await fetch(url)).text()], { type: 'text/javascript' }));
      return orig.call(this, url, o);
    };
  }, AT_CDN);
  await page.route(u => !/^http:\/\/localhost[:/]/.test(u.href), route => {
    const url = route.request().url();
    if (url.includes('/pdf.js/3.11.174/pdf.min.js')) return route.fulfill(js(pdfJs));
    if (url.includes('/pdf.js/3.11.174/pdf.worker.min.js')) return route.fulfill(js(pdfWorker));
    if (url.startsWith(AT_CDN)) return alphaTabLocal(route);
    if (url.startsWith('https://www.youtube.com/iframe_api')) return route.fulfill(js(FAKE_YT + `window.__ytTitles = ${JSON.stringify(Object.fromEntries(YT_RESULTS.items.map(i => [i.id.videoId, i.snippet.title])))};`));
    if (url.startsWith('https://www.googleapis.com/youtube/v3/search')) return route.fulfill({ json: YT_RESULTS });
    if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) return route.fulfill({ json: { items: YT_RESULTS.items.map(i => ({ id: i.id.videoId, contentDetails: { duration: 'PT3M' } })) } });
    if (url.startsWith('https://open.spotify.com/embed/iframe-api') || url.startsWith('https://sdk.scdn.co/')) return route.fulfill(js(''));
    if (url.startsWith('https://lrclib.net/')) return route.fulfill({ status: 404, json: {} });
    if (url.startsWith('https://fonts.')) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return route.abort();
  });
  if (Object.keys(storage).length) await page.addInitScript(s => { if (!sessionStorage.__seeded) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.__seeded = 1; } }, storage);
}
export { expect };

/* já passou pela tela de boas-vindas */
export const VOLTOU = { ce_welcome: '1' };

/* abre a cifra de exemplo (PDF + MP3) pelo botão da tela inicial e espera as páginas aparecerem */
export async function abrirExemplo(page) {
  await page.locator('#dropDemo').click();
  await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
}

/* espera o app ler os compassos da partitura (o botão Roteiro aparece) */
export async function esperarCompassos(page) {
  await expect(page.locator('#roteiro')).toBeVisible({ timeout: 30_000 });
}

/* Marcar, BPM, compasso e Toque ficam dentro do botão do andamento no cabeçalho */
export const abrirRitmo = page => page.locator('#ritmoBtn').click();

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

/* excluir pela linha: no computador a lixeira pergunta direto; em tela de toque ela é um ⋮ que abre o menu */
export async function lixeira(page, botao) {
  await botao.click();
  if (await page.locator('#fxPop').isVisible()) await page.locator('#fxExcluir').click();
}
export const PDF = new URL('../demo/chorinho-de-boas-vindas.pdf', import.meta.url);
export const MP3 = new URL('../demo/chorinho-de-boas-vindas.mp3', import.meta.url);
/* tabs de teste (tests/tabs/gerar.mjs): Guitar Pro com duas faixas (Cavaquinho e Baixo) e MusicXML com uma (Flauta) */
export const GP = new URL('./tabs/exemplo.gp', import.meta.url);
export const MUSICXML = new URL('./tabs/exemplo.musicxml', import.meta.url);

/* controla o <audio> da aba Áudio (MP3) direto, como se a pessoa mexesse no player */
export const audio = {
  pausar: page => page.evaluate(() => document.getElementById('audio').pause()),
  tocar: page => page.evaluate(() => document.getElementById('audio').play()),
  irPara: (page, s) => page.evaluate(s => { document.getElementById('audio').currentTime = s; }, s),
  tempo: page => page.evaluate(() => document.getElementById('audio').currentTime),
  tocando: page => page.evaluate(() => !document.getElementById('audio').paused)
};

/* PDF de uma página com uma linha de texto por item (Helvetica, sem acento): cifra com letra para os testes */
/* `depois`: textos soltos [x, y a partir do pé da página, tamanho, texto], para o que não é linha de música */
export function pdfDeTexto(linhas, depois = []) {
  const txt = 'BT /F1 13 Tf 60 780 Td ' + linhas.map(l => '(' + l.replace(/[\\()]/g, '\\$&') + ') Tj 0 -' + (/^[A-G][^ ]*( +[A-G][^ ]*)*$/.test(l) ? 16 : 34) + ' Td').join(' ') + depois.map(([x, y, h, t]) => ` /F1 ${h} Tf 1 0 0 1 ${x} ${y} Tm (${t}) Tj`).join('') + ' ET';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${txt.length}>>stream\n${txt}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n'; const pos = [];
  objs.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj${o}endobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
/* Spotify Web Playback SDK falso: "toca" o que a API mandar e avisa o app como o de verdade */
export const FAKE_SP = `
window.Spotify = { Player: function () {
  const p = this, L = {};
  let playing = false, pos = 0, at = 0, track = null;
  const emit = () => L.player_state_changed && L.player_state_changed({ paused: !playing, position: playing ? pos + performance.now() - at : pos, duration: 180000, track_window: { current_track: track } });
  const ok = () => Promise.resolve();
  Object.assign(p, {
    addListener(e, f) { L[e] = f; }, connect() { setTimeout(() => L.ready && L.ready({ device_id: 'dev1' }), 10); return Promise.resolve(true); },
    setVolume: ok, seek(ms) { setTimeout(() => { pos = ms; at = performance.now(); emit(); }, 150); return ok(); }, /* como o de verdade, só avisa um pouco depois */ activateElement() {}, disconnect() {}, previousTrack() {}, nextTrack() {},
    pause() { if (playing) pos += performance.now() - at; playing = false; emit(); return ok(); },
    resume() { playing = true; at = performance.now(); emit(); return ok(); },
    togglePlay() { return playing ? p.pause() : p.resume(); },
    _load(uri) { track = { uri, name: 'Espelho (Spotify)', artists: [{ name: 'João Nogueira' }], album: { images: [] } }; playing = true; pos = 0; at = performance.now(); emit(); }
  });
  window.__sp = p;
} };
setTimeout(() => window.onSpotifyWebPlaybackSDKReady && window.onSpotifyWebPlaybackSDKReady(), 0);
`;
