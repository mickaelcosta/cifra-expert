// Aba YouTube: IFrame Player API + busca pela YouTube Data API.
import { comContagem } from './metronomo.js';
import { $, PLAY, PAUSE, fmt, store, esc } from './util.js';
import { avisarErro } from './erros.js';
import { findSheetIn, ytIdOf, isoMs, ytParse, norm, semExt } from './nomes.js';
import { setPlSkipFind, openPdf, curPath, setCurPath, treeItems, renderTree, curTab, cifraArq, findSheet, now, rate, rateUi, flash, treinoLugar } from './app.js';
import { driveOpen } from './drive.js';
import { lembrarTitulo } from './memoria.js';
import { VOL_ON, VOL_OFF } from './spotify-premium.js';

/* ---------- Modo YouTube (IFrame Player API): música inteira sem Spotify Premium ----------
   A busca usa a YouTube Data API (chave de API; 100 buscas por dia por projeto), por isso cada busca fica guardada no navegador.
   Sem chave, cole o link do vídeo ou abra a busca do YouTube. O vídeo fica sempre à vista (regra do YouTube). */
const APP_YT_KEY = 'AIzaSyDKuiZjFDEKGnToHFa2Wo4a_b9ySXvu17Q';
const ytKey = () => store.get('ce_ytkey') || APP_YT_KEY;
export let yP = null, yReady = false, yApiP = null, yPending = null, yPlaying = false, yState = -1, yLastT = -1, yAt = 0;
export let yMeta = { title: '', artist: '' }, yId = '', yWantSheet = false, yAuto = null;
export let yVol = +(store.get('ce_yvol') ?? 100), yMuted = store.get('ce_ymute') === '1', yVolPrev = yVol || 100;
export const yRate = () => yP?.getPlaybackRate?.() || 1;
/* Anúncios: durante o anúncio o player diz "tocando" e getCurrentTime/getDuration passam a ser os do ANÚNCIO.
   A duração da música vem da Data API (videos.list) ou do vídeo carregado parado (cue não toca anúncio);
   se a duração informada não bate com a da música (ou o vídeo é outro), é anúncio: a cifra fica parada onde estava. */
let yMoved = false, yContentDur = 0, yHold = 0, yInAd = false, yAdInfo = '';
const yRawDur = () => yReady && yP.getDuration ? (yP.getDuration() || 0) * 1000 : 0;
function yAdNow() {
  if (!yReady || !yId) return false;
  const vd = yP.getVideoData?.();
  if (vd?.video_id && vd.video_id !== yId) return true;
  const d = yRawDur();
  return !!(yContentDur && d && Math.abs(d - yContentDur) > 2500);
}
function yAdUi(ad) {
  if (ad === yInAd) return;
  yInAd = ad;
  if (ad) { yAdInfo = $('yInfo').textContent; $('yInfo').textContent = 'Anúncio do YouTube: a cifra espera a música começar.'; }
  else if ($('yInfo').textContent.startsWith('Anúncio do YouTube')) $('yInfo').textContent = yAdInfo;
}
export function yPosNow() {
  if (!yReady || !yP.getCurrentTime) return 0;
  if (yAdNow()) { yAdUi(true); yMoved = false; yLastT = -1; return yHold; }
  yAdUi(false);
  if (!yContentDur && yState !== 1 && yState !== 3) yContentDur = yRawDur();
  const t = (yP.getCurrentTime() || 0) * 1000;
  if (t !== yLastT) { if (yLastT >= 0) yMoved = true; yLastT = t; yAt = now(); }
  return yHold = yRolling() ? Math.min(yDurNow() || Infinity, t + (now() - yAt) * yRate()) : t;
}
/* carregando ou travado: o tempo do vídeo não anda. A cifra só rola quando o tempo da música avança de verdade. */
const yRolling = () => yPlaying && yMoved && !yInAd && now() - yAt < 700;
export const yPlayingNow = () => { yPosNow(); return yRolling(); };
export const yDurNow = () => yContentDur || yRawDur();
/* duração real da música pela Data API (1 unidade de cota, não gasta as 100 buscas do dia) */
async function ytDurs(ids) {
  if (!ytKey() || !ids.length) return {};
  try {
    const r = await fetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'contentDetails', id: ids.join(','), key: ytKey() }));
    const j = await r.json();
    return Object.fromEntries((j.items || []).map(i => [i.id, isoMs(i.contentDetails?.duration)]));
  } catch { return {}; }
}
function yVolUi() {
  const v = yMuted ? 0 : yVol;
  $('yVol').value = v; $('yVolOut').textContent = v + '%';
  $('yMute').innerHTML = v ? VOL_ON : VOL_OFF;
  $('yMute').setAttribute('aria-label', v ? 'Tirar o som' : 'Ligar o som'); $('yMute').title = $('yMute').getAttribute('aria-label');
}
export function yVolSet(v, muted) {
  yVol = Math.round(Math.max(0, Math.min(100, v))); yMuted = !!muted;
  if (yVol) yVolPrev = yVol;
  store.set('ce_yvol', String(yVol)); store.set('ce_ymute', yMuted ? '1' : '0');
  yVolUi();
  if (yReady) { yP.setVolume(yVol); yMuted ? yP.mute() : yP.unMute(); }
}
/* prende o vídeo na tela do celular (CSS html.ytPreso) enquanto toca. No modo estudo continua preso na pausa,
   para a cifra não mudar de tamanho a cada pausa. */
