// Roteiro das cifras com letra (sem compassos): linhas, repetições (A, B, C…), pulos, barra #rotBar e tempo → linha.
import { $, store, esc } from './util.js';
import { S, pxOf, drawMarks, popId, setPopId, closePop, openPop, aVistaDaJanela, infoUi, saveMarks, flash, marking, setMarking } from './app.js';
import { lerp, isScore } from './tempo.js';
import { alignLyrics } from './letra.js';
import { MAX_VEZES, letraDe, migrar, ordemTocada, planas, criar, apagar, mudarTrecho, lugares, mover, darTempo } from './repeticoes.js';

/* ---------- Roteiro das cifras com letra (sem compassos) ---------- */
/* linhas da cifra para o Roteiro da letra (com cache em S.line até S.ver mudar):
   { U: [{ id: 'L<n>', pf0, pf1, text, lyric, chords, ignore, jump, fine }],
     reps: [{ a, b, n, nome, nivel, pai, modo, no }] (a e b: índices de U; no: a repetição em S.ledits.reps), order: índices de U na ordem tocada }.
   O id conta também as linhas de diagramas de acordes, que ficam fora de U: assim o que já estava guardado por linha
   continua na linha certa. Por isso id e número na tela (índice + 1) podem ser diferentes.
   Linha de acordes + linha de letra logo abaixo viram uma linha só; um bloco de tablatura também. */
export function lineModel() {
  if (!S || !S.rows?.length) return null;
  if (S.lineVer === S.ver) return S.line;
  S.lineVer = S.ver; S.line = null;
  const lyr = new Set(S.lyric);
  const rows = S.rows.filter(r => r.text && r.text.trim());
  let U = [];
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
      /* os dedos de um diagrama logo acima da letra: a linha é só a letra, mas continua ocupando um id só, como antes */
      U.push(r.diagrama ? { pf0: nx.pf, lyric: nx.text, text: nx.text } : { pf0: r.pf, lyric: nx.text, text: nx.text, chords: r.text }); i++;
    } else U.push({ pf0: r.pf, lyric: isLyr ? r.text : '', text: r.text, diagrama: r.diagrama });
  }
  U.forEach((u, i) => {
    const nx = U[i + 1], pg = Math.floor(u.pf0);
    u.id = 'L' + i; u.pi = pg;
    u.pf1 = nx && Math.floor(nx.pf0) === pg ? Math.min(nx.pf0, u.pf0 + (u.text.startsWith('Tablatura') ? 0.2 : 0.08)) : Math.min(pg + 1, u.pf0 + 0.04);
  });
  const ultima = U.length - 1;
  U = U.filter(u => !u.diagrama);
  if (U.length < 3) return null;
  const ed = S.ledits || {}, num = id => +String(id).slice(1);
  /* guardado numa linha de diagramas (de quando elas contavam): vale a linha da música seguinte; no fim de uma repetição, a anterior */
  const idx = id => U.findIndex(u => num(u.id) >= num(id)), idxFim = id => num(id) <= ultima ? U.findLastIndex(u => num(u.id) <= num(id)) : -1;
  /* o pulo é guardado como o número do id + 1 (o número que a linha tinha na tela antes de os diagramas saírem) */
  for (const u of U) { const e = ed[u.id] || {}; Object.assign(u, { ignore: !!e.ignore, jump: e.jump ? idx('L' + (e.jump - 1)) + 1 : 0, fine: !!e.fine }); }
  /* a árvore vira uma lista em ordem de leitura; `i` é a posição nela. Repetição de linha que não existe mais (outro PDF
     com o mesmo nome) fica de fora */
  const todas = planas(ed.reps), nomeDe = no => letraDe(todas.findIndex(x => x.no === no));
  const reps = todas.map(({ no, pai, modo, nivel }, i) => ({ i, no, a: idx(no.a), b: idxFim(no.b), n: no.n, nome: letraDe(i), nivel, modo, pai: pai && nomeDe(pai) })).filter(x => x.a >= 0 && x.b >= x.a);
  const order = ordemTocada(U, ed.reps, idx, idxFim);
  S.line = { U, reps, order };
  return S.line;
}
/* o Roteiro da letra só comanda a rolagem depois que o usuário ajustou alguma linha. Com todas ignoradas não há ordem
   para seguir (order vazio), e a cifra rola pela duração da música. */
