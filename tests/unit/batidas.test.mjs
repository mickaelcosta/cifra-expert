import test from 'node:test';
import assert from 'node:assert/strict';
import { cliquesDe, forca } from '../../js/batidas.js';

const compasso = sig => { const c = cliquesDe(sig); return Array.from({ length: c.n }, (_, i) => forca(i, c)).join(''); };

test('cada fórmula conta a figura de baixo, com o tempo forte no 1', () => {
  assert.equal(compasso('2/4'), '20');
  assert.equal(compasso('3/4'), '200');
  assert.equal(compasso('4/4'), '2000');
  assert.equal(compasso('3/8'), '200');
  assert.equal(compasso('6/8'), '200100');
  assert.equal(compasso('12/8'), '200100100100');
  assert.equal(compasso(''), '2000');
  assert.deepEqual([cliquesDe('2/2').barra, cliquesDe('6/8').barra, cliquesDe('7/8').barra], [4, 3, 3.5]);
});
test('na contagem (cliques negativos) o acento também cai no 1', () => {
  const c = cliquesDe('4/4');
  assert.deepEqual([-4, -3, -2, -1].map(i => forca(i, c)), [2, 0, 0, 0]);
});
