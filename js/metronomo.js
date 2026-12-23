// Metrônomo e contagem de entrada das cifras em PDF (as tabs têm o metrônomo do alphaTab, ver tab.js).
// Dois usos do mesmo relógio: contar um compasso antes de a música começar (comContagem) e tocar só com o
// metrônomo, com a cifra andando no ritmo dele (metronomoLugar, lido pelo frame() do app.js).
import { $, store } from './util.js';
import { S, curTab, cur, now, rate, isTocavel, musicaTocar, setFollow, flash, infoUi } from './app.js';
import { isScore, tempoNow, scoreMap } from './tempo.js';
import { yRate } from './youtube.js';
import { cliquesDe, forca, entrada } from './batidas.js';

/* ---------- Som ----------
   Os cliques são agendados no relógio do AudioContext, um pouco antes da hora: um setTimeout por clique balança. */
let ctx = null, agendados = [];
/* chamado dentro do clique da pessoa: o Safari só libera o som num gesto */
async function ligarSom() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  ctx ||= new Ctx();
  /* sem resposta em meio segundo segue assim mesmo, para a música não ficar presa */
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise(ok => setTimeout(ok, 500))]);
}
function clique(t, f) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = [1000, 1250, 1700][f];
  g.gain.setValueAtTime([0.35, 0.5, 0.8][f], t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + 0.06);
  agendados.push({ o, t });
}
function calar() {
  for (const { o, t } of agendados) if (t > ctx.currentTime) o.disconnect();
  agendados = [];
}

/* ---------- Relógio ----------
   R = o que está batendo agora (null = nada). As batidas são contadas em semínimas: bt() = b0 + tempo × vel.
   ini = onde cai um "1"; o que vem antes dele (até a contagem inteira) é contagem, com o número na tela. */
let R = null;
const bt = (t = ctx.currentTime) => R.b0 + (t - R.t0) * R.vel;
function bater({ c, vel, de, ini, contar }) {
  calar();
  R = { c, vel, ini, comeca: de, b0: contar ? ini - c.barra : de, t0: ctx.currentTime + 0.08 };
  R.prox = Math.ceil((R.b0 - ini) / c.u - 1e-6);
}
function parar() {
  if (R) { R = null; calar(); }
  clearTimeout(conta?.timer); conta = null;
  $('entrada').hidden = true;
  if (ctx && ctx.state === 'running') setTimeout(() => { if (!R) ctx.suspend(); }, 150);
}

/* ---------- Contagem antes da música ---------- */
let contagemOn = store.get('ce_entrada') === '1', conta = null, vez = 0;
/* o andamento de agora; null sem BPM */
const andamento = () => S && tempoNow(isScore());
/* o player acompanha a velocidade do Treino só no MP3 e no YouTube */
const velMusica = () => curTab === 'file' ? rate() : curTab === 'yt' ? yRate() : 1;
const SEM_BPM = 'Falta o BPM desta música. Digite o BPM ou use o “Toque”, no botão “Ajustar”.';
/* Todos os botões de tocar do app passam por aqui: conta um compasso e chama tocar(). Desligada, sem música ou sem BPM,
   toca na hora. O play do próprio vídeo do YouTube e do player do Link Spotify não passa: o app não o controla. */