export const lineOn = () => { const lm = S && !isScore() && Object.keys(S.ledits || {}).length > 0 && lineModel(); return lm && lm.order.length ? lm : null; };
/* ajustes guardados da cifra, já no formato atual */
export function lerRoteiro(nome) { try { return migrar(JSON.parse(store.get('ce_lscore:' + nome) || '{}')); } catch { return {}; } }
/* a linha da cifra numa posição da página */
export const linhaEm = (lm, pf) => lm.U.filter(x => !x.ignore && x.pf0 <= pf + 0.004).at(-1) || lm.U.find(x => !x.ignore);
function salvar() {
  const ed = S.ledits, antes = S.comRoteiro;
  for (const k of Object.keys(ed)) if (!Object.keys(ed[k]).length) delete ed[k];
  store.set('ce_lscore:' + S.name, Object.keys(ed).length ? JSON.stringify(ed) : null);
  S.ver++;
  S.comRoteiro = Object.keys(ed).length > 0;
  /* sem ajuste no Roteiro as marcas são por posição (pf); com ajuste, por linha (li). Ao passar de um para o outro
     elas são convertidas, senão as marcas já feitas sumiriam ao criar a primeira repetição (ou apagar a última) */
  if (antes !== S.comRoteiro && S.marks.length) {
    const lm = lineModel();
    S.marks = S.marks.map(m => {
      if (S.comRoteiro && m.pf != null) { const u = linhaEm(lm, m.pf); return u ? { t: m.t, li: u.id } : m; }
      if (!S.comRoteiro && m.li != null) { const u = lm.U.find(x => x.id === m.li); return u ? { t: m.t, pf: Math.round(u.pf0 * 1e4) / 1e4 } : m; }
      return m;
    });
    saveMarks();
  }
  setTimeout(infoUi);
}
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
    /* o Roteiro manda na ordem: uma volta que a letra não tem não pode passar num piscar */
    const vezes = new Map(); for (const ui of lm.order) vezes.set(ui, (vezes.get(ui) || 0) + 1);
    lyr = darTempo(lyr, K, dur, k => vezes.get(lm.order[k]) > 1);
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
    if (nova?.a === i) b.classList.add('sel');
    const tags = [], rs = [];
    for (const x of lm.reps) {
      if (x.a === i) rs.push(`<em style="background:${corDe(x.i)}">𝄆 ${x.nome}</em>`);
      if (x.b === i) rs.push(`<em style="background:${corDe(x.i)}">${x.nome} 𝄇 ${x.n}x</em>`);
    }
    if (u.ignore) tags.push('ignorada');
    if (u.jump) tags.push('→ linha ' + u.jump);
    if (u.fine) tags.push('Fim');
    b.innerHTML = `${rs.join('')}${tags.length ? '<em>' + esc(tags.join(' · ')) + '</em>' : ''}<span>linha ${i + 1}</span>`;
    b.title = 'Linha ' + (i + 1) + ': ' + u.text + (marking ? '. Clique quando ela estiver tocando.' : nova ? '' : '. Clique para ajustar.');
    S.box.append(b);
  });
  /* faixa colorida na margem, do começo ao fim de cada repetição; as que se encontram ficam lado a lado */
  lm.reps.forEach((x, k) => {
    const r0 = uRect(lm.U[x.a]), r1 = uRect(lm.U[x.b]), col = lm.reps.slice(0, k).filter(y => y.a <= x.b && y.b >= x.a).length;
    const f = document.createElement('i');
    f.className = 'repfx';
    f.style.cssText = `left:${Math.max(2, r0.x - 8 - col * 7)}px;top:${r0.y}px;height:${r1.y + r1.h - r0.y}px;background:${corDe(x.i)}`;
    S.box.append(f);
  });
}

/* ---------- Barra do Roteiro da letra (#rotBar): Marcar e a lista de repetições ---------- */
const CORES = ['#1a6fd1', '#b3471d', '#7b3fc4', '#0f7d5c', '#b0237a', '#8a6100'];
const corDe = i => CORES[i % CORES.length];
/* repetição sendo criada: null, { a: null } (falta a 1ª linha) ou { a: índice } (falta a última) */
let nova = null;
export const escolhendo = () => !!nova;
export function novaRepeticao(a = null) { if (marking) setMarking(false); closePop(); nova = { a }; drawMarks(); infoUi(); }
export function cancelarRepeticao() { if (!nova) return; nova = null; drawMarks(); infoUi(); }
/* clique numa linha enquanto a repetição é criada: o primeiro é o início, o segundo é o fim (em qualquer ordem) */
export function escolherLinha(id) {
  const lm = lineModel(), i = lm ? lm.U.findIndex(u => u.id === id) : -1;
  if (i < 0) return;
  if (nova.a == null) { nova.a = i; drawMarks(); return; }
  const a = lm.U[Math.min(nova.a, i)].id, b = lm.U[Math.max(nova.a, i)].id;
  nova = null;
  const reps = S.ledits.reps || [], r = criar(reps, a, b);
  if (r === 'igual') flash('Esse trecho já é uma repetição. Mude a quantidade de vezes na barra do Roteiro.');
  else {
    S.ledits.reps = reps; salvar();
    if (r === 'depois') { const x = lineModel().reps.findLast(x => x.modo === 'depois' && !x.nivel); flash(`Esse trecho já repetia. A nova repetição, ${x.nome}, toca depois da ${x.pai}.`); }
  }
  drawMarks(); infoUi();
}
/* desenha a barra; lm = null esconde. Os itens são atualizados no lugar, sem refazer: ao sair de um campo clicando
   num botão, refazer a lista entre o apertar e o soltar faria o clique se perder. Cada item é de uma repetição (`_no`) e
   muda de posição com ela: se o clique caísse no item de outra, mudaria a repetição errada */
