// Aba Áudio (MP3): arquivo de áudio, BPM do áudio/Deezer e pasta de músicas.
import { $, esc, byName } from './util.js';
import { segCounts, bestMatch, clean, norm } from './nomes.js';
import { S, setPlSkipFind, openPdf, isAudio, curPath, setCurPath, treeItems, renderTree, curTab, tab, plNeed, plSay, cur, rate, rateUi, lpOn, infoUi } from './app.js';
import { isScore, tempoUi } from './tempo.js';
import { driveOpen } from './drive.js';

/* ---------- Arquivo de áudio (modo 3) ---------- */
export const au = $('audio');
export let fUrl = null, fMeta = { title: '', artist: '' }, fName = '';
export function loadAudio(file, quiet) {
  if (!file) return;
  /* música de fora da lista: quando ela acabar, a lista não continua. O aPlay marca a dele de novo. */
  if (aCur >= 0) { aCur = -1; aRender(); }
  if (fUrl) URL.revokeObjectURL(fUrl);
  const url = fUrl = URL.createObjectURL(file);
  /* o url é o deste arquivo: se outro entrar antes dos 300 ms, a análise deste não vale para ele */
  setTimeout(() => analyzeTempo(file, url), 300);
  au.src = fUrl;
  au.defaultPlaybackRate = au.playbackRate = rate();
  const n = file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();
  const [title = '', artist = ''] = n.split(/\s+[-–|]\s+/).map(clean);
  fMeta = { title, artist }; fName = file.name;
  $('fTitle').textContent = n;
  $('fInfo').textContent = quiet ? 'Encontrado na pasta da cifra. Toque aqui para treinar com velocidade ajustável.' : 'Pronto. Ajuste a velocidade em “Treino”, logo abaixo.';
  if (!quiet) tab('file');
  rateUi();
}
/* BPM do arquivo de áudio: envelope de ataques + autocorrelação (primeiros 2 minutos) */
export let audioTempo = null;
async function analyzeTempo(file, url) {
  try {
    const buf = await file.arrayBuffer();
    const ctx = new OfflineAudioContext(1, 2, 22050);
    const ab = await ctx.decodeAudioData(buf);
    if (url !== fUrl) return;
    const sr = ab.sampleRate, n = Math.min(ab.length, sr * 120), ch = ab.numberOfChannels;
    const hop = Math.round(sr / 100), win = hop * 2, F = Math.floor((n - win) / hop);
    if (F < 1000) return;
    const x = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ch; }
    /* energia por quadro (10 ms), em 2 faixas: graves (batida) e o resto (ataques) */
    const eL = new Float32Array(F), eH = new Float32Array(F);
    let lp = 0; const a = Math.exp(-2 * Math.PI * 200 / sr);
    const low = new Float32Array(n); for (let i = 0; i < n; i++) { lp = a * lp + (1 - a) * x[i]; low[i] = lp; }
    for (let f = 0; f < F; f++) { let sl = 0, sh = 0; for (let i = f * hop, e = i + win; i < e; i++) { sl += low[i] * low[i]; const h = x[i] - low[i]; sh += h * h; } eL[f] = Math.log(1e-6 + sl); eH[f] = Math.log(1e-6 + sh); }
    const on = new Float32Array(F);
    for (let f = 1; f < F; f++) on[f] = Math.max(0, eL[f] - eL[f - 1]) + Math.max(0, eH[f] - eH[f - 1]);
    let m = 0; for (let f = 0; f < F; f++) m += on[f]; m /= F;
    for (let f = 0; f < F; f++) on[f] = Math.max(0, on[f] - m);
    /* início da música: primeiro quadro com som de verdade */
    const tot = new Float32Array(F); let mx = -1e9; for (let f = 0; f < F; f++) { tot[f] = Math.max(eL[f], eH[f]); if (tot[f] > mx) mx = tot[f]; }
    let t0f = 0; while (t0f < F && tot[t0f] < mx - 6) t0f++;
    let bestL = 0, bestV = -1;
    const acf = l => { let s = 0; for (let f = 0; f + l < F; f++) s += on[f] * on[f + l]; return s / (F - l); };
    const lo = Math.floor(6000 / 220), hi = Math.ceil(6000 / 50);
    const A = []; for (let l = lo; l <= hi; l++) A[l] = acf(l);
    for (let l = lo + 1; l < hi; l++) {
      const bpm = 6000 / l, w = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2);
      const v = (A[l] + 0.5 * (A[2 * l] || 0) + 0.25 * (A[Math.round(l / 2)] || 0)) * w;
      if (v > bestV && A[l] >= A[l - 1] && A[l] >= A[l + 1]) { bestV = v; bestL = l; }
    }
    if (!bestL) return;
    /* refina com interpolação parabólica */
    const y0 = A[bestL - 1], y1 = A[bestL], y2 = A[bestL + 1], dl = (y0 - y2) / (2 * (y0 - 2 * y1 + y2) || 1);
    const bpm = Math.round(6000 / (bestL + (Math.abs(dl) < 1 ? dl : 0)) * 10) / 10;
    audioTempo = { url, bpm, t0: t0f * 10 };
    if (S) { S.ver++; tempoUi(); infoUi(); }
  } catch {}
}
/* BPM pela base pública do Deezer (para o Spotify, que não deixa analisar o áudio) */
export const netTempo = new Map(), netAsk = new Set();
export const metaKey = () => { const m = cur().meta?.() || {}; return norm((m.title || '') + ' ' + (m.artist || '')); };
function jsonp(url, ms = 8000) {
  return new Promise((ok, no) => {
    const cb = '__dz' + Math.random().toString(36).slice(2), s = document.createElement('script');
    const end = () => { delete window[cb]; s.remove(); clearTimeout(t); };
    const t = setTimeout(() => { end(); no(new Error('tempo esgotado')); }, ms);
    window[cb] = j => { end(); ok(j); };
    s.onerror = () => { end(); no(new Error('sem acesso')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
    document.head.append(s);
  });
}
async function netTempoCheck() {
  if (!S || curTab === 'file' || !isScore()) return;
  const m = cur().meta?.() || {}, key = metaKey();
  if (!m.title || netAsk.has(key)) return;
  netAsk.add(key);
  try {
    const q = m.artist ? `artist:"${m.artist}" track:"${m.title}"` : m.title;
    const r = await jsonp('https://api.deezer.com/search?q=' + encodeURIComponent(q) + '&limit=5');
    for (const it of (r?.data || []).slice(0, 3)) {
      const tr = await jsonp('https://api.deezer.com/track/' + it.id);
      if (tr?.bpm > 30) { netTempo.set(key, tr.bpm); if (S) { S.ver++; tempoUi(); } return; }
    }
  } catch {}
}
/* ---------- Pasta de músicas (modo Áudio): lista tipo playlist, com cifra ↔ música nos dois sentidos ---------- */
export let aItems = [], aCur = -1;
const aMeta = f => { const n = f.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/^\s*\d{1,3}\s*[-–.)]?\s+/, '').trim(); const [title = n, artist = ''] = n.split(/\s+[-–|]\s+/).map(x => x.trim()); return { title, artist, n }; };
function aSetList(files, name) {
  aItems = files.sort((x, y) => byName(x.webkitRelativePath || x.name, y.webkitRelativePath || y.name)).map(file => ({ file, ...aMeta(file) }));
  aCur = -1; $('aName').textContent = name; $('aBox').hidden = false; tab('file'); aRender();
}
export function aRender() {
  const rep = segCounts(aItems.map(x => x.file.name));
  for (const it of aItems) { it.sh = treeItems.length ? bestMatch(it.file.name, treeItems, t => t.path.split('/').pop(), rep)?.x || null : null; it.sheet = !!it.sh; }
  const n = aItems.filter(x => x.sheet).length;
  $('aCount').textContent = aItems.length + ' música' + (aItems.length > 1 ? 's' : '') + (treeItems.length ? ' · ' + n + ' com cifra' : '');
  $('aList').innerHTML = aItems.map((it, i) => `<li><button data-a="${i}"${i === aCur ? ' class="on"' : ''}><i>${i + 1}</i><span>${esc(it.title)}<em>${it.artist ? esc(it.artist) + ' · ' : ''}${!treeItems.length ? 'abra a pasta de cifras' : it.sheet ? '<b class="yes">tem cifra</b>' : 'sem cifra'}</em></span></button></li>`).join('');
  $('aList').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
/* o áudio da lista que combina com a cifra aberta (título da música no nome do PDF) */
export function audioForSheet(pdfName) {
  if (!aItems.length) return null;
  return bestMatch(pdfName, aItems, x => x.file.name, segCounts(treeItems.map(t => t.path.split('/').pop())))?.x || null;
}
/* toca a música da lista; com withSheet, abre a cifra dela (ou o convite para enviar) */
export function aPlay(it, withSheet = true) {
  const i = aItems.indexOf(it); if (i < 0) return;
  loadAudio(it.file, true); aCur = i; $('fInfo').textContent = 'Da sua lista de músicas' + (it.artist ? ' · ' + it.artist : '') + '.'; if (withSheet) tab('file'); aRender();
  if (withSheet) {
    au.play().catch(() => {});
    const sh = treeItems.length && (bestMatch(it.file.name, treeItems, t => t.path.split('/').pop(), segCounts(aItems.map(x => x.file.name)))?.x || null);
    if (sh) {
      plSay('“' + it.title + '”: cifra aberta.', true);
      if (sh.path !== curPath) { setCurPath(sh.path); renderTree(); setPlSkipFind(sh.file.name); if (sh.drive && !(sh.file instanceof Blob)) driveOpen(sh); else openPdf(sh.file); }
    } else { plSay('“' + it.title + '” não tem cifra na sua pasta.'); plNeed({ name: it.title, artists: it.artist ? [{ name: it.artist }] : [], uri: 'file:' + it.n }); }
  }
}


/* comandos que rodavam ao carregar a página: o app.js chama no mesmo ponto de antes */
export function iniciarAudio() {
  au.preservesPitch = true; au.webkitPreservesPitch = true;
  au.preservesPitch = true; au.webkitPreservesPitch = true;
  setInterval(netTempoCheck, 3000);
  $('fPick').onclick = () => $('fInput').click();
  $('fInput').onchange = e => { const fs = [...e.target.files].filter(isAudio); e.target.value = ''; if (fs.length > 1) aSetList(fs, 'Músicas escolhidas'); else loadAudio(fs[0]); };
  $('fDirPick').onclick = () => $('fDir').click();
  $('fDir').onchange = e => { const fs = [...e.target.files].filter(isAudio); const root = (e.target.files[0]?.webkitRelativePath || '').split('/')[0]; e.target.value = ''; if (fs.length) aSetList(fs, root || 'Suas músicas'); else { $('aBox').hidden = false; $('aList').innerHTML = '<li><small>Nenhum áudio nessa pasta (MP3, M4A, WAV, OGG, FLAC).</small></li>'; } };
  $('aList').onclick = e => { const b = e.target.closest('button[data-a]'); if (b) aPlay(aItems[+b.dataset.a]); };
  au.addEventListener('ended', () => { if (aCur >= 0 && aCur + 1 < aItems.length && !lpOn) aPlay(aItems[aCur + 1]); });
}
