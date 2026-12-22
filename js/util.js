// Utilidades comuns: atalhos do DOM, formatação e localStorage.
export const $ = id => document.getElementById(id);
export const PLAY = '<svg class="icon" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>';
export const PAUSE = '<svg class="icon" viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
export const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/* observadores de store.set: a nuvem (nuvem.js) fica sabendo do que mudou para guardar na conta */
const aoMudar = [];
export const observarStore = fn => { aoMudar.push(fn); };
export const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => {
    try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {}
    for (const fn of aoMudar) fn(k, v ?? null);
  }
};
export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export const trackId = s => { const m = String(s).match(/(?:track[/:])([A-Za-z0-9]{22})/); return m ? m[1] : null; };
/* link da música, do artista ou da playlist no Spotify (spotify:track:ID → open.spotify.com/track/ID).
   As regras do Spotify pedem o link de volta em todo lugar que mostra nome ou capa. */
export const spLink = uri => { const [, tipo, id] = String(uri || '').split(':'); return 'https://open.spotify.com/' + (tipo && id ? tipo + '/' + encodeURIComponent(id) : ''); };
export const stem = n => n.replace(/^.*\//, '').replace(/\.[^.]+$/, '').trim().toLowerCase();
export const byName = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
