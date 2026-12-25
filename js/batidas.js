// Contas do metrônomo e da contagem de entrada, sem DOM nem som (ver metronomo.js e contagem.js).

/* os cliques de um compasso: n cliques, cada um com u semínimas; barra = semínimas no compasso.
   O clique é a figura de baixo da fórmula: 2/4 conta 1, 2; 6/8 conta 1 a 6. */
export function cliquesDe(sig) {
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(sig || ''), n = m && +m[1] || 4, u = 4 / (m && +m[2] || 4);
  return { n, u, barra: n * u, composto: !!m && +m[2] === 8 && n > 3 && n % 3 === 0 };
}
/* 2 = tempo forte (o 1), 1 = começo de cada grupo de três (o 4 do 6/8), 0 = os outros. i pode ser negativo (contagem) */
export function forca(i, c) {
  const k = ((i % c.n) + c.n) % c.n;
  return k === 0 ? 2 : c.composto && k % 3 === 0 ? 1 : 0;
}
