// Roteiro das cifras com letra (sem compassos): linhas, repetições e pulos, tempo → linha.
import { store, esc } from './util.js';
import { S, pxOf, drawMarks, popId, setPopId, closePop, openPop, infoUi } from './app.js';
import { lerp, isScore } from './tempo.js';
import { alignLyrics } from './letra.js';

/* ---------- Roteiro das cifras com letra (sem compassos) ---------- */
/* linhas da cifra para o Roteiro da letra (com cache em S.line até S.ver mudar):
   { U: [{ id: 'L<n>', pf0, pf1, text, lyric, chords, ignore, repStart, repEnd, times, jump, fine }], order: índices de U na ordem tocada }.
   Linha de acordes + linha de letra logo abaixo viram uma linha só; um bloco de tablatura também. */
export function lineModel() {
  if (!S || !S.rows?.length) return null;
  if (S.lineVer === S.ver) return S.line;
  S.lineVer = S.ver; S.line = null;
  const lyr = new Set(S.lyric);
  const rows = S.rows.filter(r => r.text && r.text.trim());
  const U = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], nx = rows[i + 1];
    const isLyr = lyr.has(r);
    /* tablatura (E|---, B|---…): o bloco inteiro vira uma linha só do roteiro */
    const TAB = /^\s*[A-Ga-g][#b]?\s*\|.*-{3,}/;
    if (TAB.test(r.text)) {
      let j = i;
      while (rows[j + 1] && TAB.test(rows[j + 1].text) && Math.floor(rows[j + 1].pf) === Math.floor(r.pf)) j++;
      U.push({ pf0: r.pf, lyric: '', text: 'Tablatura (' + (j - i + 1) + ' cordas)' }); i = j; continue;
    }
    /* linha de acordes logo acima de uma linha de letra: as duas viram uma linha só do roteiro */
    if (!isLyr && nx && lyr.has(nx) && Math.floor(nx.pf) === Math.floor(r.pf) && nx.pf - r.pf < 0.035) {
      U.push({ pf0: r.pf, lyric: nx.text, text: nx.text, chords: r.text }); i++;
    } else U.push({ pf0: r.pf, lyric: isLyr ? r.text : '', text: r.text });
  }
  if (U.length < 3) return null;
  U.forEach((u, i) => {
    const nx = U[i + 1], pg = Math.floor(u.pf0);
    u.id = 'L' + i; u.pi = pg;
    u.pf1 = nx && Math.floor(nx.pf0) === pg ? Math.min(nx.pf0, u.pf0 + (u.text.startsWith('Tablatura') ? 0.2 : 0.08)) : Math.min(pg + 1, u.pf0 + 0.04);
  });
  const ed = S.ledits || {};
  for (const u of U) { const e = ed[u.id] || {}; Object.assign(u, { ignore: !!e.ignore, repStart: !!e.repStart, repEnd: !!e.repEnd, times: e.times || 2, jump: e.jump || 0, fine: !!e.fine }); }
  let start = 0;
  U.forEach((u, i) => { if (u.repStart) start = i; if (u.repEnd) { u.secStart = start; start = i + 1; } });
  const order = [], cnt = new Map(), done = new Set(), hasJump = U.some(u => u.jump && !u.ignore);
  let i = 0, steps = 0;
  while (i < U.length && steps++ < 20000) {
    const u = U[i];
    if (u.ignore) { i++; continue; }
    order.push(i);
    /* "Fim" vale depois de um pulo (como o Fine da partitura); sem nenhum pulo no roteiro, vale direto */
    if (u.fine && (done.size || !hasJump)) break;
    if (u.repEnd) {
      const c = cnt.get(i) || 1;
      if (c < u.times) { cnt.set(i, c + 1); i = u.secStart; continue; }
      cnt.delete(i);
    }
    if (u.jump && !done.has(i) && U[u.jump - 1]) { done.add(i); i = u.jump - 1; continue; }
    i++;
  }
  S.line = { U, order };
  return S.line;
}
/* o Roteiro da letra só comanda a rolagem depois que o usuário ajustou alguma linha */
export const lineOn = () => S && !isScore() && Object.keys(S.ledits || {}).length > 0 && lineModel();
let lnCache = { key: '' };
export function lineMap(dur) {
  const lm = lineModel(), key = S.tok + '|' + S.ver + '|' + Math.round(dur);
  if (lnCache.key === key) return lnCache;
  const K = lm.order.length;
  let lyr = [];
  if (S.lyrLines) {
    const rows = []; lm.order.forEach((ui, k) => { if (lm.U[ui].lyric) rows.push({ text: lm.U[ui].lyric, pf: k }); });
    lyr = alignLyrics(S.lyrLines, rows);
    if (lyr.length < 3) lyr = [];
  }
  /* suas marcas mandam; a letra sincronizada preenche o resto */
  const occ = id => { const o = []; lm.order.forEach((ui, k) => { if (lm.U[ui].id === id) o.push(k); }); return o; };
  const marks = [];
  for (const mk of S.marks.filter(m => m.li != null).sort((a, b) => a.t - b.t)) {
    const o = occ(mk.li); if (!o.length) continue;
    const base = [{ t: 0, k: 0 }, ...marks, ...lyr.map(p => ({ t: p.t, k: p.pf })), { t: dur, k: K }].sort((a, b) => a.t - b.t);
    const kb = lerp(base, mk.t, 't', 'k');
    marks.push({ t: mk.t, k: o.reduce((a, b) => Math.abs(b - kb) < Math.abs(a - kb) ? b : a), u: 1 });
  }
  const all = [...marks, ...lyr.map(p => ({ t: p.t, k: p.pf }))].sort((a, b) => a.t - b.t || (b.u || 0) - (a.u || 0));
  const pts = [{ t: 0, k: 0 }];
  for (const p of all) {
    const l = pts.at(-1);
    if (p.t > l.t && p.k >= l.k && p.t < dur) pts.push(p);
    else if (p.u && !l.u) { pts.pop(); const l2 = pts.at(-1); if (p.t > l2.t && p.k >= l2.k) pts.push(p); }
  }
  if (dur > pts.at(-1).t && K > pts.at(-1).k) pts.push({ t: dur, k: K });
  lnCache = { key, lm, K, pts, lyr: lyr.length, kAt: t => Math.max(0, Math.min(K - 0.001, lerp(pts, t, 't', 'k'))) };
  return lnCache;
}
export function uRect(u) {
  const p = S.pages[u.pi].el;
  return { x: p.offsetLeft + p.offsetWidth * 0.03, w: p.offsetWidth * 0.94, y: pxOf(u.pf0), h: Math.max(14, pxOf(u.pf1) - pxOf(u.pf0)) };
}
export function lineOrderText(lm) {
  const out = []; let a = null, b = null;
  for (const i of lm.order) { if (a !== null && i === b + 1) { b = i; continue; } if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1)); a = b = i; }
  if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1));
  return out.join(', ');
}
export function drawLineEditor(lm) {
  const played = new Set(lm.order);
  lm.U.forEach((u, i) => {
    const r = uRect(u), b = document.createElement('button');
    b.className = 'mnum lnum' + (u.ignore ? ' off ign' : played.has(i) ? '' : ' off') + (popId === u.id ? ' sel' : '');
    b.dataset.id = u.id;
    b.style.cssText = `left:${r.x}px;top:${r.y - 2}px;width:${r.w}px;height:${r.h}px`;
    const tags = [];
    if (u.ignore) tags.push('ignorada');
    if (u.repStart) tags.push('𝄆 início');
    if (u.repEnd) tags.push('𝄇 fim ' + u.times + 'x');
    if (u.jump) tags.push('→ linha ' + u.jump);
    if (u.fine) tags.push('Fim');
    b.innerHTML = `${tags.length ? '<em>' + esc(tags.join(' · ')) + '</em>' : ''}<span>linha ${i + 1}</span>`;
    b.title = 'Linha ' + (i + 1) + ': ' + u.text + '. Clique para ajustar.';
    S.box.append(b);
  });
}
export function openLinePop(id) {
  const lm = lineModel(); if (!lm) return;
  const i = lm.U.findIndex(u => u.id === id); if (i < 0) return;
  const u = lm.U[i], r = uRect(u), e = S.ledits[id] || {};
  setPopId(id);
  const pop = document.createElement('div');
  pop.className = 'pop';
  const ck = (k, label) => `<label><input type="checkbox" data-k="${k}"${u[k] ? ' checked' : ''}> ${label}</label>`;
  pop.innerHTML = `<b>Linha ${i + 1}</b><small>${esc(u.text.slice(0, 80))}</small>
    ${ck('ignore', 'Ignorar esta linha')}
    ${ck('repStart', 'Começa a repetição aqui 𝄆')}
    ${ck('repEnd', 'Termina a repetição aqui 𝄇')}
    ${u.repEnd ? `<label class="in">Tocar o trecho <input type="number" data-k="times" min="2" max="12" value="${u.times}"> vezes</label>` : ''}
    <label class="in">Depois desta linha, pular para a linha <input type="number" data-k="jump" min="1" max="${lm.U.length}" value="${u.jump || ''}" placeholder="—"></label>
    ${ck('fine', 'Fim da música aqui (depois do pulo)')}
    <div class="acts"><button type="button" data-a="reset">Voltar ao normal</button><button type="button" data-a="close">Fechar</button></div>`;
  const w = 300, x = Math.min(Math.max(8, r.x + 30), S.box.clientWidth - w - 8);
  pop.style.cssText = `left:${x}px;top:${r.y + r.h + 4}px;width:${w}px`;
  S.box.append(pop);
  drawMarks();
  const save = () => { for (const k of Object.keys(S.ledits)) if (!Object.keys(S.ledits[k]).length) delete S.ledits[k]; store.set('ce_lscore:' + S.name, Object.keys(S.ledits).length ? JSON.stringify(S.ledits) : null); S.ver++; setTimeout(infoUi); };
  /* cada quadro trata uma mudança só (ao ser refeito, o campo perde o foco e dispararia de novo) */
  const set = (k, v) => { if (pop._done) return; pop._done = true; const o = (S.ledits[id] ||= {}); if (v === false || v === 0 || v === '') delete o[k]; else o[k] = v; save(); openPop(id); };
  pop.addEventListener('change', ev => {
    const k = ev.target.dataset.k; if (!k) return;
    if (k === 'times') set(k, Math.max(2, Math.min(12, +ev.target.value || 2)));
    else if (k === 'jump') { const n = parseInt(ev.target.value) || 0; set(k, n >= 1 && n <= lm.U.length && n !== i + 1 ? n : 0); }
    else set(k, ev.target.checked);
  });
  pop.addEventListener('click', ev => {
    const a = ev.target.closest('button[data-a]')?.dataset.a; if (!a) return;
    if (a === 'close') { closePop(); drawMarks(); return; }
    if (a === 'reset') { delete S.ledits[id]; save(); openPop(id); }
  });
}

