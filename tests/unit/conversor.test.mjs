// Testes unitários do conversor de PDF para texto (js/conversor.js), com cifras inventadas: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converter } from '../../js/conversor.js';
import { escreverChordPro } from '../../js/chordpro.js';

const paginas = [{ w: 600, h: 800 }];
/* linha em fonte de largura fixa (6 pontos por letra), como nas cifras com letra impressas de sites */
const linha = (y, s, f = 'mono', h = 10) => ({ pi: 0, x: 50, y, h, w: s.length * 6 * h / 10, s, f });

test('cifra com letra: cada acorde cai na sílaba que está embaixo dele', () => {
  const versos = [];
  for (let i = 0; i < 6; i++) versos.push(linha(150 + i * 40, 'C       G7', 'negrito'), linha(162 + i * 40, 'Abro a janela devagar'));
  const r = converter({ paginas, itens: [linha(60, 'Minha Musica', 'titulo', 20), linha(85, 'Fulano', 'titulo', 14), ...versos, linha(400, '[Refrão]'), linha(415, 'Am  F7  (2x)', 'negrito')], compassos: null, tom: 'C', nome: 'x' });
  assert.equal(r.tipo, 'letra');
  const t = escreverChordPro(r.modelo);
  assert.match(t, /\{title: Minha Musica\}\n\{artist: Fulano\}\n\{key: C\}/);
  assert.match(t, /\[C\]Abro a j\[G7\]anela devagar/);
  assert.match(t, /\{comment: Refrão\}\n\[Am\] {2}\[F7\] {2}\(2x\)/);
});

test('os desenhos dos acordes no fim não entram no texto nem viram acordes da página', () => {
  const v = [];
  /* fonte comum (letras com larguras diferentes) e desenhos no mesmo tamanho do texto */
  for (let i = 0; i < 6; i++) v.push({ ...linha(150 + i * 40, 'C       G7', 'arial'), w: 50 }, { ...linha(162 + i * 40, 'Abro a janela devagar', 'arial'), w: 100 });
  const d = (x, y, s) => ({ pi: 0, x, y, h: 10, w: s.length * 6, s, f: 'arial' });
  const r = converter({ paginas, itens: [...v, d(60, 500, 'Am'), d(160, 500, 'E7'), d(58, 520, '1'), d(158, 520, '1'), d(52, 532, '2'), d(168, 532, '2')], compassos: null });
  assert.equal(r.pontos.length, 12);
  assert.doesNotMatch(escreverChordPro(r.modelo), /Am|E7|^\s*1/m);
});

/* uma pauta com 4 compassos de 100 pontos */
const comp = (i, m = {}) => ({ id: '0.' + Math.floor(i / 4) + '.' + i % 4, pi: 0, sys: Math.floor(i / 4), fx0: (100 + i % 4 * 100) / 600, fx1: (200 + i % 4 * 100) / 600, fy0: (200 + Math.floor(i / 4) * 80) / 800, fy1: (224 + Math.floor(i / 4) * 80) / 800, ...m });
const ac = (i, s, dx = 40, m = {}) => ({ pi: 0, x: 100 + i % 4 * 100 + dx, y: 218 + Math.floor(i / 4) * 80, h: 14, w: s.length * 7, s, f: 'times', ...m });

test('grade: acordes nos compassos, repetição, casas, textos e pedaços do mesmo acorde', () => {
  const r = converter({ paginas, nome: 'Grade', compassos: [comp(0, { repStart: true }), comp(1), comp(2), comp(3), comp(4, { volta: '1', repEnd: true }), comp(5, { volta: '2' }), comp(6), comp(7)],
    itens: [ac(0, 'Dm7'), ac(1, 'Bbm'), ac(2, 'C', 10), ac(2, 'G7', 55), ac(3, 'F'), { ...ac(3, '7', 47), h: 9, y: 213, w: 5 }, ac(4, 'Em7(b5)', 20), ac(5, 'A7'), { ...ac(6, '%'), igual: true }, ac(7, 'C'),
      { pi: 0, x: 102, y: 190, h: 10, w: 30, s: 'Canto', f: 'texto' }] });
  assert.equal(r.tipo, 'grade'); assert.deepEqual(r.avisos, []);
  assert.match(escreverChordPro(r.modelo), /Canto \|: Dm7 \| Bbm \| C G7 \| F7 \|\n\|1 Em7\(b5\) :\|2 A7 \| % \| C \|\./);
});
test('cifra escaneada: vale o acorde lido da imagem, e a letra solta do OCR não vira acorde', () => {
  const r = converter({ paginas, imagem: true, nome: 'NOME DA MÚSICA - ARTISTA cópia', compassos: [0, 1, 2, 3].map(i => comp(i)),
    itens: [...['C', 'A7', 'Dm', 'G7'].map((s, i) => ac(i, s, 40, { f: 'lido' })), ac(1, 'E', 80, { f: '', texto: true, y: 190 })] });
  const t = escreverChordPro(r.modelo);
  assert.match(t, /\{title: NOME DA MÚSICA\}\n\{artist: ARTISTA\}/);
  assert.match(t, /\| C \| A7 \| Dm \| G7 \|\./);
});
test('sinais desenhados: o levantado é da extensão, o grande é da nota', () => {
  const s = (i, s, dx, y, h, w = 5) => ({ ...ac(i, s, dx), y, h, w, f: 'desenho', sinal: true });
  const r = converter({ paginas, nome: 'x', compassos: [0, 1, 2, 3].map(i => comp(i)), itens: [
    ac(0, 'F'), s(0, '#', 47, 220, 15), { ...ac(0, '7', 53), h: 9, y: 212, w: 5 },
    ac(1, 'G'), s(1, '#', 48, 211, 8, 3), { ...ac(1, '11', 52), h: 9, y: 211, w: 9 }, { ...ac(1, '7', 53), h: 9, y: 221, w: 5 },
    ac(2, 'B'), s(2, '°', 48, 214, 5), ac(3, 'E7')] });
  assert.deepEqual(r.mapa.map(c => c.acs.join(' ')), ['F#7', 'G7(#11)', 'B°', 'E7']);
});
test('sem acordes: tipo vazio, para o app oferecer a edição à mão', () => {
  assert.equal(converter({ paginas, itens: [linha(100, 'Uma carta sem acorde nenhum')], compassos: null, nome: 'x' }).tipo, '');
});

test('grade: o andamento escrito com o desenho da nota não deixa "( = 80)" no nome do trecho', () => {
  const nome = (s, x = 102) => converter({ paginas, nome: 'Grade', compassos: [comp(0), comp(1)], itens: [{ pi: 0, x: 250, y: 60, h: 20, w: 120, s: 'Minha Musica', f: 'texto' }, ac(0, 'Dm7'), ac(1, 'G7'), { pi: 0, x, y: 190, h: 10, w: 60, s, f: 'texto' }] });
  assert.match(escreverChordPro(nome('Choro ( = 80)').modelo), /^Choro \| Dm7/m);
  assert.doesNotMatch(escreverChordPro(nome('= 80').modelo), /= 80/);
});
