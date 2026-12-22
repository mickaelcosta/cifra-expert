// Aba Link Spotify: player embutido (iFrame API do Spotify), 30 s sem login.
// O visual é o do player do Premium (capa, título, controles, barra de tempo); o player do Spotify fica escondido
// embaixo, porque é ele que toca. A iFrame API só sabe tocar, pausar e pular para um ponto: sem volume nem troca de música.
import { $, PLAY, PAUSE, fmt, store, trackId, spLink } from './util.js';

/* ---------- Modo 1: Embed (iFrame API) ---------- */
export let linkUri = '', eCtl = null, ePaused = true, ePos = 0, eDur = 0, eAt = 0, eMeta = { title: '', artist: '' };
let eApi = null;
function makeCtl(uri) {
  eApi.createController($('embed'), { uri, width: '100%', height: 152 }, c => {
    eCtl = c;
    c.addListener('playback_update', e => {
      const d = e.data; ePaused = d.isPaused; ePos = d.position; eDur = d.duration; eAt = performance.now();
      $('ePlay').innerHTML = ePaused ? PLAY : PAUSE;
      $('ePlay').setAttribute('aria-label', ePaused ? 'Tocar' : 'Pausar');
      $('eCur').textContent = fmt(ePos); $('eDur').textContent = fmt(eDur);
      $('eFill').style.width = eDur ? (ePos / eDur * 100) + '%' : 0;
    });
  });
}
/* avisos da aba (link errado, busca automática) ficam numa linha própria, sem apagar a música carregada */
export function linkAviso(html, erro) {
  $('eMsg').innerHTML = html || ''; $('eMsg').hidden = !html; $('eMsg').classList.toggle('erro', !!erro);
}
function loadLink(uri) {
  store.set('ce_link', uri); linkUri = uri; linkAviso('');
  loadMeta(uri);
  if (eCtl) eCtl.loadUri(uri);
  else if (eApi) makeCtl(uri);
}
async function loadMeta(uri) {
  $('eOpen').href = spLink(uri);
  eMeta = { title: '', artist: '' };
  $('eTitle').textContent = 'Música carregada';
  $('eArtist').textContent = 'Toque no play para ouvir';
  capa('');
  /* o oEmbed do Spotify (sem login) dá o nome e a capa, mas não o artista */
  try {
    const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + uri.split(':').pop()));
    const j = await r.json();
    if (uri !== linkUri) return;
    if (j.title) { $('eTitle').textContent = j.title; eMeta = { title: j.title, artist: '' }; $('eArtist').textContent = 'Spotify'; }
    capa(j.thumbnail_url || '');
  } catch {}
}
function capa(url) {
  $('eArt').style.backgroundImage = url ? `url("${url.replace(/"/g, '%22')}")` : '';
  $('eArt').textContent = url ? '' : '♪';
}
/* o link guardado para a cifra (memória por cifra) */
export function linkAbrir(uri) {
  $('linkInput').value = 'https://open.spotify.com/track/' + uri.split(':').pop();
  if (eApi) loadLink(uri); else { store.set('ce_link', uri); linkUri = uri; }
}
const es = document.createElement('script');


/* comandos que rodavam ao carregar a página: o app.js chama no mesmo ponto de antes */
export function iniciarSpotifyLink() {
  $('ePlay').innerHTML = PLAY;
  window.onSpotifyIframeApiReady = api => {
    eApi = api;
    const last = store.get('ce_link');
    if (last) { $('linkInput').value = 'https://open.spotify.com/track/' + last.split(':').pop(); loadLink(last); }
  };
  $('linkForm').onsubmit = e => {
    e.preventDefault();
    const id = trackId($('linkInput').value);
    if (!id) { linkAviso('Link não reconhecido. Use um link de música (open.spotify.com/track/…).', true); return; }
    loadLink('spotify:track:' + id);
  };
  $('ePlay').onclick = () => eCtl && eCtl.togglePlay();
  $('eRestart').onclick = () => eCtl && eCtl.seek(0);
  $('eBack').onclick = () => eCtl && eCtl.seek(Math.max(0, ePos / 1000 - 10));
  $('eFwd').onclick = () => eCtl && eCtl.seek(ePos / 1000 + 10);
  $('eTrack').onclick = e => { if (!eCtl || !eDur) return; const r = e.currentTarget.getBoundingClientRect(); eCtl.seek((e.clientX - r.left) / r.width * eDur / 1000); };
  $('embedBtn').onclick = () => {
    const box = $('embedBox'), abrir = box.hasAttribute('data-fechado');
    box.toggleAttribute('data-fechado', !abrir);
    $('embedBtn').setAttribute('aria-expanded', String(abrir));
    $('embedBtn').textContent = abrir ? 'Esconder o player do Spotify' : 'Mostrar o player do Spotify';
  };
  es.src = 'https://open.spotify.com/embed/iframe-api/v1';
  es.async = true;
  document.body.append(es);
}
