// Mover uma cifra de pasta na árvore: arrastar a linha (mouse, ou segurar o dedo e arrastar) e o diálogo "Mover para…".
// O que foi movido fica em `ce_pasta:` (pastas.js); quem grava e redesenha a lista é o app.js.
// Usa eventos de ponteiro, e não o arrastar do HTML: ele não funciona com o dedo no iPhone nem em <button> no Firefox,
// e se confundiria com o soltar de arquivos na tela.
import { $, esc, byName } from './util.js';
import { semExt } from './nomes.js';
import { pastaAtual, pastaOriginal, pastasDaArvore } from './pastas.js';

const SEGURAR = 400, ABRIR = 600;
let st = null, engolir = false;
/* a lista não pode ser redesenhada no meio do arrasto: a linha segurada sumiria */
export const arrastando = () => !!st?.on;
export const nomePasta = p => p ? p.split('/').pop() : 'Fora das pastas';

/* pasta debaixo do ponteiro: a linha dela, ou qualquer cifra que está nela. null = nenhuma */
function pastaEm(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el?.closest('#tree')) return null;
  const d = el.closest('details');
  if (d) return { p: d.dataset.p.slice(1), el: d.querySelector('summary') };
  return el.closest('.fi') ? { p: '', el: $('tree') } : null;
}
function mirar() {
  const a = pastaEm(st.x, st.y), nova = a && a.p !== st.de ? a : null;
  if (st.alvo?.el !== nova?.el) { st.alvo?.el.classList.remove('alvo'); nova?.el.classList.add('alvo'); }
  st.alvo = nova;
  st.fantasma.lastElementChild.textContent = nova ? 'Mover para ' + nomePasta(nova.p) : '';
  st.fantasma.style.transform = `translate(${Math.min(st.x + 12, innerWidth - st.fantasma.offsetWidth - 8)}px,${st.y + 14}px)`;
  /* parar em cima de uma pasta fechada abre ela, para chegar nas subpastas */
  const f = a?.el.parentElement?.open === false ? a.el.parentElement : null;
  if (f !== st.fechada) { clearTimeout(st.tAbrir); st.fechada = f; if (f) st.tAbrir = setTimeout(() => { f.open = true; st.abertas.push(f); st.fechada = null; mirar(); }, ABRIR); }
}
/* perto da borda de cima ou de baixo a lista rola sozinha */
function rolar() {
  if (!st?.on) return;
  if (st.moveu) {
    const T = $('tree'), r = T.getBoundingClientRect(), antes = T.scrollTop;
    if (st.y < r.top + 36) T.scrollTop -= 7; else if (st.y > r.bottom - 36) T.scrollTop += 7;
    if (T.scrollTop !== antes) mirar();
  }
  st.raf = requestAnimationFrame(rolar);
}
function pegar() {
  st.on = true;
  st.b.classList.add('pega');
  document.documentElement.classList.add('movendo');
  if (st.toque) navigator.vibrate?.(15);
  st.raf = requestAnimationFrame(rolar);
}
function levar(x, y) {
  st.x = x; st.y = y;
  if (!st.moveu) {
    st.moveu = true;
    st.fantasma = Object.assign(document.createElement('div'), { className: 'mvFantasma', innerHTML: `<b>${esc(semExt(st.it.file.name))}</b><span></span>` });
    document.body.append(st.fantasma);
  }
  mirar();
}
/* soltou: foi solta numa pasta (e não cancelada) */
function largar(soltou) {
  const s = st; st = null;
  if (!s) return null;
  clearTimeout(s.tSegura); clearTimeout(s.tAbrir); cancelAnimationFrame(s.raf);
  if (!s.on) return null;
  engolir = true;
  s.alvo?.el.classList.remove('alvo'); s.b.classList.remove('pega'); s.fantasma?.remove();
  document.documentElement.classList.remove('movendo');
  /* as pastas que o arrasto abriu no caminho fecham de novo, menos a de destino e as de fora dela */
  for (const d of s.abertas) if (!soltou || !s.alvo || !(s.alvo.p + '/').startsWith(d.dataset.p.slice(1) + '/')) d.open = false;
  return s;
}

/* item(botão) → cifra da linha; mover(cifra, pasta); menu(botão) abre o menu da linha */
export function iniciarMover({ item, itens, mover, menu }) {
  const T = $('tree');
  T.addEventListener('pointerdown', e => {
    const b = e.target.closest('button.f');
    largar(); engolir = false;
    if (!b || e.button || !e.isPrimary) return;
    const it = item(b);
    if (!it) return;
    st = { b, it, de: pastaAtual(it), id: e.pointerId, x0: e.clientX, y0: e.clientY, toque: e.pointerType !== 'mouse', abertas: [] };
    /* com o dedo, arrastar já é rolar a lista: por isso é preciso segurar antes */
    if (st.toque) st.tSegura = setTimeout(pegar, SEGURAR);
  });
  document.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    const d = Math.hypot(e.clientX - st.x0, e.clientY - st.y0);
    if (!st.on) {
      if (d < (st.toque ? 10 : 6)) return;
      if (st.toque) { largar(); return; }
      pegar();
    }
    /* o dedo treme parado: sem essa folga, segurar para abrir o menu viraria um arrasto */
    if (st.moveu || d >= 6) levar(e.clientX, e.clientY);
  });
  document.addEventListener('pointerup', e => {
    if (!st || e.pointerId !== st.id) return;
    const s = largar(true);
    if (!s) return;
    if (!s.moveu) menu(s.b); else if (s.alvo) mover(s.it, s.alvo.p);
  });
  document.addEventListener('pointercancel', e => { if (e.pointerId === st?.id) largar(); });
  addEventListener('blur', () => largar());
  /* precisa estar aqui desde o começo do toque e não ser passivo, senão o navegador rola a lista em vez de arrastar */
  T.addEventListener('touchmove', e => { if (st?.on) e.preventDefault(); }, { passive: false });
  /* soltar também gera um clique, que abriria a cifra. O próximo toque ou clique de verdade começa com pointerdown */
  T.addEventListener('click', e => { if (engolir) { engolir = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  addEventListener('keydown', e => { engolir = false; if (e.key === 'Escape' && st?.on) { e.preventDefault(); e.stopImmediatePropagation(); largar(); } }, true);

  let qual = null, lista = [];
  $('mvLista').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    const it = qual, p = lista[+b.dataset.n];
    $('mvDlg').close();
    if (itens().includes(it)) mover(it, p);
  };
  return function pedirPasta(it) {
    if (!it) return;
    qual = it;
    const de = pastaAtual(it), orig = pastaOriginal(it);
    /* a pasta original entra mesmo vazia (pasta sem cifra some da árvore), para sempre dar para voltar */
    lista = pastasDaArvore(itens(), [orig], byName);
    $('mvNome').textContent = semExt(it.file.name);
    $('mvLista').innerHTML = lista.map((p, n) => {
      const nota = p === de ? 'está aqui' : p === orig ? 'pasta original' : '';
      return `<li><button type="button" data-n="${n}" style="padding-left:${12 + (p ? p.split('/').length - 1 : 0) * 20}px"${p === de ? ' disabled' : ''}>${esc(nomePasta(p))}${nota ? ` <small>(${nota})</small>` : ''}</button></li>`;
    }).join('');
    $('mvSo').hidden = lista.length > 1;
    $('mvDlg').showModal();
  };
}
