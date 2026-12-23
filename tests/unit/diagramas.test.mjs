// Testes unitários do dicionário de acordes (js/diagramas.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notasDoAcorde, posicoes, dedilhar, INSTRUMENTOS } from '../../js/diagramas.js';

const notas = t => notasDoAcorde(t).notas.map(n => n.nota).join(' ');
const casas = (t, inst, i = 0) => posicoes(t, inst)[i].casas.map(c => c < 0 ? 'x' : c).join('');

test('notas de cada tipo, com o nome certo (Eb em Cm, D# em B)', () => {
  const esperado = { C: 'C E G', Cm: 'C Eb G', B: 'B D# F#', C7: 'C E G Bb', C7M: 'C E G B', Cmaj7: 'C E G B', 'C7+': 'C E G B', 'Cm(7M)': 'C Eb G B', C6: 'C E G A', 'C6/9': 'C E G A D',
    'F#m7(b5)': 'F# A C E', 'Bm7(5-)': 'B D F A', 'C#ø': 'C# E G B', 'C°': 'C Eb Gb A', 'Cdim7': 'C Eb Gb A', 'C5+': 'C E G#', 'C+': 'C E G#', C4: 'C F G', Csus4: 'C F G', 'C7(4)': 'C F G Bb', 'Cm7(11)': 'C Eb G Bb F',
    C9: 'C E G D', Cadd9: 'C E G D', C5: 'C G', 'C7(9)': 'C E G Bb D', 'C7/9-': 'C E G Bb Db', 'C7(b9)': 'C E G Bb Db', 'C7(#9)': 'C E G Bb D#', 'C7(#11)': 'C E G Bb F#', 'C7(b13)': 'C E G Bb Ab', 'C7(9/13)': 'C E G Bb D A',
    'C7+5': 'C E G# Bb', 'C7-9': 'C E G Bb Db', C13: 'C E G Bb A' };
  for (const [t, n] of Object.entries(esperado)) assert.equal(notas(t), n, t);
  assert.equal(notasDoAcorde('D/F#').baixo.nota, 'F#');
  assert.equal(notasDoAcorde('Janela'), null);
});
test('a primeira posição é a que os músicos usam', () => {
  const conhecidas = {
    violao: { C: 'x32010', D: 'xx0232', Dm: 'xx0231', E: '022100', Em: '022000', E7: '020100', F: '133211', Fm: '133111', G: '320003', G7: '320001', Gm: '355333', A: 'x02220', Am: 'x02210', A7: 'x02020', Am7: 'x02010',
      Bb: 'x13331', Bm: 'x24432', B7: 'x21202', 'F#m': '244222', 'D7(9)': 'x5455x', 'C/E': '032010', 'D/F#': '200232', 'Am/G': '302010' },
    violao7: { C: 'xx32010', G: 'x320003' },
    cavaquinho: { C: '2012', D: '0234', E: '2102', F: '3213', G: '0000', A: '2222', Am: '2212', C7: '2312', D7: '0214', G7: '0003', A7: '2225' },
    bandolim: { C: '0230', D: '2002', E: '1220', G: '0023', Am: '2230', Dm: '2001', E7: '1020' }
  };
  for (const [inst, v] of Object.entries(conhecidas)) for (const [t, c] of Object.entries(v)) assert.equal(casas(t, inst), c, t + ' ' + inst);
});
test('dedos e pestana', () => {
  assert.deepEqual(dedilhar([1, 3, 3, 2, 1, 1]), { dedos: [1, 3, 4, 2, 1, 1], pestana: { casa: 1, de: 0, ate: 5 } });
  assert.deepEqual(dedilhar([-1, 3, 2, 0, 1, 0]), { dedos: [0, 3, 2, 0, 1, 0], pestana: null });
  assert.equal(dedilhar([1, 2, 3, 4, 5, 6]), null);
});
test('todas as notas e tipos têm posição possível, com o baixo certo e só notas do acorde', () => {
  const tipos = ['', 'm', '7', 'm7', '7M', '6', 'm6', '7(9)', 'm7(9)', '7M(9)', '6/9', '7(b9)', '7(#9)', '7(#11)', '7(13)', '7(b13)', '7(9/13)', '4', '7(4)', '9', 'm7(b5)', '°', '5+', '5', 'm(7M)', '7M(#11)', 'm7(11)'];
  for (const inst of Object.keys(INSTRUMENTOS)) for (const n of ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const t of [...tipos, '/E', 'm/G', '7/Bb']) {
    const ac = notasDoAcorde(n + t), ps = posicoes(n + t, inst), I = INSTRUMENTOS[inst], de = `${n + t} ${inst}`;
    assert.ok(ps.length, de);
    const pode = new Set([...ac.notas.map(x => x.alt), ...(ac.baixo ? [ac.baixo.alt] : [])]);
    for (const p of ps) {
      const pres = p.casas.filter(c => c > 0), soam = p.notas.filter(x => x != null);
      assert.ok(!pres.length || Math.max(...pres) - Math.min(...pres) < I.abre, de + ' abre demais');
      assert.ok(Math.max(...p.dedos) <= 4 && p.casas.every((c, i) => (c > 0) === (p.dedos[i] > 0)), de + ' dedos');
      assert.ok(soam.every(x => pode.has(x)), de + ' nota estranha');
      if (I.baixo) assert.equal(soam[0], ac.baixo?.alt ?? ac.notas[0].alt, de + ' baixo');
      /* a terça e a sétima dizem qual é o acorde: não podem faltar */
      for (const x of ac.notas) if (/3$|7$/.test(x.g)) assert.ok(soam.includes(x.alt), de + ' sem ' + x.g);
      assert.ok(Math.max(0, ...pres) < p.ini + p.quantas, de + ' fora do desenho');
    }
  }
});
