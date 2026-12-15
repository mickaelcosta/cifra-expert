// Letra sincronizada (LRCLIB) e alinhamento com as linhas do PDF.
import { norm, toks } from './nomes.js';
import { S, lastGuess, cur } from './app.js';

/* ---------- Letra sincronizada (LRCLIB, gratuito) ---------- */
const lyrCache = new Map();
async function fetchLyrics(title, artist, dur) {
  const k = norm(title) + '|' + norm(artist);
  if (lyrCache.has(k)) return lyrCache.get(k);
  const get = async (path, params) => {
    try { const r = await fetch('https://lrclib.net/api/' + path + '?' + new URLSearchParams(params)); return r.ok ? await r.json() : null; }
    catch { return null; }
  };
  let list = [];
  if (artist) { const j = await get('get', { track_name: title, artist_name: artist }); if (j) list.push(j); }
  if (!list.some(x => x.syncedLyrics)) list = list.concat(await get('search', artist ? { track_name: title, artist_name: artist } : { q: title }) || []);
  if (!list.some(x => x.syncedLyrics) && artist) list = list.concat(await get('search', { q: title + ' ' + artist }) || []);
  list = list.filter(x => x.syncedLyrics && !x.instrumental);
  if (dur) list.sort((a, b) => Math.abs(a.duration * 1000 - dur) - Math.abs(b.duration * 1000 - dur));
  const lines = [];
  for (const ln of (list[0]?.syncedLyrics || '').split('\n')) {
    const tags = [...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], text = ln.replace(/\[[^\]]*\]/g, '').trim();
    if (text) for (const m of tags) lines.push({ t: (+m[1] * 60 + +m[2]) * 1000, text });
  }
  lines.sort((a, b) => a.t - b.t);
  const res = lines.length ? lines : null;
  lyrCache.set(k, res);
  return res;
}
/* casa as linhas da letra com as linhas do PDF, na ordem (alinhamento de sequências) */
export function alignLyrics(lines, rows) {
  const A = lines.map(l => new Set(toks(l.text))), B = rows.map(r => new Set(toks(r.text)));
  const sim = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const w of a) if (b.has(w)) n++; return 2 * n / (a.size + b.size); };
  const n = A.length, m = B.length, dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = sim(A[i - 1], B[j - 1]);
    dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1], s >= 0.5 ? dp[i - 1][j - 1] + s : -1);
  }
  const pts = [];
  for (let i = n, j = m; i > 0 && j > 0;) {
    const s = sim(A[i - 1], B[j - 1]);
    if (s >= 0.5 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + s)) < 1e-4) { pts.push({ t: lines[i - 1].t, pf: rows[j - 1].pf }); i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) i--; else j--;
  }
  return pts.reverse();
}
function songMeta() {
  const m = cur().meta() || {};
  const title = (m.title || lastGuess.title || '').replace(/\s+-\s+.*$/, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim();
  return { title, artist: m.artist || lastGuess.artist || '' };
}
/* chamada a cada segundo: quando a música (título/artista) muda, busca a letra e guarda em S.lyr os pontos
   { t, pf } que o timeMap usa; S.lyrState diz o que aconteceu (busca, ok, nao-casou, sem-letra) */
export function lyrCheck() {
  if (!S || !S.lyric.length) return;
  const { title, artist } = songMeta();
  if (!title) return;
  const key = S.tok + '|' + norm(title) + '|' + norm(artist), s = S;
  if (key === s.lyrKey) return;
  s.lyrKey = key; s.lyrState = 'busca';
  fetchLyrics(title, artist, cur().dur()).then(lines => {
    if (s.lyrKey !== key) return;
    s.lyrLines = lines;
    s.lyr = lines ? alignLyrics(lines, s.lyric) : null;
    s.lyrState = lines ? (s.lyr.length >= 3 ? 'ok' : 'nao-casou') : 'sem-letra';
    s.ver++;
  });
}

