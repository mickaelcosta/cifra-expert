// Afinador pelo microfone (#afin): pede o microfone só ao abrir, mostra a nota, os cents e a agulha,
// com as cordas do violão, violão 7 cordas, cavaquinho e bandolim. Desliga o microfone ao fechar.
// A conta da nota fica em js/afinacao.js (funções puras, com testes unitários).
import { pararMetronomo } from './metronomo.js';
import { $, store, esc } from './util.js';
import { AFINACOES, freqDe, notaDe, cordaPerto, centsEntre, detectar, suavizar, mola } from './afinacao.js';
import { cur, musicaTocar } from './app.js';
import { tabTocando, tabPlayPause } from './tab.js';

const AFINADO = 2.5;   /* até ±2,5 cents (o gomo do meio) conta como afinado */
const SEGURA = 1500;   /* ms que a última nota fica na tela depois que o som acaba, para dar tempo de ler */
/* escala de −50 a +50 cents em 21 gomos de 5 cents, como os afinadores de ponteiro. Número ímpar de propósito:
   o gomo do meio (−2,5 a +2,5) é a nota afinada. Os gomos ficam centrados nos múltiplos de 5 cents. */
const GOMO = 5, LADO = 10, ESCALA = (LADO + 0.5) * GOMO;
const ARCO = 60 / ESCALA;  /* graus da agulha por cent: a ponta do último gomo (52,5 cents) = 60° */

let tela = null, ctx = null, fluxo = null, analisador = null, buf = null, laco = 0, ultimoQuadro = 0, ultimoTexto = 0;
let leitura = { f: 0, longe: 0, conta: 0 }, agulha = { pos: 0, vel: 0 }, alvoGraus = 0, ultimoSom = 0, travada = -1;
const afinadas = new Set();
const pref = (() => { try { return { inst: 'violao', la: 440, ...JSON.parse(store.get('ce_afin') || '{}') }; } catch { return { inst: 'violao', la: 440 }; } })();
if (!AFINACOES[pref.inst]) pref.inst = 'violao';
const guardarPref = () => store.set('ce_afin', JSON.stringify(pref));
const cordas = () => AFINACOES[pref.inst].cordas;
const bonito = n => n.replace('#', '♯');

/* ---------- Microfone ---------- */
/* O AudioContext nasce dentro do clique: o Safari do iPhone só deixa o som começar num gesto da pessoa.
   Os filtros de voz do navegador (eco, ruído, ganho automático) saem, porque abafam e distorcem a nota da corda. */
async function ligar() {
  if (fluxo) return;
  msg('Pedindo o microfone…', '');
  if (!navigator.mediaDevices?.getUserMedia) return msg('Este navegador não deixa usar o microfone. Abra o app pelo endereço https no Chrome ou no Safari.', 'erro');
  const Ctx = window.AudioContext || window.webkitAudioContext;
  ctx = ctx && ctx.state !== 'closed' ? ctx : new Ctx();
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    desligar();
    return msg(e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
      ? 'O navegador não deixou usar o microfone. Libere o microfone para este site (no cadeado ao lado do endereço, ou nos Ajustes do Safari) e abra o afinador de novo.'
      : 'Não achamos um microfone neste aparelho.', 'erro');
  }
  /* fechou o afinador enquanto o navegador perguntava: solta o microfone na hora */
  if (!$('afin').open) { s.getTracks().forEach(t => t.stop()); return desligar(); }
  fluxo = s;
  await ctx.resume().catch(() => {});
  analisador = ctx.createAnalyser();
  analisador.fftSize = 4096; /* ~85 ms de som: cabe mais de 5 períodos da corda mais grave (Dó do 7 cordas, 65 Hz) */
  ctx.createMediaStreamSource(fluxo).connect(analisador);
  buf = new Float32Array(analisador.fftSize);
  zerar();
  msg('Toque uma corda', '');
  telaAcesa();
  laco = requestAnimationFrame(passo);
}

