// Repetições do Roteiro da letra: migração do formato antigo e ordem tocada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { letraDe, emOrdem, migrar, ordemTocada, planas, criar, apagar, mudarTrecho, lugares, mover, darTempo } from '../../js/repeticoes.js';

const linhas = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ ignore: false, jump: 0, fine: false, ...extra[i + 1] }));
/* linhas contadas a partir de 1, como na tela */
const L = n => 'L' + (n - 1);
const tocada = (n, arvore, extra) => ordemTocada(linhas(n, extra), arvore).map(i => i + 1).join(' ');
const ordem = (n, reps, extra) => tocada(n, migrar({ reps: reps.map(([a, b, v]) => ({ a: L(a), b: L(b), n: v })) }).reps, extra);
/* a árvore em texto: "1-8x2(2-3x3)>4-5x1" é 4 a 5 depois de 1 a 8, que tem 2 a 3 dentro */
const ver = l => (l || []).map(r => `${+r.a.slice(1) + 1}-${+r.b.slice(1) + 1}x${r.n}${r.dentro ? '(' + ver(r.dentro) + ')' : ''}${r.depois ? '>' + ver(r.depois) : ''}`).join(' ');
const montar = (...ts) => { const reps = []; ts.forEach(([a, b]) => criar(reps, L(a), L(b))); return reps; };
const qual = (reps, a, b) => planas(reps).map(x => x.no).find(x => x.a === L(a) && x.b === L(b));

test('letras das repetições', () => {
  assert.deepEqual([0, 1, 25, 26].map(letraDe), ['A', 'B', 'Z', 'A2']);
});

test('várias repetições, cada uma com a sua quantidade', () => {
  assert.equal(ordem(7, []), '1 2 3 4 5 6 7');
  assert.equal(ordem(7, [[2, 3, 2], [5, 6, 3]]), '1 2 3 2 3 4 5 6 5 6 5 6 7');
  assert.equal(ordem(3, [[2, 2, 3]]), '1 2 2 2 3');
});

test('uma dentro da outra, e duas que terminam na mesma linha', () => {
  assert.equal(ordem(5, [[1, 4, 2], [2, 3, 2]]), '1 2 3 2 3 4 1 2 3 2 3 4 5');
  assert.equal(ordem(4, [[1, 3, 2], [3, 3, 2]]), '1 2 3 3 1 2 3 3 4');
});

test('duas que só se cruzam não se refazem', () => {
  assert.equal(ordem(6, [[1, 3, 2], [3, 5, 2]]), '1 2 3 1 2 3 4 5 3 4 5 6');
});

test('com linha ignorada, pulo e fim', () => {
  assert.equal(ordem(4, [[2, 3, 2]], { 3: { ignore: true } }), '1 2 2 4');
  assert.equal(ordem(5, [[1, 2, 2]], { 4: { jump: 1 }, 2: { fine: true } }), '1 2 1 2 3 4 1 2');
  assert.equal(ordem(5, [[2, 3, 3]], { 3: { fine: true } }), '1 2 3 2 3 2 3');
});

test('muitas repetições encaixadas não travam', () => {
  assert.ok(ordemTocada(linhas(8), migrar({ reps: Array.from({ length: 8 }, (_, i) => ({ a: 'L' + i, b: 'L7', n: 12 })) }).reps).length <= 20000);
});

test('migrar: o formato antigo vira a lista, sem mudar os outros ajustes', () => {
  assert.deepEqual(migrar({ L10: { repEnd: true, times: 3 }, L2: { repStart: true }, L4: { repEnd: true, ignore: true }, L12: { jump: 3 } }), {
    L4: { ignore: true }, L12: { jump: 3 }, reps: [{ a: 'L2', b: 'L4', n: 2 }, { a: 'L5', b: 'L10', n: 3 }]
  });
  const novo = { L1: { fine: true }, reps: [{ a: 'L0', b: 'L1', n: 2 }] };
  assert.deepEqual(migrar(novo), novo);
  assert.deepEqual(migrar({}), {});
  assert.deepEqual(migrar({ L3: { repStart: true } }), {});
});

test('emOrdem: pela primeira linha', () => {
  assert.deepEqual(emOrdem([{ a: 'L10', b: 'L11' }, { a: 'L2', b: 'L9' }, { a: 'L2', b: 'L3' }]).map(r => r.a + r.b), ['L2L3', 'L2L9', 'L10L11']);
});

test('árvore: A 2x com B 3x dentro, e C depois', () => {
  const reps = montar([1, 4], [2, 3], [5, 6]);
  qual(reps, 2, 3).n = 3;
  assert.equal(ver(reps), '1-4x2(2-3x3) 5-6x2');
  assert.equal(tocada(7, reps), '1 2 3 2 3 2 3 4 1 2 3 2 3 2 3 4 5 6 5 6 7');
  /* a de fora criada por último recebe as que já existiam */
  assert.equal(ver(montar([2, 3], [5, 6], [1, 4])), '1-4x2(2-3x2) 5-6x2');
});

