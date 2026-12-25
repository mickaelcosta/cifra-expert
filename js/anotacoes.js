// Anotações por cima da cifra: caneta, marca-texto, texto e borracha (botão #anotBtn, barra #anotBar). Cada página tem um
// <svg class="anots"> nas medidas do PDF, então as anotações acompanham o zoom e o giro. As contas estão em js/tracos.js.
// Ficam em ce_anot:<nome> (por cifra, e na conta pela nuvem) e nunca mudam o arquivo PDF.
import { $, store, observarStore } from './util.js';
import { S, flash, memUi, setMarking, setEditing, recolherMenu } from './app.js';
import { fecharTexto } from './cifra-texto.js';
import { fecharPop } from './dicionario.js';
import { LARGURA, novoId, lerAnotacoes, escreverAnotacoes, trocar, simplificar, codificar, decodificar, caminho, toca, daTela, paraTela, matriz, quebrar } from './tracos.js';

const K = 'ce_anot:', NS = 'http://www.w3.org/2000/svg', FONTE = 'system-ui,sans-serif';
/* o papel é branco nos dois temas: as cores não mudam com o tema. A posição na lista é o que fica guardado: não trocar a ordem */
const FORTES = [['Vermelho', '#d92d20'], ['Azul', '#1a5fd1'], ['Verde', '#15803d'], ['Preto', '#1b1a17']];
const CLARAS = [['Amarelo', '#ffd60a'], ['Verde', '#4ade80'], ['Azul', '#60c5ff'], ['Rosa', '#ff8ac4']];
const paleta = k => k === 'm' ? CLARAS : FORTES;
const TAM = [10, 14, 18, 24, 32];

let on = false, modo = 'c', tam = 14, campo = null; /* modo: c caneta, m marca-texto, t texto, b borracha */
const cor = { c: 0, m: 0, t: 1 };
let gesto = null, dedos = new Map(), rolando = false, vCaneta = -Infinity, avisou = false; /* vCaneta: quando a caneta foi vista pela última vez */
export const anotando = () => on;

/* ---------- Guardar ---------- */
function guardarNoAparelho(s) {
  const t = escreverAnotacoes(s.anot);
  s.anotTxt = t; store.set(K + s.name, t);
  /* store.set não reclama quando falta espaço, e aqui a pessoa perderia o que desenhou sem saber */
  if (store.get(K + s.name) !== t && !s.anotErro) { s.anotErro = true; flash('Este navegador está sem espaço: as anotações novas somem ao fechar a cifra.'); }
}
function por(s, lista) { s.anot = trocar(s.anot, lista); guardarNoAparelho(s); if (s === S) { pintar(s); barra(); memUi(); } }
function mudar(s, lista, antes = s.anot.v) { s.desfaz.push(antes); s.refaz = []; por(s, lista); }
function voltar(de, para) {
  const s = S; if (!s) return;
  if (campo) { fecharCampo(); if (de === 'refaz') return; }
  if (!s[de].length) return;
  s[para].push(s.anot.v); por(s, s[de].pop());
}