function yPrender() {
  const c = document.documentElement.classList;
  c.toggle('ytPreso', curTab === 'yt' && !!yId && (yPlaying || c.contains('ytPreso') && c.contains('estudo')));
}
function yUi() {
  const pos = yPosNow(), d = yDurNow();
  $('yPlay').innerHTML = yPlaying ? PAUSE : PLAY; $('yPlay').setAttribute('aria-label', yPlaying ? 'Pausar' : 'Tocar');
  $('yCur').textContent = fmt(pos); $('yDur').textContent = fmt(d);
  $('yFill').style.width = d ? Math.min(100, pos / d * 100) + '%' : '0';
}
function ytApi() {
  return yApiP ||= new Promise((ok, no) => {
    if (window.YT?.Player) return ok(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); ok(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { yApiP = null; no(new Error('não foi possível carregar o player do YouTube')); };
    document.body.append(s);
  });
}
export async function ytEnsure() {
  if (yP) return;
  try { await ytApi(); } catch (err) { avisarErro('youtube-carregar', err); $('yInfo').textContent = 'Erro: ' + err.message + '. Verifique a internet.'; return; }
  if (yP) return;
  yP = new YT.Player('yt', {
    width: '100%', height: '100%',
    playerVars: { playsinline: 1, rel: 0, origin: location.origin },
    events: {
      onReady: () => {
        yReady = true; yVolSet(yVol, yMuted);
        if (!yPending) { try { const l = JSON.parse(store.get('ce_ytlast') || 'null'); if (l?.id) yPending = { ...l, quiet: true }; } catch {} }
        if (yPending) { const p = yPending; yPending = null; ytLoad(p); }
      },
      onStateChange: e => {
        yState = e.data; yPlaying = e.data === 1 || e.data === 3;
        yLastT = -1; yMoved = false;
        if (e.data === 1) { yAuto = null; if (yP.getPlaybackRate() !== rate()) yP.setPlaybackRate(rate()); }
        if ((e.data === 1 || e.data === 5) && yWantSheet) {
          const d = yP.getVideoData?.() || {};
          if (d.title) { yWantSheet = false; const m = ytParse(d.title, d.author); yMeta = m; ytSheet(m, d.title); }
        }
        if (e.data === 1 || e.data === 5) { const d = yP.getVideoData?.() || {}; if (d.title && !yMeta.title) yMeta = ytParse(d.title, d.author); if (d.title) { $('yTitle').textContent = d.title; lembrarTitulo(yId, d.title); } }
        yPrender(); rateUi(); yUi();
      },
      onPlaybackRateChange: () => rateUi(),
      onAutoplayBlocked: () => { $('yInfo').textContent = 'O navegador não deixou tocar sozinho. Toque no play do vídeo.'; },
      onError: e => {
        /* 101/150: o dono do vídeo não deixa tocar fora do YouTube; 100: vídeo removido. Na busca automática, tenta o próximo. */
        if (yAuto && yAuto.i + 1 < yAuto.list.length) { yAuto.i++; ytLoad({ ...yAuto.list[yAuto.i], auto: true }); return; }
        /* 100/101/150 são do vídeo, não do app: só os outros códigos vão para o monitoramento */
        if (![100, 101, 150].includes(e.data)) avisarErro('youtube-tocar', 'YouTube: erro ' + e.data, { codigo: e.data });
        $('yInfo').textContent = e.data === 101 || e.data === 150 ? 'Esse vídeo não deixa tocar fora do YouTube. Escolha outro da lista ou busque de novo.'
          : e.data === 100 ? 'Vídeo não encontrado (removido ou privado).' : 'O YouTube não conseguiu tocar esse vídeo (erro ' + e.data + ').';
      }
    }
  });
}
/* sobe a cada vídeo escolhido ou busca nova: uma busca automática que demorou compara e desiste */
let yVez = 0;
/* o vídeo guardado para a cifra (memória por cifra): carrega parado, sem gastar busca */
export function ytAbrir(v) { yVez++; yAuto = null; yWantSheet = false; $('ytInput').value = v.title || ''; ytLoad(v); $('yInfo').textContent = 'O vídeo que você usou com esta cifra. Dê play: a cifra acompanha.'; }
/* carrega um vídeo parado (como o Spotify Premium faz ao abrir a cifra); o play é seu */
function ytLoad(v) {
  yId = v.id; yContentDur = v.dur || 0; yHold = 0; yInAd = false;
  if (!v.dur) ytDurs([v.id]).then(m => { if (yId === v.id && m[v.id]) yContentDur = m[v.id]; });
  if (v.meta) yMeta = v.meta; else if (v.title) yMeta = ytParse(v.title, v.ch);
  else yMeta = { title: '', artist: '' };
  $('yTitle').textContent = v.title || 'Vídeo do YouTube';
  if (!v.quiet && !v.auto) $('yInfo').textContent = 'Pronto. Dê play aqui ou no vídeo.';
  store.set('ce_ytlast', JSON.stringify({ id: v.id, meta: v.meta?.daCifra ? v.meta : null })); /* sem título nem canal: ver semDadosDaApi (memoria.js) */
  lembrarTitulo(v.id, v.title);
  $('yLogo').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id);
  $('ytResults').querySelectorAll('button[data-y]').forEach(b => b.classList.toggle('on', b.dataset.y === v.id));
  if (!yReady) { yPending = v; ytEnsure(); return; }
  $('ytBox').hidden = false; treinoLugar();
  yLastT = -1; yMoved = false;
  yP.cueVideoById(v.id);
}
function ytRender(list) {
  yList = list;
  $('ytResults').innerHTML = list.length ? list.map(v =>
    `<li><button data-y="${esc(v.id)}"${v.id === yId ? ' class="on"' : ''}><img alt="" src="${esc(v.thumb || '')}"><span>${esc(v.title)}<em>${esc(v.ch || '')}${v.dur ? ' · ' + fmt(v.dur) : ''}</em></span></button></li>`
  ).join('') : '<li><small>Nada encontrado. Ajuste o texto da busca acima.</small></li>';
}
let yList = [];
/* o YouTube deixa guardar resultados da API por no máximo 30 dias: a busca vale 29 e depois é apagada */
const YTQ = 'ce_ytq:', YTQ_VALE = 29 * 864e5;
const ytCache = ck => { try { const c = JSON.parse(store.get(ck) || 'null'); if (c?.list?.length && Date.now() - c.at < YTQ_VALE) return c.list; } catch {} return null; };
function ytCacheLimpar() {
  const ks = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(k => k.startsWith(YTQ));
  for (const k of ks) if (!ytCache(k)) store.set(k, null);
}
const ytEsc = s => { const d = document.createElement('textarea'); d.innerHTML = s; return d.value; };
async function ytSearch(q) {
  const ck = YTQ + norm(q), c = ytCache(ck);
  if (c) return c;
  const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: '6', q, key: ytKey() }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const why = j.error?.errors?.[0]?.reason || '';
    throw new Error(/quota/i.test(why) ? 'o limite de buscas do dia acabou (volta amanhã). Cole o link do vídeo acima' : /keyInvalid|badRequest/i.test(why) || r.status === 400 ? 'a chave de API do YouTube não foi aceita' : r.status === 403 ? 'a chave de API do YouTube não permite este site' : 'erro ' + r.status);
  }
  const list = (j.items || []).filter(i => i.id?.videoId).map(i => ({ id: i.id.videoId, title: ytEsc(i.snippet.title), ch: ytEsc(i.snippet.channelTitle), thumb: i.snippet.thumbnails?.default?.url || '' }));
  const durs = await ytDurs(list.map(v => v.id));
  for (const v of list) if (durs[v.id]) v.dur = durs[v.id];
  if (list.length) store.set(ck, JSON.stringify({ at: Date.now(), list }));
  return list;
}
const ytSearchLink = q => '<a style="color:var(--acc)" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '">procure no YouTube</a>';
function ytKeyUi() {
  /* com a chave do app já no código, o painel da chave não aparece */
  $('ytKeyBox').hidden = !!APP_YT_KEY;
  $('ytKeyState').textContent = ytKey() ? (store.get('ce_ytkey') ? 'Usando a sua chave de API.' : 'Busca automática ligada.') + ' A música da cifra é procurada sozinha.'
    : 'Sem chave de API, a música não é procurada sozinha: cole o link do vídeo acima. Com uma chave (grátis, 100 buscas por dia), a cifra encontra a música.';
  $('ytKeyInput').value = store.get('ce_ytkey') || '';
}
/* busca automática ao abrir a cifra (sem Spotify Premium) */
export async function ytAuto(g) {
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  $('ytInput').value = q;
  ytEnsure();
  if (!ytKey()) { $('yInfo').innerHTML = 'Para ouvir “' + esc(q) + '”, ' + ytSearchLink(q) + ', copie o link do vídeo e cole acima.'; return; }
  $('yInfo').textContent = 'Buscando “' + q + '” no YouTube…';
  /* a resposta pode chegar depois de a pessoa abrir outra cifra ou escolher outro vídeo: aí ela não vale mais */
  const arq = cifraArq, vez = ++yVez, velha = () => arq !== cifraArq || vez !== yVez;
  try {
    const list = await ytSearch(q);
    if (velha()) return;
    ytRender(list);
    if (!list.length) { $('yInfo').textContent = 'Nada encontrado para “' + q + '”. Ajuste a busca acima.'; return; }
    yAuto = { list, i: 0 };
    yWantSheet = false;
    ytLoad({ ...list[0], meta: { title: g.title, artist: g.artist, daCifra: true }, auto: true });
    $('yInfo').textContent = 'Encontrado. Dê play: a cifra acompanha. Não é a gravação certa? Escolha outra abaixo.';
  } catch (err) { avisarErro('youtube-busca', err); if (!velha()) $('yInfo').innerHTML = 'Busca no YouTube: ' + esc(err.message) + '. Ou ' + ytSearchLink(q) + ' e cole o link acima.'; }
}
/* tocou um vídeo escolhido por você: abre a cifra dele, se estiver na sua pasta */
function ytSheet(m, raw) {
  if (!treeItems.length) return;
  const it = findSheetIn(treeItems, m.title, m.artist) || findSheetIn(treeItems, m.artist, m.title) || findSheet(m.title, m.artist);
  if (!it) { $('yInfo').textContent = '“' + (m.title || raw) + '” não tem cifra na sua pasta.'; return; }
  $('yInfo').textContent = 'Cifra aberta: ' + semExt(it.path.split('/').pop()) + '.';
  if (it.path === curPath) return;
  setCurPath(it.path); renderTree();
  setPlSkipFind(it.file.name);
  if (it.drive && !(it.file instanceof Blob)) driveOpen(it); else openPdf(it.file);
}
export const yToggle = () => { if (!yReady || !yId) { flash('Escolha um vídeo do YouTube primeiro.'); return; } if (yPlaying) yP.pauseVideo(); else comContagem(() => yP.playVideo()); };
export const ySeek = ms => { if (!yReady || !yId) return; yLastT = -1; yMoved = false; yP.seekTo(Math.max(0, ms) / 1000, true); };


