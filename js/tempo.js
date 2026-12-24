// Mapa tempo → posição na cifra e andamento (BPM, fórmula de compasso, "Toque").
import { $, store } from './util.js';
import { fUrl, audioTempo, netTempo, metaKey } from './audio.js';
import { S, curTab, now, cur, setFollow, infoUi, ritmoUi } from './app.js';
import { scoreModel } from './partitura.js';

/* ---------- Mapa tempo → posição na cifra ---------- */
/* onde a música acaba na cifra: no fim da última página ou, quando a cifra termina em diagramas de acordes, onde eles
   começam. Sem isso a rolagem correria mais que a música para chegar até os desenhos. */
function fimDaMusica() {
  const k = S.rows.findLastIndex(r => !r.diagrama) + 1;
  return k > 0 && k < S.rows.length ? S.rows[k].pf : S.pages.length;
}
function basePts(dur) {
  const end = fimDaMusica();
  if (S.lyr && S.lyr.length >= 3) return { kind: 'letra', pts: [{ t: 0, pf: 0 }, ...S.lyr.filter(p => p.t < dur), { t: dur, pf: end }] };
  return { kind: 'linear', pts: [{ t: 0, pf: 0 }, { t: dur, pf: end }] };
}
const mono = pts => { const out = []; for (const p of pts) { const l = out.at(-1); if (!l || (p.t > l.t && p.pf >= l.pf)) out.push(p); } return out; };
/* interpolação linear numa lista de pontos ordenados por kx (ex.: lerp(pts, tempo, 't', 'pf')) */
export const lerp = (pts, x, kx, ky) => {
  if (!pts.length) return 0;
  if (x <= pts[0][kx]) return pts[0][ky];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][kx]) { const a = pts[i - 1], b = pts[i], f = b[kx] === a[kx] ? 1 : (x - a[kx]) / (b[kx] - a[kx]); return a[ky] + f * (b[ky] - a[ky]); }
  return pts.at(-1)[ky];
};
let mapCache = { key: '', pts: [], kind: '' };
/* mapa tempo → posição (pf) para cifras sem compassos: pontos { t, pf } em ordem, lidos com lerp() */
export function timeMap(dur) {
  const key = S.tok + '|' + S.ver + '|' + Math.round(dur);
  if (mapCache.key === key) return mapCache;
  const b = basePts(dur), base = mono(b.pts), marks = S.marks.filter(m => m.pf != null);
  /* as suas marcas "entortam" o tempo do mapa automático para bater com a gravação */
  const W = [{ x: 0, y: 0 }];
  for (const m of [...marks].sort((a, c) => a.t - c.t)) {
    const x = lerp(base, m.pf, 'pf', 't'), l = W.at(-1);
    if (x > l.x && m.t > l.y && m.t < dur) W.push({ x, y: m.t });
  }
  if (dur > W.at(-1).x && dur > W.at(-1).y) W.push({ x: dur, y: dur });
  const warp = x => lerp(W, x, 'x', 'y');
  const pts = mono([...base.map(p => ({ t: warp(p.t), pf: p.pf })), ...marks.map(m => ({ t: m.t, pf: m.pf, u: 1 }))]
    .sort((a, c) => a.t - c.t || (c.u || 0) - (a.u || 0)));
  mapCache = { key, pts, kind: b.kind };
  return mapCache;
}
/* partitura: tempo → posição na ordem de execução (k = compasso tocado nº k, com fração) */
export const isScore = () => { const sc = S && scoreModel(); return sc && sc.order.length >= 4 ? sc : null; };
let scCache = { key: '' };
/* andamento: BPM (batidas de semínima por minuto) e fórmula de compasso, guardados por partitura */
const sigBeats = sig => { const m = /^(\d{1,2})\/(\d{1,2})$/.exec(sig || ''); return m ? +m[1] * 4 / +m[2] : 0; };
/* BPM automático, nesta ordem: o seu (digitado ou tocado), o escrito na partitura, o medido no áudio (MP3), o da base pública do Deezer */
function autoBpm(sc, dur) {
  if (sc?.tempoTxt) return { bpm: sc.tempoTxt, src: 'partitura' };
  let b = 0, src = '';
  if (curTab === 'file' && audioTempo?.url === fUrl && audioTempo.bpm) { b = audioTempo.bpm; src = 'áudio'; }
  else if (curTab !== 'file') { const n = netTempo.get(metaKey()); if (n) { b = n; src = 'Deezer'; } }
  if (!b) return null;
  /* metade ou dobro? fica com o que bate com a duração da música e o número de compassos tocados */
  const beats = sigBeats(S.sig || sc?.sigAuto || '') || 4, K = sc?.order.length;
  if (dur > 30000 && K) {
    /* só corrige quando a diferença é claramente de 2× (partitura sem todas as repetições escritas daria outra proporção) */
    const r = Math.log2(b / (K * beats * 60000 / dur));
    if (Math.abs(r - 1) < 0.2) b /= 2; else if (Math.abs(r + 1) < 0.2) b *= 2;
  }
  return { bpm: Math.round(b), src };
}
export function tempoNow(sc, dur = cur().dur()) {
  const a = +S.bpm ? null : autoBpm(sc, dur), bpm = +S.bpm || a?.bpm || 0;
  let sig = S.sig || sc?.sigAuto || '', sigSrc = S.sig ? 'sua' : sc?.sigSrc || '';
  /* sem fórmula escrita: com um andamento confiável (o seu ou o da partitura), a duração da música mostra se são 2, 3 ou 4 tempos */
  if (!sig && bpm && dur > 30000 && sc?.order.length && (+S.bpm || a?.src === 'partitura')) {
    const est = bpm * dur / 60000 / sc.order.length;
    const c = [2, 3, 4].reduce((x, y) => Math.abs(Math.log(y / est)) < Math.abs(Math.log(x / est)) ? y : x);
    if (Math.abs(Math.log(c / est)) < 0.22) { sig = c + '/4'; sigSrc = 'duração'; }
  }
  sig ||= '4/4';
  const beats = sigBeats(sig);
  if (!(bpm >= 20 && bpm <= 400) || !beats) return null;
  return { bpm, sig, sigSrc, beats, D: beats * 60000 / bpm, auto: a?.src || '', t0: curTab === 'file' && audioTempo?.url === fUrl ? audioTempo.t0 || 0 : 0 };
}
export function tempoUi() {
  const sc = S && isScore();
  /* a cifra com letra não usa o BPM para rolar, mas o metrônomo e a contagem usam */
  $('tempo').hidden = $('metro').hidden = !S;
  if (!S) { ritmoUi(); return; }
  if (document.activeElement !== $('bpmIn')) $('bpmIn').value = S.bpm || '';
  const tp = tempoNow(sc), a = !S.bpm && tp?.auto;
  $('bpmIn').placeholder = a ? String(tp.bpm) : 'BPM';
  $('bpmIn').title = a ? `BPM automático (${tp.auto}): ${tp.bpm}. Digite outro valor para trocar.` : 'Andamento da música em batidas por minuto. ' + (sc ? 'Define a velocidade do quadro azul.' : 'Vale para o metrônomo e a contagem.');
  $('bpmUnit').textContent = a ? 'BPM auto' : 'BPM';
  $('bpmDe').textContent = a ? 'BPM automático' : 'Batidas por minuto';
  const sa = sc?.sigAuto || (tp?.sigSrc === 'duração' ? tp.sig : '');
  $('sigIn').options[0].textContent = 'Auto' + (sa ? ' (' + sa + ')' : ' (4/4)');
  $('sigIn').value = S.sig || '';
  ritmoUi();
}
function setBpm(v) {
  if (!S) return;
  v = Math.round(+v * 10) / 10;
  S.bpm = v >= 20 && v <= 400 ? v : 0;
  store.set('ce_bpm:' + S.name, S.bpm ? String(S.bpm) : null);
  setFollow(now() + 1500); tempoUi(); infoUi();
}
/* "toque o tempo": 4 toques ou mais dão o BPM */
let taps = [];
/* mapa tempo → compasso da partitura. W = âncoras { t, k } vindas das marcas do usuário (k = posição na ordem de
   execução); kAt(t) devolve k com fração. Com BPM, um compasso dura D ms; sem BPM, a duração é repartida. */
