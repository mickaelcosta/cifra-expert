// Repetições do Roteiro da letra (A, B, C…): funções puras, sem tela, testadas em tests/unit/repeticoes.test.mjs.
// Cada repetição guardada é { a: 'L<n>', b: 'L<n>', n, dentro?, depois? }: primeira linha, última linha, quantas vezes o
// trecho toca, as repetições de dentro dela (tocam inteiras a cada volta) e as que vêm depois dela (quando ela termina, a
// música volta para esses trechos e então segue de onde estava). Uma lista sem `dentro`/`depois` é o formato anterior.

export const MAX_VEZES = 12;
const num = id => +String(id).slice(1);

/* A, B, … Z, A2, B2… pela posição na lista */
export const letraDe = i => String.fromCharCode(65 + i % 26) + (i >= 26 ? Math.floor(i / 26) + 1 : '');

/* ordem na música: quem começa antes vem antes; começando juntas, a mais curta primeiro */
export const emOrdem = reps => [...reps].sort((x, y) => num(x.a) - num(y.a) || num(x.b) - num(y.b));

/* Antes a repetição ficava espalhada nas linhas ({ repStart }, { repEnd, times }). Passa para a lista `reps`,
   mantendo a ordem tocada: sem início marcado, o trecho começava depois do fim anterior (ou na 1ª linha).
   Encaixar de novo cada uma monta a árvore de quem ainda tem a lista simples, e não muda a árvore já montada. */
export function migrar(ledits) {
  const out = {}, reps = Array.isArray(ledits?.reps) ? [...ledits.reps] : [], arvore = [];
  let ini = 0;
  for (const id of Object.keys(ledits || {}).filter(k => /^L\d+$/.test(k)).sort((x, y) => num(x) - num(y))) {
    const { repStart, repEnd, times, ...resto } = ledits[id];
    if (repStart) ini = num(id);
    if (repEnd) { reps.push({ a: 'L' + ini, b: id, n: times || 2 }); ini = num(id) + 1; }
    if (Object.keys(resto).length) out[id] = resto;
  }
  emOrdem(reps).forEach(r => encaixar(arvore, r));
  if (reps.length) out.reps = limpar(arvore);
  return out;
}

/* ---------- Árvore ---------- */
const cabe = (fora, x) => num(fora.a) <= num(x.a) && num(fora.b) >= num(x.b);
export const mesmoTrecho = (x, y) => num(x.a) === num(y.a) && num(x.b) === num(y.b);
const ordenar = lista => lista.splice(0, lista.length, ...emOrdem(lista));
/* listas vazias não são guardadas */
export function limpar(lista) {
  for (const r of lista) for (const k of ['dentro', 'depois']) if (r[k]) { if (r[k].length) limpar(r[k]); else delete r[k]; }
  return lista;
}
/* todas em ordem de leitura, com o lugar de cada uma: [{ no, pai, modo: 'dentro' | 'depois', nivel }] (pai null: na raiz) */
export function planas(lista, pai = null, modo = 'dentro', nivel = 0) {
  return (lista || []).flatMap(no => [{ no, pai, modo, nivel }, ...planas(no.dentro, no, 'dentro', nivel + 1), ...planas(no.depois, no, 'depois', nivel)]);
}
const lugarDe = (reps, no) => planas(reps).find(x => x.no === no);
const listaDe = (reps, { pai, modo }) => pai ? (pai[modo] ||= []) : reps;

/* põe a repetição na lista pelo trecho: entra em quem a contém e recebe as que ela contém. Trecho igual a um que já está
   ali não repete em dobro: só passa adiante o que tinha dentro e depois. */
export function encaixar(lista, no) {
  const igual = lista.find(x => mesmoTrecho(x, no));
  if (igual) {
    (no.dentro || []).forEach(x => encaixar(igual.dentro ||= [], x));
    if (no.depois) (igual.depois ||= []).push(...no.depois);
    return;
  }
  const fora = lista.find(x => cabe(x, no));
  if (fora) return encaixar(fora.dentro ||= [], no);
  const filhas = lista.filter(x => cabe(no, x));
  for (const x of filhas) { lista.splice(lista.indexOf(x), 1); encaixar(no.dentro ||= [], x); }
  lista.push(no); ordenar(lista);
}
/* põe `no` ao lado de `viz`; se não couber no trecho de quem está em volta, sobe até caber */
function aoLado(reps, viz, no) {
  const l = lugarDe(reps, viz), lista = listaDe(reps, l);
  if (l.modo === 'depois') lista.splice(lista.indexOf(viz) + 1, 0, no);
  else if (!l.pai || cabe(l.pai, no)) encaixar(lista, no);
  else aoLado(reps, l.pai, no);
}
/* as que tocam no mesmo passeio pelas linhas: a raiz e o que há dentro, ou uma "depois" e o que há dentro dela */
function mesmoPasseio(reps, no) {
  let l = lugarDe(reps, no), topo = no;
  while (l.pai && l.modo === 'dentro') { topo = l.pai; l = lugarDe(reps, topo); }
  const desce = lista => (lista || []).flatMap(x => [x, ...desce(x.dentro)]);
  return l.modo === 'depois' ? [topo, ...desce(topo.dentro)] : desce(reps);
}