export function drawRoteiroBar(lm) {
  $('rotBar').hidden = !lm;
  if (!lm) return;
  const box = $('rotReps');
  const velhos = new Map([...box.children].map(c => [c._no, c]));
  lm.reps.forEach((x, k) => {
    let c = velhos.get(x.no);
    velhos.delete(x.no);
    if (!c) {
      c = document.createElement('span');
      c._no = x.no; c.className = 'rep'; c.setAttribute('role', 'group');
      c.innerHTML = `<b></b><label>linha <input type="number" data-k="a" min="1"></label><label>até <input type="number" data-k="b" min="1"></label>
        <button type="button" data-k="menos">−</button><output></output><button type="button" data-k="mais">+</button><select data-k="lugar"></select><button type="button" data-k="apagar">×</button>`;
    }
    if (box.children[k] !== c) box.insertBefore(c, box.children[k] || null);
  });
  velhos.forEach(c => c.remove());
  lm.reps.forEach((x, k) => {
    const c = box.children[k], q = s => c.querySelector(s), nome = 'repetição ' + x.nome;
    c.style.setProperty('--c', corDe(x.i)); c.style.setProperty('--nivel', x.nivel);
    c.setAttribute('aria-label', 'Repetição ' + x.nome);
    q('b').textContent = x.nome;
    for (const [s, v, r] of [['a', x.a, 'Primeira'], ['b', x.b, 'Última']]) {
      const n = q(`input[data-k=${s}]`);
      /* a barra é refeita a qualquer hora (outro quadro, a tela muda de tamanho): o número sendo digitado fica */
      if (!n.dataset.digitando) n.value = v + 1;
      n.max = lm.U.length; n.setAttribute('aria-label', r + ' linha da ' + nome);
    }
    q('output').textContent = x.n + 'x';
    q('output').title = 'Quantas vezes o trecho toca';
    q('[data-k=menos]').disabled = x.n <= minVezes(x); q('[data-k=mais]').disabled = x.n >= MAX_VEZES;
    const sel = q('select'), ops = lugares(S.ledits.reps, x.no), nomeDe = no => lm.reps.find(y => y.no === no)?.nome || '?';
    const html = ops.map((o, i) => `<option value="${i}"${o.atual ? ' selected' : ''}>${o.alvo ? o.modo + ' da ' + nomeDe(o.alvo) : 'na ordem das linhas'}</option>`).join('');
    /* só refaz as opções quando mudam: refazer fecharia a lista aberta */
    if (sel._html !== html) { sel._html = html; sel.innerHTML = html; }
    sel._ops = ops; sel.disabled = ops.length < 2;
    sel.title = 'Quando a ' + nome + ' acontece'; sel.setAttribute('aria-label', sel.title);
    for (const [s, t] of [['menos', 'Tocar uma vez a menos a '], ['mais', 'Tocar uma vez a mais a '], ['apagar', 'Apagar a ']]) { q(`[data-k=${s}]`).title = t + nome; q(`[data-k=${s}]`).setAttribute('aria-label', t + nome); }
  });
  $('rotAdd').hidden = !!nova; $('rotNova').hidden = !nova;
  $('rotMsg').textContent = nova?.a == null ? 'Clique na primeira linha do trecho.' : 'Começa na linha ' + (nova.a + 1) + '. Agora clique na última.';
}
/* a que vem depois de outra já é uma volta a mais, então 1 vez faz diferença; a comum precisa de 2 para repetir */
const minVezes = x => x.modo === 'depois' ? 1 : 2;
export function iniciarRoteiroLetra() {
  $('rotMark').onclick = () => setMarking(!marking);
  $('rotAdd').onclick = () => novaRepeticao();
  $('rotCancel').onclick = cancelarRepeticao;
  const doItem = ev => { const el = ev.target.closest('[data-k]'), no = el?.closest('.rep')?._no, x = no && lineModel()?.reps.find(y => y.no === no); return x ? { k: el.dataset.k, el, no, x } : {}; };
  $('rotReps').addEventListener('click', ev => {
    const { k, no, x } = doItem(ev);
    if (k === 'menos') no.n = Math.max(minVezes(x), no.n - 1);
    else if (k === 'mais') no.n = Math.min(MAX_VEZES, no.n + 1);
    else if (k === 'apagar') { apagar(S.ledits.reps, no); closePop(); }
    else return;
    salvar(); drawMarks();
  });
  $('rotReps').addEventListener('input', ev => { ev.target.dataset.digitando = '1'; });
  /* fora do campo, o próximo desenho volta a mostrar o que está guardado */
  $('rotReps').addEventListener('focusout', ev => { delete ev.target.dataset.digitando; });
  $('rotReps').addEventListener('change', ev => {
    delete ev.target.dataset.digitando;
    const { k, el, no, x } = doItem(ev), lm = lineModel();
    if (k === 'lugar') { const o = el._ops[+el.value]; if (o && !o.atual) { mover(S.ledits.reps, no, o.modo, o.alvo); closePop(); salvar(); } drawMarks(); return; }
    if (!x || !lm || (k !== 'a' && k !== 'b')) return;
    const n = parseInt(el.value) - 1;
    if (n >= 0 && n < lm.U.length) {
      /* o início não passa do fim: o outro lado acompanha */
      const a = k === 'a' ? n : Math.min(x.a, n), b = k === 'b' ? n : Math.max(x.b, n);
      if (mudarTrecho(S.ledits.reps, no, lm.U[a].id, lm.U[b].id)) salvar();
      else flash('Esse trecho já é uma repetição.');
    }
    drawMarks();
  });
}
export function openLinePop(id) {
  const lm = lineModel(); if (!lm) return;
  const i = lm.U.findIndex(u => u.id === id); if (i < 0) return;
  const u = lm.U[i], r = uRect(u);
  setPopId(id);
  const pop = document.createElement('div');
  pop.className = 'pop';
  const ck = (k, label) => `<label><input type="checkbox" data-k="${k}"${u[k] ? ' checked' : ''}> ${label}</label>`;
  pop.innerHTML = `<b>Linha ${i + 1}</b><small>${esc(u.text.slice(0, 80))}</small>
    ${ck('ignore', 'Ignorar esta linha')}
    ${lm.reps.filter(x => x.a <= i && x.b >= i).map(x => `<small>Repetição ${x.nome}: linhas ${x.a + 1} a ${x.b + 1}, ${x.n} ${x.n > 1 ? 'vezes' : 'vez'}${x.pai ? ', ' + x.modo + ' da ' + x.pai : ''}</small>`).join('')}
    <label class="in">Depois desta linha, pular para a linha <input type="number" data-k="jump" min="1" max="${lm.U.length}" value="${u.jump || ''}" placeholder="—"></label>
    ${ck('fine', 'Fim da música aqui (depois do pulo)')}
    <div class="acts"><button type="button" data-a="rep">Começar uma repetição aqui</button><button type="button" data-a="reset">Voltar ao normal</button><button type="button" data-a="close">Pronto</button></div>`;
  const w = 300, x = Math.min(Math.max(8, r.x + 30), S.box.clientWidth - w - 8);
  pop.style.cssText = `left:${x}px;top:${r.y + r.h + 4}px;width:${w}px`;
  S.box.append(pop);
  drawMarks(); aVistaDaJanela(pop, id);
  /* cada quadro trata uma mudança só (ao ser refeito, o campo perde o foco e dispararia de novo) */
  const set = (k, v) => { if (pop._done) return; pop._done = true; const o = (S.ledits[id] ||= {}); if (v === false || v === 0 || v === '') delete o[k]; else o[k] = v; salvar(); openPop(id); };
  pop.addEventListener('change', ev => {
    const k = ev.target.dataset.k; if (!k) return;
    if (k === 'jump') { const n = parseInt(ev.target.value) || 0; set(k, n >= 1 && n <= lm.U.length && n !== i + 1 ? +lm.U[n - 1].id.slice(1) + 1 : 0); }
    else set(k, ev.target.checked);
  });
  pop.addEventListener('click', ev => {
    const a = ev.target.closest('button[data-a]')?.dataset.a; if (!a) return;
    if (a === 'close') { closePop(); drawMarks(); return; }
    if (a === 'reset') { delete S.ledits[id]; salvar(); openPop(id); }
    if (a === 'rep') novaRepeticao(i);
  });
}

