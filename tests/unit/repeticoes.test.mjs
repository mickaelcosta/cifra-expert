// Repetições do Roteiro da letra: migração do formato antigo e ordem tocada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { letraDe, emOrdem, migrar, ordemTocada } from '../../js/repeticoes.js';

const linhas = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ ignore: false, jump: 0, fine: false, ...extra[i + 1] }));
/* linhas contadas a partir de 1, como na tela */
const ordem = (n, reps, extra) => ordemTocada(linhas(n, extra), reps.map(([a, b, v]) => ({ a: a - 1, b: b - 1, n: v }))).map(i => i + 1).join(' ');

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
  assert.ok(ordemTocada(linhas(8), Array.from({ length: 8 }, (_, i) => ({ a: i, b: 7, n: 12 }))).length <= 20000);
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
