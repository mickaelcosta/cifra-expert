// Testes unitários de js/linhas-de-diagrama.js (linhas que são só desenhos de acordes): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itensDeDiagrama } from '../../js/linhas-de-diagrama.js';

const it = (y, x, s, f = 'desenho', h = 10, pi = 0) => ({ pi, x, y, h, w: s.length * h * 0.55, s, f });
const verso = (y, f = 'mono') => [it(y, 50, 'C      G7', f), it(y + 14, 50, 'Abro a janela devagar', f)];
const achados = itens => { const s = itensDeDiagrama(itens); return itens.filter(t => s.has(t)).map(t => t.s); };
/* C, F com casa ao lado e G7; cada número embaixo do nome */
const BLOCO = [it(300, 60, 'C'), it(300, 135, 'F'), it(300, 205, 'G7'),
  it(318, 112, '4ª'), it(318, 128, '1', 'desenho', 7), it(318, 200, '1', 'desenho', 7), it(330, 52, '2', 'desenho', 7), it(330, 210, '2', 'desenho', 7), it(342, 128, '3', 'desenho', 7)];

test('nomes, dedos e casa são do desenho; a música fica', () => {
  assert.deepEqual(achados([...verso(100), ...verso(150), ...BLOCO]), BLOCO.map(t => t.s));
});
test('linha de desenhos com poucos números ou só com pestana (sem número nenhum)', () => {
  const resto = [it(420, 60, 'A'), it(420, 135, 'B'), it(540, 60, 'Gm'), it(580, 58, '1', 'desenho', 7)];
  assert.deepEqual(achados([...verso(100), ...BLOCO, ...resto]).slice(BLOCO.length), ['A', 'B', 'Gm', '1']);
});
test('desenho com a mesma letra da música: os acordes dos versos continuam', () => {
  const b = BLOCO.map(t => ({ ...t, f: 'mono' }));
  assert.deepEqual(achados([...verso(100), ...b, ...verso(500)]), b.map(t => t.s));
  assert.deepEqual(achados([...b, it(420, 60, 'A'), it(434, 50, 'Fim da tarde')]), b.map(t => t.s));
});
test('número que não é dedo: página, contagem, acordes sem desenho', () => {
  assert.deepEqual(achados([...verso(100), it(300, 50, 'C   F   G7', 'mono'), it(330, 500, '2')]), []);
  assert.deepEqual(achados([it(100, 50, 'C'), it(114, 50, '1 2 3 e 4'), it(200, 50, 'C'), it(220, 50, '1')]), []);
  assert.deepEqual(achados([it(100, 50, 'C'), it(114, 300, '1 2 3')]), []);
  assert.deepEqual(achados([it(780, 50, 'C'), it(40, 50, '1 2 3', 'desenho', 10, 1)]), []);
});
