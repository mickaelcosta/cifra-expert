// Testes unitários do campo harmônico e dos graus (js/campo.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grauDoAcorde, campoHarmonico, analisar } from '../../js/campo.js';
import { lerAcorde } from '../../js/acordes.js';
import { posicoes } from '../../js/diagramas.js';

const g = (tom, s) => s.split(' ').map(a => grauDoAcorde(a, tom)).join(' ');
const campo = (tom, tipo, i = 0) => campoHarmonico(tom)[i].acordes.map(x => x[tipo].nome).join(' ');
const grausDo = (tom, tipo, i = 0) => campoHarmonico(tom)[i].acordes.map(x => x[tipo].grau).join(' ');
const TONS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'C#', 'G', 'Ab', 'A', 'Bb', 'B'].flatMap(t => [t, t + 'm']).concat('D#m', 'G#m', 'A#m');

test('graus de um tom maior e de um menor', () => {
  assert.equal(g('C', 'C7M Dm7 Em7 F7M G7 Am7 Bm7(b5) C6 G7(b9)'), 'I7M IIm7 IIIm7 IV7M V7 VIm7 VIIm7(b5) I6 V7(b9)');
  assert.equal(g('Am', 'Am Bm7(b5) C7M Dm7 E7 F G7 G#°'), 'Im IIm7(b5) bIII7M IVm7 V7 bVI bVII7 VII°');
  assert.equal(g('Bb', 'Bb Gm7 Cm7 F7'), 'I VIm7 IIm7 V7');
});
test('fora da escala: bemol nos empréstimos, sustenido no diminuto de passagem', () => {
  assert.equal(g('C', 'A7 Eb7M D#7M Db7 C#7 C#° D#° Eb° F#m7(b5) F#° Bb7 G#°'), 'VI7 bIII7M bIII7M bII7 bII7 #I° #II° bIII° #IVm7(b5) #IV° bVII7 #V°');
  /* cifra escrita com o sinal trocado, ou tom enarmônico, dá o mesmo grau */
  assert.equal(g('Db', 'C# F#7M G#7'), 'I IV7M V7');
});
test('baixo vira intervalo do acorde; o que não é acorde fica igual', () => {
  assert.equal(g('C', 'C/E D/F# Am/G C/G F/A C7/Bb C/C'), 'I/3ª II/3ª VIm/7ª I/5ª IV/3ª I7/7ª I');
  assert.equal(g('C', 'Xis'), 'Xis');
  assert.equal(grauDoAcorde('G7', ''), 'G7');
});
test('campo harmônico: tríades e com sétima', () => {
  assert.equal(campo('G', 'tetrade'), 'G7M Am7 Bm7 C7M D7 Em7 F#m7(b5)');
  assert.equal(campo('G', 'triade'), 'G Am Bm C D Em F#m(b5)');
  assert.equal(grausDo('G', 'tetrade'), 'I7M IIm7 IIIm7 IV7M V7 VIm7 VIIm7(b5)');
  assert.equal(campo('Am', 'tetrade'), 'Am7 Bm7(b5) C7M Dm7 Em7 F7M G7');
  assert.equal(campo('Am', 'tetrade', 1), 'Am(7M) Bm7(b5) C7M(#5) Dm7 E7 F7M G#°');
  assert.equal(grausDo('Am', 'tetrade', 1), 'Im(7M) IIm7(b5) bIII7M(#5) IVm7 V7 bVI7M VII°');
  assert.equal(campo('F#', 'triade'), 'F# G#m A#m B C# D#m E#m(b5)');
});
test('em todo tom os graus são os mesmos e todo acorde do campo tem diagrama', () => {
  for (const t of TONS) campoHarmonico(t).forEach((l, i) => {
    for (const tipo of ['triade', 'tetrade']) {
      assert.equal(grausDo(t, tipo, i), grausDo(t.endsWith('m') ? 'Am' : 'C', tipo, i), t);
      for (const x of l.acordes) { assert.ok(lerAcorde(x[tipo].nome), x[tipo].nome); assert.ok(posicoes(x[tipo].nome, 'violao').length, x[tipo].nome); }
    }
  });
});
test('acordes da cifra: conta os do campo, separa os de fora e diz o que eles preparam', () => {
  const { campo, lista } = analisar('C A7 Dm7 G7(b9) C C7 F Fm6 C/E Eb° Dm7 C#° Dm7 Bb7'.split(' '), 'C');
  assert.deepEqual(campo[0].acordes.map(x => x.vezes), [3, 3, 0, 1, 1, 0, 0]);
  const de = Object.fromEntries(lista.map(x => [x.nome, x.fora ? x.prepara || 'fora' : 'campo']));
  assert.deepEqual(de, { C: 'campo', A7: 'IIm7', Dm7: 'campo', 'G7(b9)': 'campo', C7: 'IV', F: 'campo', Fm6: 'fora', 'C/E': 'campo', 'Eb°': 'fora', 'C#°': 'IIm7', Bb7: 'fora' });
  /* no menor valem o natural e o harmônico */
  const m = analisar(['Am6', 'G7', 'C', 'E7', 'Am', 'G#°'], 'Am');
  assert.ok(m.lista.every(x => !x.fora));
  assert.deepEqual(analisar(['Bbm', 'Bb', 'C', 'C7'], 'Dm').lista.map(x => x.fora), [true, false, false, false]);
  assert.deepEqual(m.campo.map(l => l.acordes[4].vezes), [0, 1]);
});
