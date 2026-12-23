// Testes unitários da leitura de acordes de imagem (js/leitor.js) e dos sinais desenhados (js/desenhos.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerAcordesDaImagem } from '../../js/leitor.js';
import { pagina } from '../grade-em-imagem.mjs';
import { figurinhas, sinaisDesenhados } from '../../js/desenhos.js';

test('lê os acordes de uma grade em imagem, com as linhas da pauta atrás', async () => {
  const { img, cs } = pagina([['GC'], ['GA', 'Gm', 'p7'], ['GF', 'p7'], ['GE', 'p7'], ['GG', 'p7'], ['GD', 'Gm'], ['GB', 'p7'], ['GC']]);
  const r = await lerAcordesDaImagem(img, cs);
  assert.deepEqual(cs.map(c => r.filter(g => g.x > c.x0 && g.x < c.x1).map(g => g.s).join(' ')), ['C', 'Am7', 'F7', 'E7', 'G7', 'Dm', 'B7', 'C']);
  assert.ok(r.jeito.v < 0.25);
});
test('pauta vazia não vira acorde', async () => {
  const { img, cs } = pagina([[], [], [], []]);
  assert.equal((await lerAcordesDaImagem(img, cs)).length, 0);
});

test('figurinhas: acha o lugar de cada desenho, também dos agrupados pelo pdf.js', () => {
  const OPS = { save: 1, restore: 2, transform: 3, paintImageMaskXObject: 4, paintImageMaskXObjectGroup: 5, paintImageMaskXObjectRepeat: 6, paintFormXObjectBegin: 7, paintFormXObjectEnd: 8 };
  const ops = { fnArray: [1, 3, 4, 2, 5, 6], argsArray: [null, [8, 0, 0, 24, 100, 700], [{}], null, [[{ transform: [4, 0, 0, 12, 50, 600] }]], [{}, 4, 0, 0, 12, [10, 500, 20, 500]]] };
  assert.deepEqual(figurinhas(ops, OPS, [1, 0, 0, -1, 0, 800]).map(f => [f.x, f.y, f.w, f.h]), [[100, 76, 8, 24], [50, 188, 4, 12], [10, 288, 4, 12], [20, 288, 4, 12]]);
});
test('sinais desenhados: sustenido, bemol, diminuto e %, só na linha dos acordes', () => {
  const W = 400, H = 200, d = new Uint8Array(W * H), risca = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) d[y * W + x] = 255; };
  risca(40, 78, 8, 27); /* # : tinta em todo lugar */
  risca(100, 76, 2, 24); risca(100, 88, 7, 12); /* b : haste e barriga */
  const figs = [{ x: 40, y: 78, w: 8, h: 27 }, { x: 100, y: 76, w: 7.4, h: 24 }, { x: 160, y: 84, w: 7.9, h: 8.2 }, { x: 220, y: 85, w: 15.4, h: 12.2 }, { x: 40, y: 20, w: 8, h: 27 }];
  const itens = ['F', 'B', 'G', 'C'].map((s, i) => ({ s, x: 22 + i * 60, y: 100, h: 24, w: 16 }));
  assert.deepEqual(sinaisDesenhados(figs, itens, { W, H, d }, 400).map(t => [t.s, t.x]), [['#', 40], ['b', 100], ['°', 160], ['%', 220]]);
});
