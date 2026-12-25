// Contagem de entrada das tabs: conta um compasso ("1, 2, 3, 4", com o número grande na tela) antes de a tab tocar.
// Só as tabs têm contagem: o arquivo diz onde cada compasso começa e o andamento dele (ver tocarContando em tab.js).
import { $ } from './util.js';
import { cliquesDe, forca } from './batidas.js';
import { agora, ligarSom, clique, calar, dormir } from './clique.js';

/* a contagem em curso, ou null */
let C = null;
export const contando = () => !!C;
export function pararContagem() {
  if (!C) return;
  clearInterval(C.laco); clearTimeout(C.fim); C = null;
  calar(); dormir();
  $('entrada').hidden = true;
}
/* sig = fórmula do compasso, bpm = semínimas por minuto, extra = semínimas a mais depois do compasso inteiro (a entrada
   é no meio de um compasso), tocar = o que fazer na hora do próximo tempo (ou `antes` ms
   antes dela, para um som que demora a sair), vale = false desiste no meio */
export async function contarEntrada({ sig, bpm, extra = 0, antes = 0, tocar, vale }) {
  pararContagem();
  const c = cliquesDe(sig), seg = q => q * 60 / bpm, total = c.barra + extra;
  const esta = C = { laco: 0, fim: 0 };
  await ligarSom();
  if (C !== esta) return; /* desistiu enquanto o som ligava */
  const t0 = agora() + 0.08;
  for (let i = 0; i * c.u < total - 1e-6; i++) clique(t0 + seg(i * c.u), forca(i, c));
  const mostrar = () => {
    if (!vale()) { pararContagem(); return; }
    const i = Math.floor((agora() - t0) / seg(c.u) + 1e-6);
    if (i < 0) return;
    const n = i % c.n + 1, el = $('entrada');
    if (el.textContent !== String(n)) { el.textContent = n; el.classList.toggle('forte', n === 1); }
    el.hidden = false;
  };
  C.laco = setInterval(mostrar, 25);
  C.fim = setTimeout(() => { const ok = vale(); pararContagem(); if (ok) tocar(); }, (t0 - agora() + seg(total)) * 1000 - antes);
}