/* ---------- Desenho ---------- */
const no = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
function traco(k, c, d) { return no('path', { class: 'an-' + k, d, stroke: paleta(k)[c][1], 'stroke-width': LARGURA[k] }); }
function letreiro(a) {
  const e = no('text', { 'data-an': a.i, 'font-size': a.z, 'font-family': FONTE, fill: FORTES[a.c][1], transform: `rotate(${-a.g} ${a.x} ${a.y})` });
  a.t.split('\n').forEach((l, n) => { const t = no('tspan', { x: a.x, y: a.y + a.z * (0.95 + n * 1.25) }); t.textContent = l; e.append(t); });
  return e;
}
function pintar(s) {
  s.pages.forEach((p, pi) => {
    if (!p.anG) return;
    p.anG.replaceChildren(...s.anot.v.filter(a => a.p === pi && a.i !== campo?.a.i).map(a => a.k === 't' ? letreiro(a) : traco(a.k, a.c, caminho(decodificar(a.d)))));
    if (gesto?.el && gesto.pi === pi) p.anG.append(gesto.el);
  });
}
/* chamada a cada renderPages (cifra aberta, zoom, giro) */
export function desenharAnotacoes(s, rot) {
  if (!s.anot) { s.anotTxt = store.get(K + s.name); s.anot = lerAnotacoes(s.anotTxt); s.desfaz = []; s.refaz = []; }
  if (s.anRot !== rot) {
    s.anRot = rot;
    s.pages.forEach((p, pi) => {
      if (!p.anS) { p.anS = no('svg', { class: 'anots' }); p.anG = no('g', {}); p.anS.append(p.anG); p.el.append(p.anS); ouvir(p.anS, s, pi); }
      p.anS.setAttribute('viewBox', rot % 180 ? `0 0 ${p.h} ${p.w}` : `0 0 ${p.w} ${p.h}`);
      p.anG.setAttribute('transform', matriz(rot, p.w, p.h));
    });
    pintar(s);
  }
  if (campo) ajustarCampo();
}

/* ---------- Gestos ----------
   Mouse, caneta e um dedo desenham; dois dedos rolam a cifra. A mão apoiada na tela não risca: com a caneta escrevendo (ou
   vista há menos de MAO ms) o toque é ignorado, e o que a mão riscou ou apagou antes de a caneta encostar é desfeito.
   A rolagem é feita aqui porque a do navegador fica desligada, senão ele rolaria no lugar de desenhar. */
const MAO = 700;
/* O Safari do iPad não obedece ao touch-action num <svg>: só com ele, a caneta e o dedo rolavam a cifra. Por isso o CSS o
   põe também no .pg, e aqui o toque é cancelado. O ouvinte só existe anotando: fora do modo ele atrasaria a rolagem. */