test('depois: volta a um trecho já tocado e segue de onde estava', () => {
  const reps = montar([1, 4], [2, 3]), b = qual(reps, 2, 3);
  mover(reps, b, 'depois', qual(reps, 1, 4));
  assert.equal(ver(reps), '1-4x2>2-3x2');
  assert.equal(tocada(5, reps), '1 2 3 4 1 2 3 4 2 3 2 3 5');
  b.n = 1;
  assert.equal(tocada(5, reps), '1 2 3 4 1 2 3 4 2 3 5');
  /* o fim e o pulo na última linha esperam a que vem depois */
  assert.equal(tocada(5, reps, { 4: { fine: true } }), '1 2 3 4 1 2 3 4 2 3');
  assert.equal(tocada(5, reps, { 4: { jump: 5 } }), '1 2 3 4 1 2 3 4 2 3 5');
  /* de volta para dentro, precisa de 2 vezes para repetir */
  mover(reps, b, 'dentro', null);
  assert.equal(ver(reps), '1-4x2(2-3x2)');
});

test('criar um trecho que já repete: depois da última, ou nada se ele já é a última', () => {
  const reps = montar([1, 2], [4, 5]);
  assert.equal(criar(reps, L(4), L(5)), 'igual');
  assert.equal(criar(reps, L(1), L(2)), 'depois');
  assert.equal(ver(reps), '1-2x2 4-5x2>1-2x1');
  assert.equal(tocada(6, reps), '1 2 1 2 3 4 5 4 5 1 2 6');
});

test('mudar ou apagar uma não muda o trecho nem as vezes das outras', () => {
  const reps = montar([1, 6], [2, 3], [5, 6], [8, 9]);
  qual(reps, 5, 6).n = 4;
  assert.ok(mudarTrecho(reps, qual(reps, 1, 6), L(1), L(4)));
  assert.equal(ver(reps), '1-4x2(2-3x2) 5-6x4 8-9x2');
  assert.ok(mudarTrecho(reps, qual(reps, 1, 4), L(1), L(9)));
  assert.equal(ver(reps), '1-9x2(2-3x2 5-6x4 8-9x2)');
  assert.equal(mudarTrecho(reps, qual(reps, 2, 3), L(5), L(6)), false);
  apagar(reps, qual(reps, 1, 9));
  assert.equal(ver(reps), '2-3x2 5-6x4 8-9x2');
  /* sem a que a chamava, a "depois" vira comum */
  mover(reps, qual(reps, 2, 3), 'depois', qual(reps, 5, 6));
  apagar(reps, qual(reps, 5, 6));
  assert.equal(ver(reps), '2-3x2 8-9x2');
});

test('lugares: dentro de quem contém mais de perto, depois de quem já passou por ela', () => {
  const reps = montar([1, 8], [2, 5], [3, 4], [6, 7]), no = qual(reps, 3, 4);
  const nome = o => o.modo + ' ' + (o.alvo ? ver([{ ...o.alvo, dentro: null, depois: null }]) : 'raiz') + (o.atual ? ' *' : '');
  assert.deepEqual(lugares(reps, no).map(nome), ['dentro 2-5x2 *', 'depois 1-8x2', 'depois 2-5x2', 'depois 6-7x2']);
  mover(reps, no, 'depois', qual(reps, 6, 7));
  assert.equal(lugares(reps, no).map(nome).at(-1), 'depois 6-7x2 *');
  const so = montar([1, 2]);
  assert.deepEqual(lugares(so, so[0]).map(nome), ['dentro raiz *']);
});

test('a árvore guardada volta igual', () => {
  const reps = montar([1, 6], [2, 3], [8, 9]);
  mover(reps, qual(reps, 2, 3), 'depois', qual(reps, 8, 9));
  assert.deepEqual(migrar(JSON.parse(JSON.stringify({ reps }))).reps, reps);
});

/* segundos que cada linha tocada fica na tela, pelos pontos da letra (um por linha cantada) */
const porLinha = (pts, K, dur) => {
  const p = [{ t: 0, pf: 0 }, ...pts, { t: dur, pf: K }], out = [];
  for (let i = 1; i < p.length; i++) for (let k = p[i - 1].pf; k < p[i].pf; k++) out.push((p[i].t - p[i - 1].t) / (p[i].pf - p[i - 1].pf));
  return out;
};
test('darTempo: a volta que a letra sincronizada não tem também aparece', () => {
  /* linhas 1 a 10, com 3 a 5 duas vezes: 1 2 3 4 5 3 4 5 6 7 8 9 10. A letra só tem uma volta, de 4 em 4 s */
  const lyr = [0, 1, 2, 3, 4, 8, 9, 10, 11, 12].map((pf, i) => ({ t: i * 4000, pf })), repete = k => k >= 2 && k <= 7;
  assert.ok(Math.min(...porLinha(lyr, 13, 40000)) <= 1000);
  const novo = darTempo(lyr, 13, 40000, repete);
  assert.ok(Math.min(...porLinha(novo, 13, 40000)) >= 2400);
  /* longe da repetição a letra continua valendo */
  assert.deepEqual(novo[1], lyr[1]);
  assert.deepEqual(novo.at(-1), lyr.at(-1));
});
test('darTempo: não mexe na letra que casa com o Roteiro nem fora das repetições', () => {
  const casa = Array.from({ length: 10 }, (_, i) => ({ t: 9000 + i * 4000, pf: i + 2 }));
  assert.deepEqual(darTempo(casa, 12, 60000, () => true), casa);
  const pulada = [0, 1, 2, 3, 8, 9].map((pf, i) => ({ t: i * 4000, pf }));
  assert.deepEqual(darTempo(pulada, 10, 24000, () => false), pulada);
  assert.deepEqual(darTempo([], 10, 24000, () => true), []);
});
