// Aba Spotify Premium: login PKCE, Web Playback SDK, volume e busca.
import { comContagem } from './metronomo.js';
import { $, PLAY, PAUSE, fmt, store, esc, trackId, spLink } from './util.js';
import { avisarErro } from './erros.js';
import { treeSaveJump, plStop, plTrack, runAuto } from './app.js';

/* ID público do app no Spotify (não é segredo); quem quiser usa o seu em "Usar meu próprio…" */
const APP_SPOTIFY_CID = 'bd64e3bb083347298444453aa478ac12';
export const spCid = () => store.get('ce_cid') || APP_SPOTIFY_CID;

/* ---------- Modo 2: Premium (PKCE + Web Playback SDK) ---------- */
export const REDIRECT = location.origin + location.pathname;
const SCOPES = 'streaming user-read-email user-read-private user-modify-playback-state playlist-read-private playlist-read-collaborative';

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function login(cid) {
  if (location.protocol === 'file:') { $('premMsg').textContent = 'Abra a página por http://127.0.0.1 (veja as instruções abaixo).'; return; }
  const ver = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const chal = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
  sessionStorage.setItem('ce_ver', ver);
  if (cid !== APP_SPOTIFY_CID) store.set('ce_cid', cid);
  $('premMsg').textContent = 'Abrindo o login do Spotify…';
  await treeSaveJump();
  location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: cid, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES,
    code_challenge_method: 'S256', code_challenge: chal
  });
}
export async function tokenReq(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: spCid(), ...params })
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || 'Falha no login'), { codigo: j.error });
  store.set('ce_tok', JSON.stringify({ a: j.access_token, r: j.refresh_token || JSON.parse(store.get('ce_tok') || '{}').r, x: Date.now() + (j.expires_in - 60) * 1000 }));
}
/* player e buscas pedem o token ao mesmo tempo: todos esperam a mesma renovação */
let renovando = null;
async function token() {
  const t = JSON.parse(store.get('ce_tok') || 'null');
  if (!t) throw new Error('Não conectado');
  if (Date.now() < t.x) return t.a;
  renovando ||= tokenReq({ grant_type: 'refresh_token', refresh_token: t.r }).finally(() => { renovando = null; });
  try { await renovando; }
  catch (err) {
    /* invalid_grant: o Spotify encerrou a sessão, e só um login novo resolve. Sem internet o erro é outro, e o login fica. */
    if (err.codigo === 'invalid_grant') { spFim(); throw new Error('Sua sessão do Spotify terminou. Entre de novo.'); }
    throw err;
  }
  return JSON.parse(store.get('ce_tok')).a;
}
function spFim() {
  store.set('ce_tok', null);
  sdk?.disconnect(); deviceId = null; pPlaying = false;
  $('player').hidden = true; $('setup').hidden = false;
  $('premMsg').textContent = 'Sua sessão do Spotify terminou. Entre de novo para continuar.';
}
export async function api(path, opt = {}) {
  const r = await fetch('https://api.spotify.com/v1' + path, { ...opt, headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' } });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error?.message || ('Erro ' + r.status));
  return j;
}

/* volume do player Premium (0–100), guardado no navegador */
export const VOL_ON = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';
export const VOL_OFF = '<svg viewBox="0 0 24 24"><path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zM19 12c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/></svg>';
export let vol = Math.max(0, Math.min(100, +(store.get('ce_vol') ?? 80))), volMuted = store.get('ce_mute') === '1', volPrev = vol || 80;
const volNow = () => volMuted ? 0 : vol / 100;
function volUi() {
  $('pVol').value = volMuted ? 0 : vol;
  $('pVolOut').textContent = (volMuted ? 0 : vol) + '%';
  $('pMute').innerHTML = volMuted || !vol ? VOL_OFF : VOL_ON;
  $('pMute').setAttribute('aria-label', volMuted ? 'Ligar o som' : 'Tirar o som'); $('pMute').title = $('pMute').getAttribute('aria-label');
}
export function volSet(v, muted) {
  vol = Math.round(Math.max(0, Math.min(100, v))); volMuted = !!muted;
  if (vol) volPrev = vol;
  store.set('ce_vol', String(vol)); store.set('ce_mute', volMuted ? '1' : '0');
  volUi(); if (!pendingPause) sdk?.setVolume(volNow());
}
export let sdk = null, deviceId = null, pPlaying = false, pPos = 0, pDur = 0, pAt = 0, pMeta = { title: '', artist: '' }, pUri = '';
function showState(s) {
  if (!s) return;
  const t = s.track_window.current_track;
  if (pendingPause && t?.uri === pendingPause && !s.paused) {
    pendingPause = null;
    sdk.pause().then(() => sdk.setVolume(volNow()));
  }
  pPlaying = !s.paused; pPos = s.position; pDur = s.duration; pAt = performance.now();
  pMeta = { title: t?.name || '', artist: t?.artists?.[0]?.name || '' }; pUri = t?.uri || '';
  plTrack(s, t);
  $('pTitle').textContent = t?.name || '—'; $('pOpen').href = spLink(t?.uri);
  $('pArtist').textContent = (t?.artists || []).map(a => a.name).join(', ');
  const img = t?.album?.images?.[0]?.url;
  $('pArt').style.backgroundImage = img ? `url("${img}")` : '';
  $('pArt').textContent = img ? '' : '♪';
  $('pPlay').innerHTML = pPlaying ? PAUSE : PLAY;
  $('pPlay').setAttribute('aria-label', pPlaying ? 'Pausar' : 'Tocar');
}
function tick() {
  const pos = pPlaying ? Math.min(pDur, pPos + performance.now() - pAt) : pPos;
  $('pCur').textContent = fmt(pos); $('pDur').textContent = fmt(pDur);
  $('pFill').style.width = pDur ? (pos / pDur * 100) + '%' : 0;
  requestAnimationFrame(tick);
}
let pendingPause = null, pendingAuto = null;
export const setPendingAuto = v => { pendingAuto = v; };
/* sobe a cada música escolhida ou busca nova: uma busca automática que demorou compara e desiste (runAuto, no app.js) */
export let pVez = 0;
export const pNovaVez = () => ++pVez;
export async function playUri(uri, paused) {
  pVez++;
  sdk?.activateElement?.();
  plStop();
  if (!deviceId) { $('devState').textContent = 'O player ainda está conectando, tente de novo em instantes.'; return; }
  if (paused) { pendingPause = uri; await sdk.setVolume(0); setTimeout(() => { if (pendingPause === uri) { pendingPause = null; sdk.setVolume(volNow()); } }, 4000); }
  try { await api('/me/player/play?device_id=' + deviceId, { method: 'PUT', body: JSON.stringify({ uris: [uri] }) }); }
  catch (err) { avisarErro('premium-tocar', err); pendingPause = null; sdk.setVolume(volNow()); $('devState').textContent = 'Não foi possível tocar: ' + err.message; }
}
export function startSdk() {
  $('setup').hidden = true; $('player').hidden = false;
  requestAnimationFrame(tick);
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdk = new Spotify.Player({ name: 'Cifra Expert', getOAuthToken: cb => token().then(cb).catch(err => { $('devState').textContent = 'Não foi possível conectar: ' + err.message; }), volume: volNow() });
    sdk.addListener('ready', ({ device_id }) => { deviceId = device_id; $('devState').textContent = 'Player conectado à sua conta.'; if (pendingAuto) { const g = pendingAuto; pendingAuto = null; if (g.uri) playUri(g.uri, true); else runAuto(g); } });
    sdk.addListener('not_ready', () => { deviceId = null; $('devState').textContent = 'Player desconectado.'; });
    sdk.addListener('player_state_changed', showState);
    sdk.addListener('authentication_error', ({ message }) => { avisarErro('premium-player', 'Spotify: authentication_error: ' + message); $('devState').textContent = 'Erro de login: ' + message; });
    sdk.addListener('account_error', () => { $('devState').textContent = 'Esta conta não é Premium ou não está liberada no app (User Management).'; });
    sdk.addListener('initialization_error', ({ message }) => { avisarErro('premium-player', 'Spotify: initialization_error: ' + message); $('devState').textContent = 'Seu navegador não suporta o player: ' + message; });
    sdk.connect();
  };
  const s = document.createElement('script');
  s.src = 'https://sdk.scdn.co/spotify-player.js';
  document.body.append(s);
}

/* o ícone ao lado de cada resultado: o Spotify pede o link de volta junto do nome e da capa */
export const spAbrir = uri => `<a class="spGo" href="${esc(spLink(uri))}" target="_blank" rel="noopener" title="Ouvir no Spotify" aria-label="Ouvir no Spotify"><img alt="" src="icones/spotify-icone.svg"></a>`;
export function render(items) {
  $('results').innerHTML = items.length ? items.map(t =>
    `<li><button data-uri="${esc(t.uri)}"><img alt="" src="${esc(t.album?.images?.at(-1)?.url || '')}"><span>${esc(t.name)}<em>${esc(t.artists.map(a => a.name).join(', '))}</em></span></button>${spAbrir(t.uri)}</li>`
  ).join('') : '<li><small>Nada encontrado. Ajuste o texto da busca acima.</small></li>';
}
export const searchTracks = async q => (await api('/search?' + new URLSearchParams({ q, type: 'track', limit: 5 })))?.tracks?.items || [];


/* comandos que rodavam ao carregar a página: o app.js chama no mesmo ponto de antes */
export function iniciarSpotifyPremium() {
  $('redir').textContent = REDIRECT;
  if (location.protocol === 'file:') $('fileWarn').hidden = false;
  $('cidInput').value = store.get('ce_cid') || '';
  if (APP_SPOTIFY_CID) {
    /* site com app próprio: um botão de entrar; o campo de Client ID fica escondido em "Usar meu próprio app" */
    $('appLogin').hidden = false; $('cidForm').hidden = true;
    $('setup').querySelector('.hint').textContent = 'Toca a música inteira aqui dentro, com busca e playlists. Precisa de conta Spotify Premium liberada no app.';
    const own = document.createElement('details'); own.innerHTML = '<summary>Usar meu próprio app do Spotify</summary>';
    $('cidForm').hidden = false; own.append($('cidForm')); $('appLogin').after(own);
    $('appLoginBtn').onclick = () => login(spCid());
  }
  $('cidForm').onsubmit = e => { e.preventDefault(); const v = $('cidInput').value.trim(); if (v) login(v); };
  $('logout').onclick = async () => { store.set('ce_tok', null); sdk?.disconnect(); await treeSaveJump(); location.reload(); };
  if (!Number.isFinite(vol)) vol = 80;
  $('pVol').oninput = () => volSet(+$('pVol').value, false);
  $('pMute').onclick = () => { if (volMuted || !vol) volSet(vol || volPrev || 80, false); else volSet(vol, true); };
  volUi();
  $('pPlay').innerHTML = PLAY;
  $('pPlay').onclick = () => { sdk?.activateElement?.(); if (pPlaying) sdk?.togglePlay(); else comContagem(() => sdk?.togglePlay()); };
  $('pBack').onclick = () => sdk?.seek(Math.max(0, pPos + (pPlaying ? performance.now() - pAt : 0) - 10000));
  $('pFwd').onclick = () => sdk?.seek(pPos + (pPlaying ? performance.now() - pAt : 0) + 10000);
  $('pTrack').onclick = e => { if (!sdk || !pDur) return; const r = e.currentTarget.getBoundingClientRect(); sdk.seek(Math.round((e.clientX - r.left) / r.width * pDur)); };
  $('searchForm').onsubmit = async e => {
    e.preventDefault();
    const q = $('searchInput').value.trim();
    if (!q) return;
    const id = trackId(q);
    if (id) { playUri('spotify:track:' + id); return; }
    const vez = ++pVez;
    try { const l = await searchTracks(q); if (vez === pVez) render(l); }
    catch (err) { if (vez === pVez) $('results').innerHTML = `<li><small>${esc(err.message)}</small></li>`; }
  };
}