const segurarToque = e => { if (e.cancelable && e.target.closest?.('.anots,.anRol')) e.preventDefault(); };
function segurar(el, sim) { for (const ev of ['touchstart', 'touchmove']) el[sim ? 'addEventListener' : 'removeEventListener'](ev, segurarToque, { passive: false }); }
const escala = p => p.anS.getBoundingClientRect().width / p.anS.viewBox.baseVal.width; /* px da tela por ponto do PDF */
const pagina = (s, pi, x, y, limitar = true) => {
  const p = s.pages[pi], r = p.anS.getBoundingClientRect(), f = v => limitar ? Math.max(0, Math.min(1, v)) : v;
  return daTela(f((x - r.left) / r.width), f((y - r.top) / r.height), s.anRot, p.w, p.h);
};
/* o texto que está neste ponto da tela, com folga para o dedo */
function textoEm(s, pi, x, y, folga = 8) {
  const e = [...s.pages[pi].anG.querySelectorAll('text')].reverse().find(t => { const r = t.getBoundingClientRect(); return x > r.left - folga && x < r.right + folga && y > r.top - folga && y < r.bottom + folga; });
  return e && s.anot.v.find(a => a.i === e.dataset.an);
}
function apagar(g, x, y) {
  const { s, pi } = g, [px, py] = pagina(s, pi, x, y), r = 8 / escala(s.pages[pi]), t = textoEm(s, pi, x, y, 2);
  const fica = s.anot.v.filter(a => a.p !== pi || (a.k === 't' ? a !== t : !toca(a, px, py, r)));
  if (fica.length < s.anot.v.length) por(s, fica);
}
/* a mesma anotação de texto deslocada (dx, dy em px da tela) */
function deslocar(s, a, dx, dy) {
  const [x0, y0] = pagina(s, a.p, 0, 0, false), [x1, y1] = pagina(s, a.p, dx, dy, false);
  return { ...a, x: Math.round((a.x + x1 - x0) * 10) / 10, y: Math.round((a.y + y1 - y0) * 10) / 10 };
}
/* texto que passa da borda da página volta para dentro */
function caber(s, a) {
  const p = s.pages[a.p], e = letreiro(a); p.anG.append(e);
  const r = e.getBoundingClientRect(), b = p.anS.getBoundingClientRect(); e.remove();
  const dx = Math.max(b.left - r.left, Math.min(0, b.right - r.right)), dy = Math.max(b.top - r.top, Math.min(0, b.bottom - r.bottom));
  return dx || dy ? deslocar(s, a, dx, dy) : a;
}
function largar(valer) {
  const g = gesto; gesto = null;
  if (!g) return;
  g.el?.remove();
  if (g.modo === 'b') {
    if (g.antes === g.s.anot.v) return;
    if (!valer) por(g.s, g.antes); else { g.s.desfaz.push(g.antes); g.s.refaz = []; barra(); }
    return;
  }
  if (!valer) { pintar(g.s); return; }
  if (g.modo !== 't') { mudar(g.s, [...g.s.anot.v, { i: novoId(), p: g.pi, k: g.modo, c: cor[g.modo], d: codificar(simplificar(g.pts)) }]); return; }
  if (g.novo) mudar(g.s, g.s.anot.v.map(a => a.i === g.novo.i ? caber(g.s, g.novo) : a));
  else if (g.alvo) abrirCampo(g.s, g.alvo, false);
  else { const [x, y] = pagina(g.s, g.pi, g.x, g.y - tam * escala(g.s.pages[g.pi]) / 2); abrirCampo(g.s, { i: novoId(), p: g.pi, k: 't', c: cor.t, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, z: tam, t: '', g: g.s.anRot }, true); }
}
function ouvir(svg, s, pi) {
  /* o mousedown que vem depois do toque tiraria o foco do campo de texto recém-aberto (e fecharia o teclado) */
  svg.addEventListener('mousedown', e => { if (on) e.preventDefault(); });
  svg.addEventListener('pointerdown', e => {
    /* botão 5 = ponta de borracha da caneta */
    if (!on || (e.button !== 0 && e.button !== 5)) return;
    if (e.pointerType === 'touch') {
      if (gesto?.tipo === 'pen' || e.timeStamp - vCaneta < MAO) return;
      dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (dedos.size > 1) {
        /* o segundo dedo quase nunca encosta junto com o primeiro: o risquinho do começo não vale */
        if (gesto) largar(e.timeStamp - gesto.t0 > 250);
        rolando = true; svg.setPointerCapture(e.pointerId); return;
      }
    } else if (e.pointerType === 'pen') {
      vCaneta = e.timeStamp;
      if (gesto) largar(false);
      rolando = false; /* a mão encostou antes da caneta: ela não pode rolar a cifra enquanto se escreve */
    }
    if (gesto) return;
    svg.setPointerCapture(e.pointerId);
    /* escrevendo: tocar fora termina o texto, sem começar outro */
    if (campo) { fecharCampo(); return; }
    const m = e.button === 5 ? 'b' : modo, g = gesto = { id: e.pointerId, tipo: e.pointerType, modo: m, s, pi, x: e.clientX, y: e.clientY, t0: e.timeStamp, antes: s.anot.v };
    if (m === 'b') apagar(g, g.x, g.y);
    else if (m === 't') g.alvo = textoEm(s, pi, g.x, g.y);
    else { g.pts = [pagina(s, pi, g.x, g.y)]; g.d = caminho(g.pts); g.el = traco(m, cor[m], g.d); s.pages[pi].anG.append(g.el); }
  });
  svg.addEventListener('pointermove', e => {
    if (e.pointerType === 'pen') vCaneta = e.timeStamp; /* também quando ela só paira sobre a tela */
    const ant = dedos.get(e.pointerId);
    if (ant) {
      dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (rolando) { s.el.scrollLeft -= (e.clientX - ant[0]) / dedos.size; s.el.scrollTop -= (e.clientY - ant[1]) / dedos.size; return; }
    }
    const g = gesto; if (g?.id !== e.pointerId) return;
    if (g.modo === 'b') { apagar(g, e.clientX, e.clientY); return; }
    if (g.modo === 't') {
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.novo && Math.hypot(dx, dy) < 6) return;
      if (g.alvo) {
        g.novo = deslocar(s, g.alvo, dx, dy);
        s.pages[pi].anG.querySelector(`text[data-an="${CSS.escape(g.novo.i)}"]`)?.replaceWith(letreiro(g.novo));
      } else if (ant) { gesto = null; rolando = true; } /* com o Texto, arrastar um dedo no vazio rola a cifra */
      return;
    }
    const evs = e.getCoalescedEvents?.() || [];
    for (const v of evs.length ? evs : [e]) { const p = pagina(s, pi, v.clientX, v.clientY); g.pts.push(p); g.d += `L${p[0].toFixed(2)} ${p[1].toFixed(2)}`; }
    g.el.setAttribute('d', g.d);
  });
  const fim = valer => e => {
    if (e.pointerType === 'pen') vCaneta = e.timeStamp;
    dedos.delete(e.pointerId);
    if (!dedos.size) rolando = false;
    if (gesto?.id === e.pointerId) largar(valer);
  };
  svg.addEventListener('pointerup', fim(true));
  svg.addEventListener('pointercancel', fim(false));
}

