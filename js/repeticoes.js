// Repetições do Roteiro da letra (A, B, C…): funções puras, sem tela, testadas em tests/unit/repeticoes.test.mjs.
// Cada repetição guardada é { a: 'L<n>', b: 'L<n>', n }: primeira linha, última linha e quantas vezes o trecho toca.

export const MAX_VEZES = 12;
const num = id => +String(id).slice(1);

/* A, B, … Z, A2, B2… pela posição na lista */
export const letraDe = i => String.fromCharCode(65 + i % 26) + (i >= 26 ? Math.floor(i / 26) + 1 : '');

/* ordem na música: quem começa antes vem antes; começando juntas, a mais curta primeiro */
export const emOrdem = reps => [...reps].sort((x, y) => num(x.a) - num(y.a) || num(x.b) - num(y.b));

/* Antes a repetição ficava espalhada nas linhas ({ repStart }, { repEnd, times }). Passa para a lista `reps`,
   mantendo a ordem tocada: sem início marcado, o trecho começava depois do fim anterior (ou na 1ª linha). */
export function migrar(ledits) {
  const out = {}, reps = Array.isArray(ledits?.reps) ? [...ledits.reps] : [];
  let ini = 0;
  for (const id of Object.keys(ledits || {}).filter(k => /^L\d+$/.test(k)).sort((x, y) => num(x) - num(y))) {
    const { repStart, repEnd, times, ...resto } = ledits[id];
    if (repStart) ini = num(id);
    if (repEnd) { reps.push({ a: 'L' + ini, b: id, n: times || 2 }); ini = num(id) + 1; }
    if (Object.keys(resto).length) out[id] = resto;
  }
  if (reps.length) out.reps = emOrdem(reps);
  return out;
}

/* Índices das linhas na ordem tocada. U: linhas { ignore, jump, fine }; reps: [{ a, b, n }] com índices.
   Repetição dentro de outra toca inteira a cada volta da de fora. Se duas só se cruzam (A 3–8, B 5–12), a volta da B
   não refaz a A, porque o começo da A ficou de fora. Um pulo rearma todas, como já era. */
export function ordemTocada(U, reps) {
  const order = [], pulou = new Set(), temPulo = U.some(u => u.jump && !u.ignore);
  const faltam = reps.map(r => r.n - 1);
  /* terminando na mesma linha, a mais curta (de dentro) volta primeiro */
  const fins = new Map();
  reps.map((r, j) => j).sort((x, y) => reps[y].a - reps[x].a).forEach(j => fins.set(reps[j].b, [...(fins.get(reps[j].b) || []), j]));
  let i = 0, passos = 0;
  while (i < U.length && passos++ < 20000) {
    const u = U[i];
    if (!u.ignore) order.push(i);
    /* "Fim" vale depois de um pulo (como o Fine da partitura); sem nenhum pulo no roteiro, vale direto,
       mas só depois de cumprir a repetição que termina nesta linha */
    if (u.fine && !u.ignore && pulou.size) break;
    /* a repetição volta mesmo que a última linha dela esteja ignorada */
    const j = (fins.get(i) || []).find(x => faltam[x] > 0);
    if (j !== undefined) {
      const r = reps[j];
      faltam[j]--;
      reps.forEach((x, k) => { if (k !== j && x.a >= r.a && x.b <= r.b) faltam[k] = x.n - 1; });
      i = r.a; continue;
    }
    if (u.fine && !u.ignore && !temPulo) break;
    if (u.jump && !u.ignore && !pulou.has(i) && U[u.jump - 1]) { pulou.add(i); reps.forEach((x, k) => { faltam[k] = x.n - 1; }); i = u.jump - 1; continue; }
    i++;
  }
  return order;
}