export async function comContagem(tocar) {
  if (conta) { parar(); return; } /* tocar de novo durante a contagem desiste */
  sairDoMetronomo();
  if (!contagemOn || !S || !isTocavel()) { tocar(); return; }
  const tp = andamento();
  if (!tp) { flash(SEM_BPM + ' Sem ele não dá para contar a entrada.'); tocar(); return; }
  const s = cur(), dur = s.dur();
  let p = s.pos(); if (dur && p > dur - 300) p = 0;
  /* sem compassos lidos (cifra com letra) só se sabe onde a música começa no MP3 (t0); no meio dela, sai de onde está */
  let e = { de: p, ate: p };
  if (isScore() && dur) {
    const W = scoreMap(dur).W;
    e = entrada(p, (W.filter(w => w.t <= p + 60).at(-1) || W[0])?.t ?? tp.t0, tp.D);
  } else if (p < tp.t0) e = entrada(p, tp.t0, tp.D);
  const esta = conta = { s: S, aba: curTab, tocou: false, timer: 0 };
  /* o Safari só deixa um MP3 tocar fora do clique se ele já tocou dentro de um */
  if (curTab === 'file') { const a = $('audio'), q = a.play(); a.pause(); q?.catch(() => {}); }
  await ligarSom();
  if (conta !== esta) return; /* desistiu enquanto o som ligava */
  if (Math.abs(e.de - s.pos()) > 60) s.seek(e.de);
  const c = cliquesDe(tp.sig), v = velMusica();
  bater({ c, vel: tp.bpm / 60 * v, de: 0, ini: 0, contar: true });
  conta.timer = setTimeout(() => {
    conta.tocou = true; tocar();
    setTimeout(() => { if (S === esta.s && curTab === esta.aba && !cur().playing() && !conta && Math.abs(cur().pos() - e.de) < 60) flash('A música não começou sozinha. Toque no play do player.'); }, 4000);
  }, Math.max(0, 80 + c.barra / R.vel * 1000 - (e.ate - e.de) / v));
}

/* ---------- Só o metrônomo ----------
   M = modo ligado: { s: cifra, k: compasso com fração (partitura) ou ms: tempo da música (outras), vel }.
   O lugar fica guardado em M nas pausas e quando o andamento muda. */
let M = null;
const chave = tp => [tp.bpm, tp.sig, M.vel].join();
/* semínimas ↔ lugar na cifra */
const emBatidas = (tp, barra) => M.k != null ? M.k * barra : M.ms * tp.bpm / 60000;
function guardarLugar(b) {
  b = Math.max(R.comeca, b);
  if (M.k != null) M.k = b / R.c.barra; else M.ms = b * 60000 / R.bpm;
}
function baterDaqui(tp, contar) {
  const c = cliquesDe(tp.sig);
  /* ao sair de uma pausa a partitura volta para o começo do compasso */
  if (M.k != null && contar !== 'segue') M.k = Math.floor(M.k + 1e-6);
  const de = emBatidas(tp, c.barra), ini = M.k != null ? Math.floor(M.k + 1e-6) * c.barra : de;
  bater({ c, vel: tp.bpm / 60 * M.vel, de, ini, contar: contar === true });
  R.bpm = tp.bpm; M.chave = chave(tp);
}
async function metronomoTocar() {
  const m = M, v = ++vez;
  await ligarSom();
  if (M !== m || v !== vez) return;
  /* iPhone: sem isto a chave de silencioso cala o metrônomo */
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  const tp = andamento(); if (!tp) return;
  baterDaqui(tp, contagemOn);
  setFollow(now() + 1500); ui();
}
function metronomoPausar() {
  vez++;
  if (R && !conta) { guardarLugar(bt()); parar(); }
  try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch {}
  ui();
}
export function sairDoMetronomo() {
  if (!M) return;
  metronomoPausar(); M = null; ui();
}
function entrarNoMetronomo() {
  const tp = andamento();
  if (!tp) { flash(SEM_BPM); return; }
  if (conta) parar();
  const dur = cur().dur(), p = dur && cur().pos() < dur - 300 ? cur().pos() : 0;
  /* começa de onde a música está. calada: a pausa do YouTube e do Spotify demora a valer, e até lá a música
     ainda "tocando" não pode desligar o metrônomo (ver tick) */
  M = { s: S, vel: 1, ate: now() + 3000, calada: !cur().playing(), ...(isScore() ? { k: dur ? scoreMap(dur).kAt(p) : 0 } : { ms: p }) };
  musicaTocar(false);
  $('metroVel').value = '1';
  metronomoTocar();
}
/* para o app.js: o modo está ligado? está batendo (ou contando)? onde a cifra deve estar (null = segue a música)? */
export const metronomoLigado = () => !!M && M.s === S;
export const metronomoTocando = () => !!R;
export function metronomoLugar() {
  if (!metronomoLigado()) return null;
  if (R && ctx) guardarLugar(bt());
  return M.k != null ? { k: M.k } : { ms: M.ms };
}
export const metronomoAlterna = () => { if (R) metronomoPausar(); else metronomoTocar(); };
export const pararMetronomo = () => { if (conta) parar(); else if (R) metronomoPausar(); };
/* clique na cifra: continua dali, sem contar de novo */
export function metronomoIr(lugar) {
  if (!metronomoLigado()) return;
  Object.assign(M, lugar);
  if (R) baterDaqui(andamento(), false);
  setFollow(now() + 1500);
}
export const metronomoInfo = () => {
  const tp = andamento(), v = M.vel === 1 ? '' : ` (${Math.round(M.vel * 100)}% de ${tp?.bpm})`;
  return `Só o metrônomo: ${tp ? Math.round(tp.bpm * M.vel) : '?'} BPM em ${tp?.sig || '?'}${v}. ` +
    (M.k != null ? 'Clique num compasso para continuar dele.' : cur().dur() ? 'Clique numa linha para continuar dela.' : 'Para a cifra rolar junto, carregue também a música: é ela que diz quanto tempo a cifra dura.');
};