/* ---------- Barras de rolagem ----------
   Um dedo e a caneta desenham, então quem usa a caneta rola arrastando estas barras. As do tablet e do celular somem
   sozinhas e não dá para arrastá-las com a caneta; onde o navegador tem barras de verdade (computador), ficam as dele. */
let barras = null;
function porBarras(el) {
  const criar = deitada => {
    const b = document.createElement('div'); b.className = 'anRol' + (deitada ? ' deitada' : ''); b.setAttribute('aria-hidden', true);
    let pega = null; /* { id, de: onde a barra foi pega, rol: a rolagem ali } */
    const cabe = () => deitada ? el.clientWidth : el.clientHeight, tudo = () => deitada ? el.scrollWidth : el.scrollHeight;
    const tam = () => Math.max(64, cabe() * cabe() / tudo()), razao = () => (tudo() - cabe()) / (cabe() - tam());
    b.addEventListener('pointerdown', e => {
      if (e.button || pega) return;
      e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('pega');
      pega = { id: e.pointerId, de: deitada ? e.clientX : e.clientY, rol: deitada ? el.scrollLeft : el.scrollTop };
    });
    b.addEventListener('pointermove', e => {
      if (pega?.id !== e.pointerId) return;
      el[deitada ? 'scrollLeft' : 'scrollTop'] = pega.rol + ((deitada ? e.clientX : e.clientY) - pega.de) * razao();
    });
    const soltar = e => { if (pega?.id === e.pointerId) { pega = null; b.classList.remove('pega'); } };
    b.addEventListener('pointerup', soltar); b.addEventListener('pointercancel', soltar);
    segurar(b, true); el.after(b);
    return () => {
      const doNavegador = deitada ? el.offsetHeight - el.clientHeight : el.offsetWidth - el.clientWidth;
      b.hidden = doNavegador > 0 || tudo() - cabe() < 2 || cabe() < 100;
      if (b.hidden) return;
      const lugar = (deitada ? el.scrollLeft : el.scrollTop) / razao();
      b.style[deitada ? 'width' : 'height'] = tam() + 'px'; b.style.transform = deitada ? `translateX(${lugar}px)` : `translateY(${lugar}px)`;
    };
  };
  const partes = [criar(false), criar(true)], arrumar = () => partes.forEach(f => f());
  el.addEventListener('scroll', arrumar, { passive: true });
  const ro = new ResizeObserver(arrumar); ro.observe(el); ro.observe(el.firstElementChild); /* tamanho da tela, zoom e giro */
  arrumar();
  return () => { ro.disconnect(); el.removeEventListener('scroll', arrumar); el.parentNode?.querySelectorAll('.anRol').forEach(b => b.remove()); };
}

