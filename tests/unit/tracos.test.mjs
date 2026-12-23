// Funções puras das anotações (js/tracos.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { lerAnotacoes, escreverAnotacoes, trocar, simplificar, codificar, decodificar, caminho, toca, daTela, paraTela, matriz, quebrar } from '../../js/tracos.js';

const traco = (i, d = [100, 100, 50, 0]) => ({ i, p: 0, k: 'c', c: 0, d });

test('lê o que foi guardado e joga fora o que veio estragado', () => {
  const bom = traco('a'), txt = { i: 'b', p: 1, k: 't', c: 3, x: 1, y: 2, z: 14, t: 'repetir 2x', g: 90 };
  const a = { v: [bom, txt], x: ['z'] };
  assert.deepEqual(lerAnotacoes(escreverAnotacoes(a)), a);
  const ruins = [null, 1, { ...bom, c: 9 }, { ...bom, d: [1] }, { ...bom, d: [1, 'x'] }, { ...bom, k: 'q' }, { ...txt, t: '' }, { ...txt, x: null }, { ...bom, p: -1 }];
  assert.deepEqual(lerAnotacoes(JSON.stringify({ v: [...ruins, bom], x: [1, 'z'] })), { v: [bom], x: ['z'] });
  for (const t of [null, '', 'estragado', '[]', '7']) assert.deepEqual(lerAnotacoes(t), { v: [], x: [] });
  assert.equal(escreverAnotacoes({ v: [], x: [] }), null);
});

test('o que sai é anotado como apagado; o que volta ganha outro id', () => {
  const a = { v: [traco('a'), traco('b')], x: [] }, sem = trocar(a, [a.v[0]]);
  assert.deepEqual(sem, { v: [traco('a')], x: ['b'] });
  const de = trocar(sem, a.v);
  assert.equal(de.v.length, 2);
  assert.equal(de.v[0].i, 'a');
  assert.notEqual(de.v[1].i, 'b');
  assert.deepEqual(de.v[1].d, a.v[1].d);
  assert.deepEqual(de.x, ['b']);
});

test('o traço guarda a forma com poucos pontos', () => {
  const reta = Array.from({ length: 200 }, (_, i) => [i, 10]), canto = [...reta, ...Array.from({ length: 100 }, (_, i) => [199, 10 + i])];
  assert.deepEqual(simplificar(reta), [[0, 10], [199, 10]]);
  assert.deepEqual(simplificar(canto), [[0, 10], [199, 10], [199, 109]]);
  const pts = [[1.23, 4.56], [100.04, 7], [0, 0]];
  assert.deepEqual(decodificar(codificar(pts)), [[1.2, 4.6], [100, 7], [0, 0]]);
  assert.equal(caminho([[1, 2]]), 'M1 2h.01');
  assert.equal(caminho([[0, 0], [10, 0], [20, 10]]), 'M0 0Q10 0 15 5L20 10');
});

test('a borracha pega o traço em qualquer ponto dele, não só nas pontas', () => {
  const a = traco('a', codificar([[0, 0], [100, 0]]));
  assert.equal(toca(a, 50, 4, 5), true);
  assert.equal(toca(a, 50, 9, 5), false);
  assert.equal(toca({ ...a, k: 'm' }, 50, 9, 5), true); /* o marca-texto é mais grosso */
  assert.equal(toca(traco('p', codificar([[5, 5]])), 6, 6, 3), true);
});

test('página girada: tela → página → tela, igual à matriz do desenho', () => {
  const w = 600, h = 800;
  for (const rot of [0, 90, 180, 270]) {
    const [x, y] = daTela(0.2, 0.7, rot, w, h), [fx, fy] = paraTela(x, y, rot, w, h);
    assert.ok(Math.abs(fx - 0.2) < 1e-9 && Math.abs(fy - 0.7) < 1e-9, 'giro ' + rot);
    const m = (matriz(rot, w, h).match(/-?\d+/g) || [1, 0, 0, 1, 0, 0]).map(Number), [W, H] = rot % 180 ? [h, w] : [w, h];
    assert.ok(Math.abs((m[0] * x + m[2] * y + m[4]) / W - 0.2) < 1e-9 && Math.abs((m[1] * x + m[3] * y + m[5]) / H - 0.7) < 1e-9, 'matriz ' + rot);
  }
});

test('texto comprido quebra entre palavras; as linhas da pessoa ficam', () => {
  assert.equal(quebrar('um dois tres quatro\nfim', 9, t => t.length), 'um dois\ntres\nquatro\nfim');
  assert.equal(quebrar('palavracomprida', 5, t => t.length), 'palavracomprida');
});