/* com o afinador aberto o celular/tablet não apaga nem escurece a tela: as mãos estão no instrumento.
   O navegador solta sozinho quando o app vai para segundo plano; ao voltar, ligar() pede de novo. */
async function telaAcesa() {
  if (!('wakeLock' in navigator) || tela) return;
  try {
    const t = await navigator.wakeLock.request('screen');
    if (!fluxo) return t.release().catch(() => {}); /* fechou enquanto pedia */
    tela = t; t.addEventListener('release', () => { if (tela === t) tela = null; });
  } catch { /* recusado (economia de bateria): o afinador funciona igual */ }
}

function desligar() {
  tela?.release().catch(() => {}); tela = null;
  cancelAnimationFrame(laco); laco = 0;
  fluxo?.getTracks().forEach(t => t.stop()); fluxo = null;
  analisador = null;
  /* fechar o AudioContext é o que apaga a bolinha vermelha de "microfone em uso" em alguns celulares */
  ctx?.close().catch(() => {}); ctx = null;
}

/* ---------- Leitura contínua ----------
   A cada quadro da tela (~60 por segundo): lê o som, suaviza a frequência (suavizar) e move a agulha com a mola,
   para ela deslizar como um ponteiro analógico em vez de saltar. Os textos mudam só ~10 vezes por segundo,
   senão os números piscam rápido demais para ler. */
const zerar = () => { leitura = { f: 0, longe: 0, conta: 0 }; ultimoSom = 0; alvoGraus = 0; };
function passo(agora) {
  laco = requestAnimationFrame(passo);
  const dt = ultimoQuadro ? (agora - ultimoQuadro) / 1000 : 0;
  ultimoQuadro = agora;
  analisador.getFloatTimeDomainData(buf);
  /* corda aguda (acima de ~160 Hz) cabe na metade mais nova das amostras: a agulha responde ~40 ms mais rápido */
  const r = leitura.f > 160 ? detectar(buf.subarray(buf.length >> 1), ctx.sampleRate, { min: 100 }) || detectar(buf, ctx.sampleRate) : detectar(buf, ctx.sampleRate);
  if (r) {
    leitura = suavizar(leitura, r.freq);
    ultimoSom = agora;
    alvoGraus = grausDe(leitura.f);
    if (agora - ultimoTexto > 100) { ultimoTexto = agora; mostrar(leitura.f); }
  } else if (ultimoSom && agora - ultimoSom > SEGURA) {
    zerar(); mostrar(0); /* a agulha volta devagar para o meio, pela mola */
  }
  agulha = mola(agulha, alvoGraus, dt);
  moverAgulha();
}

/* cents até a corda-alvo (ou até a nota mais perto, em "Qualquer nota") */
function alvoDe(f) {
  const lista = cordas();
  const alvo = !lista.length ? -1 : travada >= 0 ? travada : cordaPerto(f, lista, pref.la);
  return { alvo, c: alvo >= 0 ? centsEntre(f, freqDe(lista[alvo], pref.la)) : notaDe(f, pref.la).cents };
}
const grausDe = f => Math.max(-64, Math.min(64, alvoDe(f).c * ARCO));
function moverAgulha() {
  const g = Math.max(-64, Math.min(64, agulha.pos)); /* passa um pouquinho do fim da escala, como um ponteiro de verdade */
  $('afAgulha').style.transform = `rotate(${g.toFixed(2)}deg)`;
  acender(g / ARCO);
}

/* ---------- Tela ---------- */
function msg(t, cls) { const m = $('afMsg'); m.textContent = t; m.className = 'afMsg ' + (cls || ''); }