/* ---------- Escrever texto ----------
   campo = { s, a: a anotação, novo, el: <textarea> }. Não fecha ao perder o foco: os botões da barra (cor, tamanho,
   setas) mudam o texto que está sendo escrito. */
const ctx = document.createElement('canvas').getContext('2d');
function abrirCampo(s, a, novo) {
  const el = document.createElement('textarea');
  el.className = 'anCampo'; el.value = a.t; el.rows = 1; el.wrap = 'off';
  el.setAttribute('aria-label', 'Texto da anotação'); el.placeholder = 'Escreva aqui';
  campo = { s, a, novo, el };
  if (!novo) { cor.t = a.c; tam = a.z; }
  s.pages[a.p].el.append(el);
  el.oninput = ajustarCampo;
  el.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); fecharCampo(); } };
  pintar(s); barra(); ajustarCampo();
  el.focus({ preventScroll: true });
}
function ajustarCampo() {
  const { s, a, el } = campo, p = s.pages[a.p], [fx, fy] = paraTela(a.x, a.y, s.anRot, p.w, p.h);
  /* menos de 16px o iPad e o iPhone dão zoom na página inteira ao focar o campo */
  el.style.fontSize = Math.max(16, a.z * escala(p)) + 'px'; el.style.color = FORTES[a.c][1];
  el.style.width = el.style.height = '0';
  el.style.width = Math.min(p.el.clientWidth, Math.max(130, el.scrollWidth + 14)) + 'px'; el.style.height = el.scrollHeight + 4 + 'px';
  el.style.left = Math.max(0, Math.min(fx * p.el.clientWidth, p.el.clientWidth - el.offsetWidth)) + 'px'; el.style.top = fy * p.el.clientHeight + 'px';
}
function mudarCampo(m) { if (!campo) return; Object.assign(campo, { a: { ...campo.a, ...m } }); ajustarCampo(); campo.el.focus({ preventScroll: true }); }
function fecharCampo() {
  if (!campo) return;
  const { s, a, el } = campo, p = s.pages[a.p];
  campo = null; el.remove();
  ctx.font = '600 ' + a.z + 'px ' + FONTE;
  const t = quebrar(el.value.replace(/\s+$/, ''), (a.g % 180 ? p.h : p.w) - 8, x => ctx.measureText(x).width), velha = s.anot.v.find(x => x.i === a.i);
  const nova = t.trim() ? s === S ? caber(s, { ...a, t }) : { ...a, t } : null;
  if (JSON.stringify(nova || undefined) === JSON.stringify(velha)) { if (s === S) { pintar(s); barra(); } return; }
  mudar(s, velha ? s.anot.v.flatMap(x => x !== velha ? [x] : nova ? [nova] : []) : [...s.anot.v, nova]);
}

