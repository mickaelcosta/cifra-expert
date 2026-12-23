// Testes unitários dos nomes de acordes (js/acordes.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehAcorde, lerAcorde, arrumarAcorde } from '../../js/acordes.js';

test('reconhece os jeitos de escrever acordes', () => {
  for (const a of ['C', 'Bbm', 'F#m7(b5)', 'C7M', 'Cmaj7', 'C7(9/13)', 'C7/9+', 'C6/9', 'CSUS', 'C7sus4', 'Bb°', 'Cdim7', 'Cø', 'D9/F#', 'Bm7(5-)', 'Dadd9', 'G7(#11)']) assert.ok(ehAcorde(a), a);
  for (const a of ['', 'Do', 'Casa', 'Em casa', 'H7', 'Intro', 'Amor', 'Fade', 'Coda', '7M']) assert.ok(!ehAcorde(a), a);
});
test('separa nota, tipo e baixo, e arruma só a grafia', () => {
  assert.deepEqual(lerAcorde('C#m7(b5)/G'), { nota: 'C#', tipo: 'm7(b5)', baixo: 'G' });
  assert.equal(arrumarAcorde('CSUS'), 'Csus');
  assert.equal(arrumarAcorde('Gº'), 'G°');
  assert.equal(arrumarAcorde('B♭7'), 'Bb7');
  assert.equal(arrumarAcorde('Casa'), null);
});