/* cria uma repetição de 2 vezes. Se o trecho já repete e há outra repetição mais adiante, a nova fica depois dela, 1 vez
   ('depois'); se não há, não cria nada ('igual') */
export function criar(reps, a, b) {
  const no = { a, b, n: 2 }, desce = lista => (lista || []).flatMap(x => [x, ...desce(x.dentro)]);
  if (!desce(reps).some(x => mesmoTrecho(x, no))) { encaixar(reps, no); limpar(reps); return 'criada'; }
  const ultima = reps.at(-1);
  if (mesmoTrecho(ultima, no)) return 'igual';
  (ultima.depois ||= []).push({ a, b, n: 1 });
  return 'depois';
}
/* apaga só esta: as de dentro ficam no lugar dela, e as que vinham depois também */
export function apagar(reps, no) {
  const l = lugarDe(reps, no), lista = listaDe(reps, l), i = lista.indexOf(no);
  const soltas = [...(no.dentro || []), ...(no.depois || [])];
  lista.splice(i, 1);
  if (l.modo === 'depois') lista.splice(i, 0, ...soltas);
  /* sem a repetição que as chamava, as "depois" viram repetições comuns, que precisam de 2 vezes para repetir */
  else for (const x of soltas) {
    x.n = Math.max(2, x.n);
    if (!l.pai || cabe(l.pai, x)) encaixar(lista, x); else aoLado(reps, l.pai, x);
  }
  limpar(reps);
}
/* muda o trecho sem mexer nas linhas nem nas vezes das outras: a que não cabe mais sai para o lado, a que passou a caber
   entra. Devolve false (e não muda nada) se já houver uma igual tocando no mesmo passeio. */
export function mudarTrecho(reps, no, a, b) {
  if (mesmoPasseio(reps, no).some(x => x !== no && mesmoTrecho(x, { a, b }))) return false;
  const l = lugarDe(reps, no);
  no.a = a; no.b = b;
  const saem = (no.dentro || []).filter(x => !cabe(no, x));
  if (saem.length) no.dentro = no.dentro.filter(x => cabe(no, x));
  if (l.modo === 'dentro') {
    const lista = listaDe(reps, l);
    lista.splice(lista.indexOf(no), 1);
    if (!l.pai || cabe(l.pai, no)) encaixar(lista, no); else aoLado(reps, l.pai, no);
  }
  saem.forEach(x => aoLado(reps, no, x));
  limpar(reps);
  return true;
}
/* lugares possíveis para uma repetição: [{ modo, alvo, atual }]; alvo null é a raiz. "Dentro" só de quem a contém mais de
   perto; "depois" só de quem termina na última linha dela ou adiante (antes disso o trecho ainda nem tocou). */
export function lugares(reps, no) {
  const l = lugarDe(reps, no), minhas = new Set([no, ...planas(no.dentro).map(x => x.no), ...planas(no.depois).map(x => x.no)]);
  const livre = lista => !(lista || []).some(x => !minhas.has(x) && cabe(x, no));
  const outras = planas(reps).map(x => x.no).filter(x => !minhas.has(x));
  const out = [
    ...(livre(reps) ? [{ modo: 'dentro', alvo: null }] : []),
    ...outras.filter(x => cabe(x, no) && !mesmoTrecho(x, no) && livre(x.dentro)).map(alvo => ({ modo: 'dentro', alvo })),
    ...outras.filter(x => num(x.b) >= num(no.b)).map(alvo => ({ modo: 'depois', alvo }))
  ];
  if (!out.some(x => x.modo === l.modo && x.alvo === l.pai)) out.push({ modo: l.modo, alvo: l.pai });
  return out.map(x => ({ ...x, atual: x.modo === l.modo && x.alvo === l.pai }));
}
/* leva a repetição, com o que há dentro e depois dela, para outro lugar da árvore */
export function mover(reps, no, modo, alvo) {
  const lista = listaDe(reps, lugarDe(reps, no));
  lista.splice(lista.indexOf(no), 1);
  if (modo === 'depois') (alvo.depois ||= []).push(no);
  else { no.n = Math.max(2, no.n); encaixar(alvo ? (alvo.dentro ||= []) : reps, no); }
  limpar(reps);
}

/* ---------- Ordem tocada ---------- */
const LIMITE = 20000;
/* linhas de `de` até a última, com as repetições desdobradas e sem olhar pulo nem fim. Começar no meio de um trecho (pulo)
   conta como a primeira volta dele. Se duas só se cruzam (A 3–8, B 5–12), a B começa a contar de onde a A parou, e as
   voltas dela não refazem a A, porque o começo da A ficou de fora. */
