// Metrônomo das cifras em PDF: toca sem a música, com a cifra andando no ritmo dele (metronomoLugar, lido pelo
// frame() do app.js). As tabs têm o metrônomo do alphaTab (tab.js) e a contagem de entrada (contagem.js).
import { $ } from './util.js';
import { S, cur, now, musicaTocar, setFollow, flash, infoUi } from './app.js';
import { isScore, tempoNow, scoreMap } from './tempo.js';
import { cliquesDe, forca } from './batidas.js';
import { agora, ligarSom, clique, calar, dormir } from './clique.js';

/* ---------- Relógio ----------
   R = o que está batendo agora (null = nada). As batidas são contadas em semínimas: bt() = b0 + tempo × vel.
   ini = onde cai um "1". */
let R = null;
const bt = (t = agora()) => R.b0 + (t - R.t0) * R.vel;
function bater({ c, vel, de, ini }) {
  calar();
  R = { c, vel, ini, comeca: de, b0: de, t0: agora() + 0.08 };
  R.prox = Math.ceil((R.b0 - ini) / c.u - 1e-6);
}
function parar() {
  if (R) { R = null; calar(); dormir(); }
}

let vez = 0;
/* o andamento de agora; null sem BPM */
const andamento = () => S && tempoNow(isScore());
const SEM_BPM = 'Falta o BPM desta música. Digite o BPM ou use o “Toque”, no botão “Ajustar”.';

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
function baterDaqui(tp, segue) {
  const c = cliquesDe(tp.sig);
  /* ao sair de uma pausa a partitura volta para o começo do compasso */
  if (M.k != null && !segue) M.k = Math.floor(M.k + 1e-6);
  const de = emBatidas(tp, c.barra), ini = M.k != null ? Math.floor(M.k + 1e-6) * c.barra : de;
  bater({ c, vel: tp.bpm / 60 * M.vel, de, ini });
  R.bpm = tp.bpm; M.chave = chave(tp);
}
async function metronomoTocar() {
  const m = M, v = ++vez;
  await ligarSom();
  if (M !== m || v !== vez) return;
  /* iPhone: sem isto a chave de silencioso cala o metrônomo */
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  const tp = andamento(); if (!tp) return;
  baterDaqui(tp);
  setFollow(now() + 1500); ui();
}
function metronomoPausar() {
  vez++;
  if (R) { guardarLugar(bt()); parar(); }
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
  const dur = cur().dur(), p = dur && cur().pos() < dur - 300 ? cur().pos() : 0;
  /* começa de onde a música está. calada: a pausa do YouTube e do Spotify demora a valer, e até lá a música
     ainda "tocando" não pode desligar o metrônomo (ver tick) */
  M = { s: S, vel: 1, ate: now() + 3000, calada: !cur().playing(), ...(isScore() ? { k: dur ? scoreMap(dur).kAt(p) : 0 } : { ms: p }) };
  musicaTocar(false);
  $('metroVel').value = '1';
  metronomoTocar();
}
/* para o app.js: o modo está ligado? está batendo? onde a cifra deve estar (null = segue a música)? */
export const metronomoLigado = () => !!M && M.s === S;
export const metronomoTocando = () => !!R;
export function metronomoLugar() {
  if (!metronomoLigado()) return null;
  if (R) guardarLugar(bt());
  return M.k != null ? { k: M.k } : { ms: M.ms };
}
export const metronomoAlterna = () => { if (R) metronomoPausar(); else metronomoTocar(); };
export const pararMetronomo = () => { if (R) metronomoPausar(); };
/* clique na cifra: continua dali */
export function metronomoIr(lugar) {
  if (!metronomoLigado()) return;
  Object.assign(M, lugar);
  if (R) baterDaqui(andamento());
  setFollow(now() + 1500);
}
export const metronomoInfo = () => {
  const tp = andamento(), v = M.vel === 1 ? '' : ` (${Math.round(M.vel * 100)}% de ${tp?.bpm})`;
  return `Só o metrônomo: ${tp ? Math.round(tp.bpm * M.vel) : '?'} BPM em ${tp?.sig || '?'}${v}. ` +
    (M.k != null ? 'Clique num compasso para continuar dele.' : cur().dur() ? 'Clique numa linha para continuar dela.' : 'Para a cifra rolar junto, carregue também a música: é ela que diz quanto tempo a cifra dura.');
};

/* agenda os próximos cliques e percebe o que mudou por fora (outra cifra, a música tocando, o BPM) */
function tick() {
  if (M) {
    if (!cur().playing()) M.calada = true;
    /* a leitura dos compassos terminou (ou mudou) com o metrônomo ligado: o lugar guardado não serve mais */
    if (M.s !== S || (M.k != null) !== !!isScore() || cur().playing() && (M.calada || now() > M.ate)) sairDoMetronomo();
  }
  if (!R) return;
  if (M) {
    const tp = andamento();
    if (!tp) { metronomoPausar(); return; }
    const b = bt();
    if (chave(tp) !== M.chave) { guardarLugar(b); baterDaqui(tp, true); }
    else {
      guardarLugar(b);
      const sc = isScore(), dur = cur().dur();
      if (M.k != null ? sc && M.k >= sc.order.length : dur && M.ms >= dur) { metronomoPausar(); if (M.k != null) M.k = 0; else M.ms = 0; return; }
    }
  }
  /* com a aba escondida o navegador só chama este laço uma vez por segundo */
  const ate = agora() + (document.hidden ? 1.6 : 0.15);
  for (;;) {
    const t = R.t0 + (R.ini + R.prox * R.c.u - R.b0) / R.vel;
    if (t > ate) break;
    if (t > agora() - 0.05) clique(Math.max(t, agora()), forca(R.prox, R.c));
    R.prox++;
  }
}
function ui() {
  const on = metronomoLigado();
  $('metroBtn').setAttribute('aria-pressed', on);
  $('metroVel').hidden = !on;
  infoUi();
}
export function iniciarMetronomo() {
  $('metroBtn').onclick = () => { if (metronomoLigado()) sairDoMetronomo(); else entrarNoMetronomo(); };
  $('metroVel').onchange = () => { if (M) M.vel = +$('metroVel').value; infoUi(); };
  setInterval(tick, 25);
}