/* agenda os próximos cliques, mostra a contagem e percebe o que mudou por fora (outra cifra, a música tocando, o BPM) */
function tick() {
  if (conta && (conta.s !== S || conta.aba !== curTab)) parar();
  /* a pessoa apertou o play do próprio player no meio da contagem */
  if (conta && !conta.tocou && cur().playing()) parar();
  if (M) {
    if (!cur().playing()) M.calada = true;
    /* a leitura dos compassos terminou (ou mudou) com o metrônomo ligado: o lugar guardado não serve mais */
    if (M.s !== S || (M.k != null) !== !!isScore() || cur().playing() && (M.calada || now() > M.ate)) sairDoMetronomo();
  }
  if (!R || !ctx) return;
  if (M && !conta) {
    const tp = andamento();
    if (!tp) { metronomoPausar(); return; }
    const b = bt();
    if (chave(tp) !== M.chave) { const contando = b < R.comeca; guardarLugar(b); baterDaqui(tp, contando || 'segue'); }
    else {
      guardarLugar(b);
      const sc = isScore(), dur = cur().dur();
      if (M.k != null ? sc && M.k >= sc.order.length : dur && M.ms >= dur) { metronomoPausar(); if (M.k != null) M.k = 0; else M.ms = 0; return; }
    }
  }
  /* com a aba escondida o navegador só chama este laço uma vez por segundo */
  const ate = ctx.currentTime + (document.hidden ? 1.6 : 0.15);
  for (;;) {
    if (conta && R.prox >= 0) break; /* o "1" seguinte já é da música */
    const t = R.t0 + (R.ini + R.prox * R.c.u - R.b0) / R.vel;
    if (t > ate) break;
    if (t > ctx.currentTime - 0.05) clique(Math.max(t, ctx.currentTime), forca(R.prox, R.c));
    R.prox++;
  }
  agendados = agendados.filter(a => a.t > ctx.currentTime - 0.2);
  const i = Math.floor((bt() - R.ini) / R.c.u + 1e-6), n = i < 0 ? Math.max(1, R.c.n + i + 1) : 0;
  $('entrada').hidden = !(bt() < R.ini && n);
  if (n && $('entrada').textContent !== String(n)) { $('entrada').textContent = n; $('entrada').classList.toggle('forte', n === 1); }
  if (conta && bt() >= 0 && conta.tocou) parar();
}
function ui() {
  const on = metronomoLigado();
  $('metroBtn').setAttribute('aria-pressed', on);
  $('metroVel').hidden = !on;
  $('entradaBtn').setAttribute('aria-pressed', contagemOn);
  infoUi();
}
export function iniciarMetronomo() {
  $('metroBtn').onclick = () => { if (metronomoLigado()) sairDoMetronomo(); else entrarNoMetronomo(); };
  $('metroVel').onchange = () => { if (M) M.vel = +$('metroVel').value; infoUi(); };
  $('entradaBtn').onclick = () => { contagemOn = !contagemOn; store.set('ce_entrada', contagemOn ? '1' : null); if (!contagemOn && conta) parar(); ui(); };
  $('entradaBtn').setAttribute('aria-pressed', contagemOn);
  setInterval(tick, 25);
}
