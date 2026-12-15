// Aba Link Spotify: player embutido (iFrame API do Spotify), 30 s sem login.
import { $, PLAY, PAUSE, fmt, store, trackId } from './util.js';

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
function loadLink(uri) {
  store.set('ce_link', uri); linkUri = uri;
  loadMeta(uri);
  if (eCtl) eCtl.loadUri(uri);
  else if (eApi) makeCtl(uri);
}
async function loadMeta(uri) {
  eMeta = { title: '', artist: '' };
  $('eTitle').textContent = 'Música carregada';
  $('eArtist').textContent = 'Use o botão de tocar abaixo';
  try {
    const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + uri.split(':').pop()));
    const j = await r.json();
    if (j.title) { $('eTitle').textContent = j.title; eMeta = { title: j.title, artist: '' }; }
  } catch {}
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
    if (!id) { $('eArtist').textContent = 'Link não reconhecido. Use um link de música (open.spotify.com/track/…).'; return; }
    loadLink('spotify:track:' + id);
  };
  $('ePlay').onclick = () => eCtl && eCtl.togglePlay();
  $('eBack').onclick = () => eCtl && eCtl.seek(Math.max(0, ePos / 1000 - 10));
  $('eFwd').onclick = () => eCtl && eCtl.seek(ePos / 1000 + 10);
  $('eTrack').onclick = e => { if (!eCtl || !eDur) return; const r = e.currentTarget.getBoundingClientRect(); eCtl.seek((e.clientX - r.left) / r.width * eDur / 1000); };
  es.src = 'https://open.spotify.com/embed/iframe-api/v1';
  es.async = true;
  document.body.append(es);
}
