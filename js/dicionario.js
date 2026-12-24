// Dicionário de acordes: o diálogo #acor (botão #acBtn no cabeçalho) e a janelinha #acPop, que mostra o diagrama de um
// acorde da cifra ao passar o mouse ou tocar nele. As notas e as posições vêm de js/diagramas.js (funções puras).
import { $, store, esc } from './util.js';
import { ehAcorde, arrumarAcorde, lerAcorde } from './acordes.js';
import { INSTRUMENTOS, notasDoAcorde, posicoes } from './diagramas.js';
import { S, marking, editing } from './app.js';
import { anotando } from './anotacoes.js';
import { acordesDaPagina } from './acordes-na-pagina.js';
import { textoAberto } from './cifra-texto.js';
import { lerChordPro, acordesDoModelo } from './chordpro.js';

/* ---------- Instrumento ----------
   Um só para o diálogo e a janelinha. Na primeira vez vale o instrumento do afinador: é o que a pessoa toca. */
const CHAVE = 'ce_acordes';
const lerJson = k => { try { return JSON.parse(store.get(k) || '{}') || {}; } catch { return {}; } };
let inst = [lerJson(CHAVE).inst, lerJson('ce_afin').inst].find(k => Object.hasOwn(INSTRUMENTOS, k)) || 'violao';
/* a posição que a pessoa escolheu para cada acorde, enquanto o app estiver aberto */
const escolhida = new Map();
const chaveDe = nome => inst + ' ' + nome;
function mudarInst(k) {
  if (!Object.hasOwn(INSTRUMENTOS, k)) return;
  inst = k; store.set(CHAVE, JSON.stringify({ inst }));
  if ($('acor').open) pintarDialogo();
  if (!$('acPop').hidden) pintarPop();
}

/* ---------- O desenho ----------
   Braço de pé, corda mais grave à esquerda, como nos songbooks. A nota que dá nome ao acorde fica na cor de destaque; o
   número na bolinha é o dedo; embaixo, a nota de cada corda. */
const nomesDe = ac => { const m = new Map(ac.notas.map(n => [n.alt, n.nota])); if (ac.baixo && !m.has(ac.baixo.alt)) m.set(ac.baixo.alt, ac.baixo.nota); return m; };
function descrever(nome, p, i, total) {
  const n = p.casas.length;
  return `${nome} ${INSTRUMENTOS[inst].artigo}, posição ${i + 1} de ${total}: ` + p.casas.map((c, k) => `${n - k}ª corda ` + (c < 0 ? 'não toca' : c === 0 ? 'solta' : `casa ${c}, dedo ${p.dedos[k]}`)).join('; ');
}
export function desenho(ac, p, i = 0, total = 1) {
  const n = p.casas.length, dx = 18, dy = 22, x0 = 34, y0 = 20, W = x0 + 24 + dx * (n - 1), alto = dy * p.quantas, H = y0 + alto + 20;
  const x = k => x0 + dx * k, y = c => y0 + dy * (c - p.ini + 0.5), raiz = ac.notas[0].alt, nomes = nomesDe(ac);
  let h = '';
  for (let k = 0; k <= p.quantas; k++) h += `<line class="dgT" x1="${x0}" x2="${x(n - 1)}" y1="${y0 + dy * k}" y2="${y0 + dy * k}"/>`;
  for (let k = 0; k < n; k++) h += `<line class="dgC" x1="${x(k)}" x2="${x(k)}" y1="${y0}" y2="${y0 + alto}"/>`;
  h += p.ini === 1 ? `<line class="dgP" x1="${x0 - 1}" x2="${x(n - 1) + 1}" y1="${y0}" y2="${y0}"/>` : `<text class="dgN" x="${x0 - 11}" y="${y(p.ini) + 4}" text-anchor="end">${p.ini}ª</text>`;
  if (p.pestana) h += `<rect class="dgB" x="${x(p.pestana.de) - 7.5}" y="${y(p.pestana.casa) - 7.5}" width="${dx * (p.pestana.ate - p.pestana.de) + 15}" height="15" rx="7.5"/>`;
  p.casas.forEach((c, k) => {
    const r = p.notas[k] === raiz ? ' dgR' : '';
    if (c < 0) h += `<path class="dgX" d="M${x(k) - 3.5} 6.5l7 7m0-7l-7 7"/>`;
    else {
      if (c === 0) h += `<circle class="dgO${r}" cx="${x(k)}" cy="10" r="4"/>`;
      else h += `<circle class="dgD${r}" cx="${x(k)}" cy="${y(c)}" r="7.5"/>` + (p.pestana?.casa === c && k > p.pestana.de ? '' : `<text class="dgF" x="${x(k)}" y="${y(c) + 3.6}" text-anchor="middle">${p.dedos[k]}</text>`); /* na pestana o 1 aparece uma vez só */
      h += `<text class="dgS${r}" x="${x(k)}" y="${H - 5}" text-anchor="middle">${esc(nomes.get(p.notas[k]) || '')}</text>`;
    }
  });
  return `<svg class="dg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(descrever(ac.nome, p, i, total))}">${h}</svg>`;
}
/* as notas do acorde; as que a posição deixa de fora ficam riscadas, para ninguém achar que é erro */
function notasHtml(ac, p) {
  return ac.notas.map(n => `<span${p && !p.notas.includes(n.alt) ? ' class="fora" title="Esta posição não toca esta nota"' : ''}><b>${esc(n.nota)}</b><small>${n.g === '1' ? 'tônica' : esc(n.g)}</small></span>`).join('');
}
/* no cavaquinho e no bandolim o baixo de C/E não aparece no diagrama */
const doBaixo = ac => ac.baixo && !INSTRUMENTOS[inst].baixo ? `O baixo em ${ac.baixo.nota} fica com o violão.` : '';