export function scoreMap(dur) {
  const sc = scoreModel(), tempo = tempoNow(sc, dur), key = S.tok + '|' + S.ver + '|' + Math.round(dur) + '|' + (tempo?.D || 0) + '|' + (tempo?.t0 || 0);
  if (scCache.key === key) return scCache;
  const K = sc.order.length, W = [], D = tempo?.D, t0 = tempo?.t0 || 0;
  const guess = t => {
    if (D) { const l = W.filter(w => w.t <= t).at(-1); return l ? l.k + (t - l.t) / D : Math.max(0, t - t0) / D; }
    if (!W.length) return t / dur * K;
    const l = W.at(-1);
    return l.k + (t - l.t) * slope();
  };
  const slope = () => {
    if (W.length >= 2) { const a = W[0], b = W.at(-1); if (b.t > a.t && b.k > a.k) return (b.k - a.k) / (b.t - a.t); }
    const l = W.at(-1);
    return dur > l.t && K > l.k ? (K - l.k) / (dur - l.t) : K / dur;
  };
  for (const mk of S.marks.filter(m => m.mi != null).sort((a, b) => a.t - b.t)) {
    const occ = []; sc.order.forEach((mi, k) => { if (sc.M[mi].id === mk.mi) occ.push(k); });
    if (!occ.length) continue;
    const kb = guess(mk.t), k = occ.reduce((a, b) => Math.abs(b - kb) < Math.abs(a - kb) ? b : a), l = W.at(-1);
    if (!l || (mk.t > l.t && k > l.k)) W.push({ t: mk.t, k });
  }
  const sl = W.length ? slope() : K / dur;
  /* com BPM: o quadro anda um compasso a cada D ms, a partir da sua marca mais recente */
  const kAt = D ? t => {
    let k;
    const l = W.filter(w => w.t <= t).at(-1);
    if (l) k = l.k + (t - l.t) / D;
    else if (W.length) k = W[0].k - (W[0].t - t) / D;
    else k = Math.max(0, t - t0) / D;
    return Math.max(0, Math.min(K - 0.001, k));
  } : t => {
    if (!W.length) return Math.min(K - 0.001, t / dur * K);
    if (t <= W[0].t) return W[0].k === 0 ? 0 : Math.max(0, W[0].k - (W[0].t - t) * sl);
    if (t >= W.at(-1).t) return Math.min(K - 0.001, W.at(-1).k + (t - W.at(-1).t) * sl);
    return lerp(W, t, 't', 'k');
  };
  scCache = { key, sc, K, W, kAt, tempo };
  return scCache;
}
/* posição de um compasso na tela, em px dentro da área das páginas */
export function mRect(m) {
  const p = S.pages[m.pi].el, h = (m.fy1 - m.fy0) * p.offsetHeight;
  return { x: p.offsetLeft + m.fx0 * p.offsetWidth, w: (m.fx1 - m.fx0) * p.offsetWidth, y: p.offsetTop + m.fy0 * p.offsetHeight, h };
}


/* comandos que rodavam ao carregar a página: o app.js chama no mesmo ponto de antes */
export function iniciarTempo() {
  $('bpmIn').onchange = () => setBpm($('bpmIn').value);
  $('bpmIn').onkeydown = e => { if (e.key === 'Enter') $('bpmIn').blur(); };
  $('bpmDown').onclick = () => setBpm((S?.bpm || +$('bpmIn').placeholder || 100) - 1);
  $('bpmUp').onclick = () => setBpm((S?.bpm || +$('bpmIn').placeholder || 100) + 1);
  $('sigIn').onchange = () => { if (!S) return; S.sig = $('sigIn').value; store.set('ce_sig:' + S.name, S.sig || null); tempoUi(); infoUi(); };
  $('tapBtn').onclick = () => {
    const t = now();
    taps = taps.filter(x => t - x < 2500).concat(t);
    if (taps.length >= 3) { const d = (taps.at(-1) - taps[0]) / (taps.length - 1); setBpm(Math.round(60000 / d)); }
    $('tapBtn').textContent = 'Toque ' + taps.length;
    clearTimeout($('tapBtn')._t); $('tapBtn')._t = setTimeout(() => { $('tapBtn').textContent = 'Toque'; }, 2500);
  };
}
