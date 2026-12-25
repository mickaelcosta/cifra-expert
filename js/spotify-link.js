// Aba Link Spotify: player embutido (iFrame API do Spotify), 30 s sem login.
// O player aparece inteiro e sem nada por cima: as regras do Spotify proíbem escondê-lo ou trocar o visual dele.
// A iFrame API só sabe tocar, pausar e pular para um ponto: sem volume nem troca de música.
import { $, store, trackId } from './util.js';

/* ---------- Modo 1: Embed (iFrame API) ---------- */
export let linkUri = '', eCtl = null, ePaused = true, ePos = 0, eDur = 0, eAt = 0, eMeta = { title: '', artist: '' };
let eApi = null;
function makeCtl(uri) {
  eApi.createController($('embed'), { uri, width: '100%', height: 152 }, c => {
    eCtl = c;
    c.addListener('playback_update', e => {
      const d = e.data; ePaused = d.isPaused; ePos = d.position; eDur = d.duration; eAt = performance.now();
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
  $('embedBox').hidden = $('eBack').hidden = false;
  if (eCtl) eCtl.loadUri(uri);
  else if (eApi) makeCtl(uri);
}
/* o player já mostra nome e capa; o nome aqui serve para procurar a letra sincronizada. O oEmbed (sem login) não dá o artista */
async function loadMeta(uri) {
  eMeta = { title: '', artist: '' };
  try {
    const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + uri.split(':').pop()));
    const j = await r.json();
    if (uri === linkUri && j.title) eMeta = { title: j.title, artist: '' };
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
  es.src = 'https://open.spotify.com/embed/iframe-api/v1';
  es.async = true;
  document.body.append(es);
}
