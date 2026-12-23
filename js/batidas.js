// Contas do metrônomo e da contagem de entrada, sem DOM nem som (ver metronomo.js).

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
/* De onde a música sai, para o "1" dela cair logo depois da contagem.
   p = onde a música está (ms), marca = começo de um compasso qualquer dela, D = duração do compasso.
   Devolve { de, ate }: a música toca a partir de `de`, e a contagem acaba quando ela chega a `ate`.
   No meio de um compasso, volta para o começo dele. Se o primeiro compasso inteiro só começa depois do início do
   arquivo (silêncio ou anacruse), de < ate: a música entra ainda durante a contagem. A folga de 60 ms é para uma
   pausa quase em cima da barra não voltar um compasso inteiro. */
export function entrada(p, marca, D) {
  const b = marca + Math.floor((p - marca + 60) / D) * D;
  return b < 0 ? { de: p, ate: b + D } : { de: b, ate: b };
}