/* ---------- Os acordes da cifra aberta ---------- */
/* null = ainda lendo o PDF. Com a cifra em texto aberta valem os dela, já no tom escolhido */
function acordesDaCifra() {
  const unicos = v => [...new Set(v.map(arrumarAcorde).filter(Boolean))];
  if (!S) return [];
  if (textoAberto()) return unicos([...document.querySelectorAll('.cxFolha [data-ac]')].map(e => e.dataset.ac));
  const v = acordesDaPagina(S);
  if (v && !v.length) { const t = store.get('ce_texto:' + S.name); if (t) return unicos(acordesDoModelo(lerChordPro(t))); }
  return v && unicos(v);
}
/* a página terminou de ser lida: se o diálogo está aberto esperando por isso, mostra */
export function acordesProntos() { if ($('acor').open && !atual) pintarDialogo(); }

/* ---------- Diálogo ---------- */
const NOTAS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], IGUAL = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb' };
const TIPOS = ['', 'm', '7', 'm7', '7M', '6', 'm6', '7(9)', 'm7(9)', '7(b9)', '7(13)', '4', '7(4)', '9', 'm7(b5)', '°', '5+'];
let atual = ''; /* acorde mostrado; '' = os da cifra */
/* "am7" e "bb" também valem: no celular o teclado nem sempre começa com maiúscula */
const doTexto = t => { t = t.replace(/\s+/g, ''); return [t, t.charAt(0).toUpperCase() + t.slice(1)].map(arrumarAcorde).find(Boolean) || ''; };

function mostrar(nome, { campo = true } = {}) {
  atual = nome;
  if (campo) $('acBusca').value = nome;
  pintarDialogo();
}
function pintarDialogo() {
  for (const b of $('acInst').children) b.setAttribute('aria-pressed', b.dataset.k === inst);
  const a = atual && lerAcorde(atual), nota = a ? IGUAL[a.nota] || a.nota : '';
  for (const b of $('acNotas').children) b.setAttribute('aria-pressed', b.dataset.n === nota);
  $('acTipos').hidden = !a;
  if (a) $('acTipos').innerHTML = TIPOS.map(t => `<button type="button" data-ir="${esc(a.nota + t)}" aria-pressed="${t === a.tipo && !a.baixo}">${esc(a.nota + t)}</button>`).join('');
  const box = $('acRes'), busca = $('acBusca').value.trim(), lista = acordesDaCifra();
  if (a) {
    const ac = notasDoAcorde(atual), ps = posicoes(atual, inst), baixo = doBaixo(ac);
    box.innerHTML = (lista?.length ? '<button type="button" class="acVolta" data-volta>‹ Acordes desta cifra</button>' : '')
      + `<div class="acTit"><h3>${esc(ac.nome)}</h3><div class="acNt" aria-label="Notas do acorde">${notasHtml(ac)}</div></div>` + (baixo ? `<p class="muted">${esc(baixo)}</p>` : '')
      + (ps.length ? '<div class="acGrade">' + ps.map((p, i) => `<figure>${desenho(ac, p, i, ps.length)}</figure>`).join('') + '</div>' : '<p class="muted">Não achei uma posição para este acorde neste instrumento.</p>');
  } else if (busca) box.innerHTML = `<p class="muted">Não reconheci “${esc(busca)}”. Escreva como na cifra: Am7, C7(9), D/F#.</p>`;
  else if (lista?.length) {
    box.innerHTML = `<h3>Acordes desta cifra <small>${lista.length}</small></h3><div class="acGrade">` + lista.map(n => {
      const ac = notasDoAcorde(n), ps = posicoes(n, inst), i = escolhida.get(chaveDe(n)) || 0;
      return ps.length ? `<button type="button" data-ir="${esc(n)}"><b>${esc(n)}</b>${desenho(ac, ps[i] || ps[0], i, ps.length)}</button>` : '';
    }).join('') + '</div>';
  } else box.innerHTML = '<p class="muted">' + (lista ? S ? 'Não encontrei acordes escritos nesta cifra. Escolha uma nota ou escreva o acorde.' : 'Escolha uma nota ou escreva o acorde. Com uma cifra aberta, os acordes dela aparecem aqui.' : 'Lendo os acordes da cifra…') + '</p>';
}
export function abrirDicionario(nome = '') {
  fecharPop();
  if (!$('acor').open) $('acor').showModal();
  mostrar(nome);
  $('acRolar').scrollTop = 0;
}