/* ---------- Barra ---------- */
function barra() {
  $('anotBtn').setAttribute('aria-pressed', on); $('zAnot').setAttribute('aria-pressed', on);
  $('anotBar').hidden = !on;
  if (!on || !S) return;
  for (const b of $('anotBar').querySelectorAll('[data-m]')) b.setAttribute('aria-pressed', b.dataset.m === modo);
  $('anCores').hidden = modo === 'b';
  if (modo !== 'b') [...$('anCores').children].forEach((b, n) => {
    const [nome, valor] = paleta(modo)[n];
    b.style.setProperty('--c', valor); b.setAttribute('aria-label', nome); b.title = nome; b.setAttribute('aria-pressed', n === cor[modo]);
  });
  $('anTxt').hidden = modo !== 't';
  $('anMenor').disabled = tam === TAM[0]; $('anMaior').disabled = tam === TAM.at(-1);
  $('anBaixo').disabled = $('anCima').disabled = !campo;
  $('anVolta').disabled = !S.desfaz.length && !campo; $('anRefaz').disabled = !S.refaz.length;
  $('anLimpa').disabled = !S.anot.v.length;
}
function comecar() {
  if (!S?.anot || on) return;
  fecharTexto(); setMarking(false); setEditing(false); fecharPop();
  on = true; S.el.classList.add('anotando'); S.el.dataset.anot = modo;
  segurar(S.el, true); barras = porBarras(S.el);
  barra(); recolherMenu();
  if (!avisou && navigator.maxTouchPoints) { avisou = true; flash('A caneta ou um dedo desenha. Para rolar, arraste a barra do lado ou use dois dedos.'); }
}
export function pararAnotar() {
  if (!on) return;
  if (gesto) largar(false);
  fecharCampo();
  on = false; rolando = false; vCaneta = -Infinity; dedos.clear();
  barras?.(); barras = null;
  if (S) { S.el.classList.remove('anotando'); segurar(S.el, false); }
  barra();
}
function escolher(m) { if (m === modo) return; fecharCampo(); modo = m; S.el.dataset.anot = m; barra(); }
function seta(t) {
  const { el } = campo; el.setRangeText(t, el.selectionStart, el.selectionEnd, 'end');
  ajustarCampo(); el.focus({ preventScroll: true });
}
function tamanho(d) { tam = TAM[Math.max(0, Math.min(TAM.length - 1, TAM.indexOf(tam) + d))] || 14; mudarCampo({ z: tam }); barra(); }

export function iniciarAnotacoes() {
  $('anotBtn').onclick = $('zAnot').onclick = () => { if (on) pararAnotar(); else comecar(); };
  /* o clique na barra não tira o foco (nem fecha o teclado) do texto que está sendo escrito */
  $('anotBar').addEventListener('mousedown', e => e.preventDefault());
  $('anotBar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !S) return;
    if (b.dataset.m) escolher(b.dataset.m);
    else if (b.parentNode === $('anCores')) { cor[modo] = [...b.parentNode.children].indexOf(b); if (modo === 't') mudarCampo({ c: cor.t }); barra(); }
  });
  $('anMenor').onclick = () => tamanho(-1); $('anMaior').onclick = () => tamanho(1);
  $('anBaixo').onclick = () => seta('↓'); $('anCima').onclick = () => seta('↑');
  $('anVolta').onclick = () => voltar('desfaz', 'refaz'); $('anRefaz').onclick = () => voltar('refaz', 'desfaz');
  $('anLimpa').onclick = () => { fecharCampo(); if (S.anot.v.length) { mudar(S, []); flash('Anotações apagadas. “Desfazer” traz de volta.'); } };
  $('anFim').onclick = pararAnotar;
  document.addEventListener('keydown', e => {
    if (!on || !(e.ctrlKey || e.metaKey) || e.target.closest?.('input,textarea,select,dialog')) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    if (k === 'y' || e.shiftKey) voltar('refaz', 'desfaz'); else voltar('desfaz', 'refaz');
  });
  /* anotação que chegou da conta (outro aparelho), ou "Esquecer": sem isto, o próximo risco daqui apagaria as de lá.
     O Desfazer recomeça, porque a lista antiga não tem o que chegou. */
  observarStore((k, v) => {
    if (!S?.anot || k !== K + S.name || v === S.anotTxt) return;
    S.anotTxt = v; S.anot = lerAnotacoes(v); S.desfaz = []; S.refaz = [];
    if (gesto) gesto.antes = S.anot.v;
    pintar(S); barra(); memUi();
  });
  /* o app pode ser fechado sem aviso no celular: guarda o texto que está sendo escrito */
  addEventListener('pagehide', fecharCampo);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') fecharCampo(); });
}