function mostrar(f) {
  $('afin').classList.toggle('mudo', !f);
  if (!f) {
    $('afNome').textContent = '–'; $('afSub').textContent = travada >= 0 ? 'Toque a corda ' + rotulo(travada) : 'Toque uma corda solta';
    $('afCents').textContent = '';
    marcarAlvo(travada);
    /* sem microfone, fica a mensagem de erro (ou o "Pedindo o microfone…") */
    if (fluxo) msg('Toque uma corda', '');
    return;
  }
  const n = notaDe(f, pref.la), { alvo, c } = alvoDe(f);
  $('afNome').textContent = bonito(n.nome);
  $('afSub').textContent = `${n.solfejo} · ${f.toFixed(1).replace('.', ',')} Hz`;
  $('afCents').textContent = (c > 0 ? '+' : c < 0 ? '−' : '') + Math.abs(Math.round(c)) + (Math.abs(Math.round(c)) === 1 ? ' cent' : ' cents');
  marcarAlvo(alvo);
  const corda = alvo >= 0 ? 'Corda ' + rotulo(alvo) + ': ' : '';
  if (Math.abs(c) <= AFINADO) {
    if (alvo >= 0) { afinadas.add(pref.inst + alvo); $('afCordas').children[alvo]?.classList.add('ok'); }
    msg(corda + 'afinada ✓', 'ok');
  } else if (c < 0) msg(corda + (c < -50 ? 'muito baixa, aperte bem mais' : 'baixa, aperte um pouco'), 'baixo');
  else msg(corda + (c > 50 ? 'muito alta, afrouxe bem mais' : 'alta, afrouxe um pouco'), 'alto');
}

/* "6ª (E)" no violão: as cordas são numeradas da mais aguda (1ª) para a mais grave, como os músicos contam */
const rotulo = i => `${cordas().length - i}ª (${bonito(cordas()[i].replace(/-?\d$/, ''))})`;

function marcarAlvo(i) {
  [...$('afCordas').children].forEach((b, k) => b.classList.toggle('alvo', k === i));
}

function desenharCordas() {
  const lista = cordas(), box = $('afCordas');
  box.hidden = !lista.length;
  box.innerHTML = lista.map((c, i) => `<button type="button" data-i="${i}" aria-pressed="${i === travada}" class="${afinadas.has(pref.inst + i) ? 'ok' : ''}" title="Afinar só esta corda (toque de novo para voltar ao automático)"><b>${esc(bonito(c.replace(/-?\d$/, '')))}</b><small>${lista.length - i}ª</small></button>`).join('');
  $('afDica').textContent = lista.length
    ? 'Toque uma corda solta perto do microfone: o afinador acha qual é. Para afinar só uma, toque nela aqui embaixo.'
    : 'Toque qualquer nota: o afinador mostra qual é e quanto falta para ela ficar certa.';
}

function desenharMedidor() {
  const R = 84, p = (g, r = R) => { const a = (g - 90) * Math.PI / 180; return (100 + r * Math.cos(a)).toFixed(1) + ' ' + (100 + r * Math.sin(a)).toFixed(1); };
  /* um gomo por faixa de 5 cents, com uma folguinha entre eles */
  let gomos = '';
  for (let k = -LADO; k <= LADO; k++) {
    const g1 = (k - 0.5) * GOMO * ARCO + 0.8, g2 = (k + 0.5) * GOMO * ARCO - 0.8;
    gomos += `<path class="afSeg${k === 0 ? ' verde' : ''}" data-k="${k}" d="M${p(g1)} A${R} ${R} 0 0 1 ${p(g2)}"/>`;
  }
  /* um traço no meio de cada gomo; maiores no 0, em ±25 e em ±50 */
  let tr = '';
  for (let c = -LADO * GOMO; c <= LADO * GOMO; c += GOMO) {
    const l = c % 50 === 0 ? 15 : Math.abs(c) === 25 ? 11 : 7;
    tr += `<line class="${c ? '' : 'meio'}" x1="${p(c * ARCO, R - 6).split(' ')[0]}" y1="${p(c * ARCO, R - 6).split(' ')[1]}" x2="${p(c * ARCO, R - 6 - l).split(' ')[0]}" y2="${p(c * ARCO, R - 6 - l).split(' ')[1]}"/>`;
  }
  $('afMedidor').innerHTML = `<svg viewBox="0 0 200 112" aria-hidden="true">
    <g class="afGomos" id="afGomos">${gomos}</g>
    <g class="afTracos">${tr}</g>
    <text x="22" y="108">−${LADO * GOMO}</text><text x="178" y="108" text-anchor="end">+${LADO * GOMO}</text>
    <line id="afAgulha" class="afAgulha" x1="100" y1="100" x2="100" y2="22"/>
    <circle cx="100" cy="100" r="6" class="afEixo"/>
  </svg>`;
}