/* ---------- Janelinha do acorde ----------
   Com mouse: abre depois de um instante parado em cima (passar por cima sem querer não pisca), continua aberta com o mouse
   dentro dela e fecha ao sair. Clique ou toque deixa aberta (`presa`) até clicar fora, Esc ou ×. No celular ela sobe da borda
   de baixo (css), para o dedo e os acordes vizinhos não ficarem cobertos. */
let alvo = null, presa = false, tAbre = 0, tFecha = 0, dedo = false;
const ESPERA = 180, FOLGA = 260;
const pop = () => $('acPop');
/* em Marcar, no Roteiro e nas anotações o toque na cifra é deles. Nas anotações o css já tira o toque dos acordes, mas o
   pertoDoDedo procura o acorde pela distância e abria o diagrama por cima do que se desenhava */
const podeAbrir = () => !(marking || editing || anotando());

function abrirPop(el, fixa) {
  clearTimeout(tAbre); clearTimeout(tFecha);
  if (!ehAcorde(el.dataset.ac)) return;
  alvo?.classList.remove('acOn');
  alvo = el; presa = fixa;
  el.classList.add('acOn');
  pop().hidden = false;
  pintarPop();
}
export function fecharPop() {
  clearTimeout(tAbre); clearTimeout(tFecha);
  alvo?.classList.remove('acOn');
  alvo = null; presa = false; pop().hidden = true;
}
function pintarPop() {
  if (!alvo) return;
  const ac = notasDoAcorde(alvo.dataset.ac), ps = posicoes(ac.nome, inst), i = Math.min(escolhida.get(chaveDe(ac.nome)) || 0, Math.max(0, ps.length - 1)), p = ps[i];
  $('apNome').textContent = ac.nome;
  $('apInst').value = inst;
  $('apDes').innerHTML = p ? desenho(ac, p, i, ps.length) : '<p>Não achei uma posição para este acorde neste instrumento.</p>';
  $('apNotas').innerHTML = notasHtml(ac, p);
  $('apBaixo').textContent = doBaixo(ac); $('apBaixo').hidden = !doBaixo(ac);
  $('apPos').hidden = ps.length < 2;
  $('apConta').textContent = `${i + 1} de ${ps.length}`;
  lugarPop();
  /* celular em pé: a janelinha sobe da borda de baixo e não pode esconder o acorde tocado */
  const sobra = matchMedia('(max-width:520px)').matches ? alvo.getBoundingClientRect().bottom + 12 - pop().getBoundingClientRect().top : 0;
  if (sobra > 0) alvo.closest('.sheet,.cxFolha')?.scrollBy(0, sobra);
}
function lugarPop() {
  const el = pop(), r = alvo.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, m = 8;
  /* celular deitado: fica no lado da tela em que o acorde não está */
  el.classList.toggle('esq', r.left > innerWidth / 2);
  const emCima = r.top - h - m >= 4;
  el.style.left = Math.max(m, Math.min(innerWidth - w - m, r.left + r.width / 2 - w / 2)) + 'px';
  el.style.top = Math.max(m, Math.min(innerHeight - h - m, emCima ? r.top - h - m : r.bottom + m)) + 'px';
}
function passar(d) {
  const nome = $('apNome').textContent, n = posicoes(nome, inst).length, i = escolhida.get(chaveDe(nome)) || 0;
  escolhida.set(chaveDe(nome), (i + d + n) % n);
  presa = true; pintarPop();
}
/* o acorde mais perto do dedo: na largura do celular as letras do PDF têm poucos pixels */
function pertoDoDedo(e) {
  const cx = e.target.closest?.('.pg,.cxFolha'); if (!cx) return null;
  let b = null, bd = 18;
  for (const el of cx.querySelectorAll('[data-ac]')) {
    const r = el.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom));
    if (d < bd) { bd = d; b = el; }
  }
  return b;
}