/* comandos que rodavam ao carregar a página: o app.js chama no mesmo ponto de antes */
export function iniciarYouTube() {
  try { ytCacheLimpar(); } catch {}
  if (!Number.isFinite(yVol)) yVol = 100;
  $('yPlay').innerHTML = PLAY;
  $('yVol').oninput = () => yVolSet(+$('yVol').value, false);
  $('yMute').onclick = () => { if (yMuted || !yVol) yVolSet(yVol || yVolPrev || 100, false); else yVolSet(yVol, true); };
  yVolUi();
  setInterval(() => { yPrender(); if (curTab === 'yt' && yReady) yUi(); }, 250);
  $('ytKeyForm').onsubmit = e => { e.preventDefault(); store.set('ce_ytkey', $('ytKeyInput').value.trim() || null); ytKeyUi(); };
  ytKeyUi();
  $('ytForm').onsubmit = async e => {
    e.preventDefault();
    const q = $('ytInput').value.trim();
    if (!q) return;
    const vez = ++yVez, id = ytIdOf(q);
    if (id) { yAuto = null; yWantSheet = true; ytLoad({ id }); return; }
    if (!ytKey()) { $('yInfo').innerHTML = 'Para buscar aqui, coloque uma chave de API em “Busca automática pela cifra” (abaixo). Ou ' + ytSearchLink(q) + ' e cole o link acima.'; return; }
    $('ytResults').innerHTML = '<li><small>Buscando…</small></li>';
    try { const l = await ytSearch(q); if (vez === yVez) { ytRender(l); /* com vídeo aberto a lista fica abaixo do Treino: traz ela para a tela */ $('ytResults').scrollIntoView({ block: 'nearest' }); } }
    catch (err) { if (vez === yVez) $('ytResults').innerHTML = `<li><small>${esc(err.message)}</small></li>`; }
  };
  $('ytResults').onclick = e => {
    const b = e.target.closest('button[data-y]'); if (!b) return;
    const v = yList.find(x => x.id === b.dataset.y); if (!v) return;
    yAuto = null; yVez++;
    ytLoad(v);
    const m = ytParse(v.title, v.ch); yMeta = m; yWantSheet = false; ytSheet(m, v.title);
  };
  $('yPlay').onclick = yToggle;
  $('yBack').onclick = () => ySeek(yPosNow() - 10000);
  $('yFwd').onclick = () => ySeek(yPosNow() + 10000);
  $('yTrack').onclick = e => { const d = yDurNow(); if (!d) return; const r = e.currentTarget.getBoundingClientRect(); ySeek((e.clientX - r.left) / r.width * d); };
}