/* acende os gomos do "afinado" até a agulha: vermelhos quando a corda está alta, azuis quando está baixa.
   O gomo em que a agulha está também acende, mesmo que ela esteja só no começo dele. */
let aceso = '';
function acender(c) {
  /* n = gomo onde a agulha está (0 = o do meio) */
  const n = Math.abs(c) <= AFINADO ? 0 : Math.sign(c) * Math.min(LADO, Math.max(1, Math.round(Math.abs(c) / GOMO)));
  const chave = String(n);
  if (chave === aceso) return; /* só mexe no desenho quando muda de gomo */
  aceso = chave;
  for (const el of $('afGomos').children) {
    const k = +el.dataset.k, alto = n > 0 && k >= 1 && k <= n, baixo = n < 0 && k <= -1 && k >= n;
    el.classList.toggle('alto', alto); el.classList.toggle('baixo', baixo);
  }
}

const laTexto = () => { $('afLa').textContent = `Lá ${pref.la} Hz`; };

/* ---------- Abrir e fechar ---------- */
function abrir() {
  /* a música tocando pela caixa de som confundiria o afinador */
  if (tabTocando()) tabPlayPause();
  else if (cur()?.playing()) musicaTocar(false);
  pararMetronomo();
  travada = -1;
  desenharCordas(); zerar(); mostrar(0);
  agulha = { pos: 0, vel: 0 }; ultimoQuadro = 0; moverAgulha();
  $('afin').showModal();
  ligar();
}

export function iniciarAfinador() {
  const sel = $('afInst');
  sel.innerHTML = Object.entries(AFINACOES).map(([k, a]) => `<option value="${k}">${esc(a.nome)}${a.cordas.length ? ' · ' + a.cordas.map(c => bonito(c.replace(/-?\d$/, ''))).join(' ') : ''}</option>`).join('');
  sel.value = pref.inst;
  desenharMedidor(); laTexto();
  $('afBtn').onclick = abrir;
  $('afX').onclick = () => $('afin').close();
  $('afin').addEventListener('close', desligar);
  /* clique fora da caixa (no fundo escuro) fecha */
  $('afin').addEventListener('click', e => { if (e.target === $('afin')) $('afin').close(); });
  sel.onchange = () => { pref.inst = sel.value; travada = -1; guardarPref(); desenharCordas(); zerar(); mostrar(0); };
  $('afCordas').onclick = e => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    travada = travada === +b.dataset.i ? -1 : +b.dataset.i;
    [...$('afCordas').children].forEach((x, k) => x.setAttribute('aria-pressed', k === travada));
    zerar(); mostrar(0);
  };
  const la = d => { pref.la = Math.max(430, Math.min(450, pref.la + d)); guardarPref(); laTexto(); zerar(); };
  $('afLaMenos').onclick = () => la(-1);
  $('afLaMais').onclick = () => la(1);
  /* com o app em segundo plano o microfone fica livre; volta sozinho ao voltar para o app */
  document.addEventListener('visibilitychange', () => {
    if (!$('afin').open) return;
    if (document.hidden) desligar(); else ligar();
  });
}
