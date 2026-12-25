// O som do clique, usado pelo metrônomo das cifras em PDF (metronomo.js) e pela contagem de entrada das tabs (contagem.js).
// Os cliques são agendados no relógio do AudioContext, um pouco antes da hora: um setTimeout por clique balança.
let ctx = null, agendados = [], sono = 0;
/* segundos no relógio do som */
export const agora = () => ctx.currentTime;
/* chamado dentro do clique da pessoa: o Safari só libera o som num gesto */
export async function ligarSom() {
  clearTimeout(sono);
  const Ctx = window.AudioContext || window.webkitAudioContext;
  ctx ||= new Ctx();
  /* sem resposta em meio segundo segue assim mesmo, para a música não ficar presa */
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise(ok => setTimeout(ok, 500))]);
}
/* t = hora no relógio do som; f = força (ver forca() em batidas.js) */
export function clique(t, f) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = [1000, 1250, 1700][f];
  g.gain.setValueAtTime([0.35, 0.5, 0.8][f], t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + 0.06);
  agendados = agendados.filter(a => a.t > ctx.currentTime - 0.2);
  agendados.push({ o, t });
}
/* desiste dos cliques que ainda não soaram */
export function calar() {
  for (const { o, t } of agendados) if (t > ctx.currentTime) o.disconnect();
  agendados = [];
}
/* desliga o som depois que o último clique acabar */
export function dormir() {
  clearTimeout(sono);
  sono = setTimeout(() => { if (ctx?.state === 'running') ctx.suspend(); }, 150);
}