export function iniciarDicionario() {
  const ks = Object.entries(INSTRUMENTOS);
  $('acInst').innerHTML = ks.map(([k, i]) => `<button type="button" data-k="${k}" aria-label="${esc(i.nome)}">${esc(i.curto)}</button>`).join('');
  $('apInst').innerHTML = ks.map(([k, i]) => `<option value="${k}">${esc(i.curto)}</option>`).join('');
  $('acNotas').innerHTML = NOTAS.map(n => `<button type="button" data-n="${n}">${n}</button>`).join('');
  $('acBtn').onclick = () => abrirDicionario();
  $('acX').onclick = () => $('acor').close();
  $('acor').addEventListener('click', e => { if (e.target === $('acor')) $('acor').close(); });
  /* o Esc do diálogo é só dele: sem isto também sairia do modo estudo */
  $('acor').addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); });
  $('acInst').onclick = e => { const b = e.target.closest('[data-k]'); if (b) mudarInst(b.dataset.k); };
  $('acBusca').oninput = () => mostrar(doTexto($('acBusca').value), { campo: false });
  $('acForm').onsubmit = e => { e.preventDefault(); $('acBusca').blur(); };
  /* trocar a nota mantém o tipo: de Am7 para Dm7 é um toque */
  $('acNotas').onclick = e => { const b = e.target.closest('[data-n]'); if (b) mostrar(b.dataset.n + (atual ? lerAcorde(atual).tipo : '')); };
  $('acor').addEventListener('click', e => {
    const b = e.target.closest('[data-ir],[data-volta]'); if (!b) return;
    const nome = b.dataset.ir || '', deTipo = !!b.closest('#acTipos');
    mostrar(nome);
    /* o botão tocado foi redesenhado: o foco do teclado continua no lugar dele */
    if (deTipo) $('acTipos').querySelector('[aria-pressed=true]')?.focus();
    else {
      /* celular deitado: os botões tomam a tela toda, então desce até os diagramas */
      if (matchMedia('(max-height:500px)').matches) $('acRes').scrollIntoView(); else $('acRolar').scrollTop = 0;
      ($('acRes').querySelector('[data-volta]') || $('acRes').querySelector('[data-ir]'))?.focus({ preventScroll: true });
    }
  });

  $('apInst').onchange = () => { presa = true; mudarInst($('apInst').value); };
  $('apAnt').onclick = () => passar(-1);
  $('apProx').onclick = () => passar(1);
  $('apX').onclick = fecharPop;
  $('apMais').onclick = () => abrirDicionario($('apNome').textContent);

  document.addEventListener('pointerdown', e => { dedo = e.pointerType === 'touch'; if (e.target.closest?.('#acPop')) presa = true; }, true);
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch' || presa) return;
    const el = e.target.closest?.('[data-ac]');
    if (el && podeAbrir()) {
      clearTimeout(tFecha); clearTimeout(tAbre);
      if (el !== alvo) tAbre = setTimeout(() => { if (el.isConnected && podeAbrir()) abrirPop(el, false); }, alvo ? 80 : ESPERA);
    } else if (e.target.closest?.('#acPop')) { clearTimeout(tFecha); clearTimeout(tAbre); }
    else { clearTimeout(tAbre); if (alvo) { clearTimeout(tFecha); tFecha = setTimeout(fecharPop, FOLGA); } }
  });
  document.documentElement.addEventListener('pointerleave', () => { clearTimeout(tAbre); if (alvo && !presa) fecharPop(); });
  document.addEventListener('click', e => {
    if (!e.target.isConnected || e.target.closest?.('#acPop')) return;
    const el = podeAbrir() ? e.target.closest?.('[data-ac]') || (dedo && !e.target.closest?.('button') ? pertoDoDedo(e) : null) : null;
    if (!el) { if (alvo) fecharPop(); return; }
    /* tocar de novo no mesmo acorde fecha */
    if (el === alvo && presa) fecharPop(); else abrirPop(el, true);
  });
  /* antes do Esc do app, que sairia do modo estudo */
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && alvo && !document.querySelector('dialog[open]')) { e.stopPropagation(); fecharPop(); } }, true);
  /* a cifra rola sozinha com a música: a janelinha acompanha o acorde e fecha quando ele sai da tela */
  const seguir = () => {
    if (!alvo) return;
    const v = $('view').getBoundingClientRect(), r = alvo.getBoundingClientRect();
    if (!alvo.isConnected || !r.width || r.bottom < v.top || r.top > v.bottom) fecharPop(); else lugarPop();
  };
  document.addEventListener('scroll', seguir, { capture: true, passive: true });
  addEventListener('resize', seguir);
  /* a cifra em texto é redesenhada ao mudar o tom ou editar, e outra cifra pode ser aberta */
  new MutationObserver(() => { if (alvo && !alvo.isConnected) fecharPop(); }).observe($('view'), { childList: true, subtree: true });
}