function desdobrar(total, reps, de) {
  const seq = [];
  const ate = (i, b) => { for (; i <= b && seq.length < LIMITE; i++) seq.push(i); };
  const passeio = (lista, a, b) => {
    let pos = a;
    for (const r of lista) {
      if (r.b < pos) continue; /* o pulo caiu adiante dela: nem ela nem as que vêm depois dela tocam */
      ate(pos, r.a - 1);
      tocar(r, Math.max(pos, r.a));
      pos = r.b + 1;
    }
    ate(pos, b);
  };
  const tocar = (r, inicio) => {
    for (let v = 0; v < r.n && seq.length < LIMITE; v++) passeio(r.dentro, v ? r.a : inicio, r.b);
    for (const d of r.depois) if (seq.length < LIMITE) tocar(d, d.a);
  };
  passeio(reps, de, total - 1);
  return seq;
}
/* Índices das linhas na ordem tocada. U: linhas { ignore, jump, fine }; reps: a árvore guardada; ini e fim: do id guardado para o índice em U
   (as linhas de diagramas de acordes têm id, mas não estão em U).
   Pulo e fim esperam as repetições que terminam na linha deles; um pulo recomeça a contagem de todas. */
export function ordemTocada(U, reps, ini = num, fim = num) {
  /* repetição de linha que não existe (outro PDF com o mesmo nome) fica de fora; as de dentro dela que existem, não */
  const validas = lista => (lista || []).flatMap(r => {
    const a = ini(r.a), b = fim(r.b), dentro = validas(r.dentro), depois = validas(r.depois);
    return a >= 0 && b >= a && b < U.length ? [{ a, b, n: r.n, dentro, depois }] : dentro;
  });
  const arvore = validas(reps), order = [], pulou = new Set(), temPulo = U.some(u => u.jump && !u.ignore);
  let de = 0;
  trecho: while (true) {
    const seq = desdobrar(U.length, arvore, de), espera = new Set();
    for (let k = 0; k < seq.length; k++) {
      const i = seq[k], u = U[i], prox = k + 1 < seq.length ? seq[k + 1] : Infinity;
      if (!u.ignore) {
        order.push(i);
        if (order.length >= LIMITE) return order;
        /* "Fim" vale depois de um pulo (como o Fine da partitura); sem nenhum pulo no roteiro, vale direto,
           mas só depois de cumprir as repetições que terminam nesta linha */
        if (u.fine && pulou.size) return order;
        if ((u.fine && !temPulo) || (u.jump && !pulou.has(i) && U[u.jump - 1])) espera.add(i);
      }
      /* se a próxima linha tocada não passa desta, ainda há repetição por cumprir */
      const pronta = [...espera].sort((x, y) => x - y).find(x => prox > x);
      if (pronta === undefined) continue;
      if (!temPulo) return order;
      pulou.add(pronta); de = U[pronta].jump - 1;
      continue trecho;
    }
    return order;
  }
}

/* ---------- Tempo das voltas ---------- */
const APERTADA = 0.4, FOLGADA = 0.6;
/* A letra sincronizada pode ter menos voltas do que o Roteiro pede. As linhas dessas voltas ficavam espremidas entre dois
   versos seguidos, passavam num piscar, e a repetição parecia não acontecer. Aqui a ordem do Roteiro vale mais: onde uma
   linha repetida passaria rápido demais (menos de APERTADA do tempo normal de um verso), saem os pontos vizinhos da letra
   até cada linha ter pelo menos FOLGADA desse tempo. O resto continua seguindo a letra.
   lyr: [{ t, pf }] com pf = posição na ordem tocada; K: linhas na ordem; repete(k): a linha dali toca mais de uma vez. */
export function darTempo(lyr, K, dur, repete) {
  const versos = [];
  for (let i = 1; i < lyr.length; i++) if (lyr[i].pf - lyr[i - 1].pf === 1) versos.push(lyr[i].t - lyr[i - 1].t);
  if (!versos.length) return lyr;
  const normal = versos.sort((a, b) => a - b)[versos.length >> 1];
  /* o começo e o fim da música ficam; só pontos da letra podem sair */
  const p = [{ t: 0, pf: 0, fixo: 1 }, ...lyr, { t: dur, pf: K, fixo: 1 }];
  const ritmo = i => (p[i].t - p[i - 1].t) / Math.max(1, p[i].pf - p[i - 1].pf); /* do trecho que termina em p[i] */
  const temRepetida = i => { for (let k = p[i - 1].pf + 1; k < p[i].pf; k++) if (repete(k)) return true; return false; };
  for (let i = 1; i < p.length; i++) {
    if (ritmo(i) >= APERTADA * normal || !temRepetida(i)) continue;
    while (ritmo(i) < FOLGADA * normal) {
      const antes = p[i - 1].fixo ? -1 : ritmo(i - 1), depois = p[i].fixo ? -1 : ritmo(i + 1);
      if (antes < 0 && depois < 0) break;
      /* sai o ponto do lado que tem mais tempo para ceder */
      if (depois >= antes) p.splice(i, 1); else p.splice(--i, 1);
    }
  }
  return p.filter(x => !x.fixo);
}
