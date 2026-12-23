// Testes unitários da transposição de tom (js/transpor.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transpor, tomDaCifra, tomMudado, estimarTom } from '../../js/transpor.js';

const mudar = (tom, acs, n) => transpor('{key: ' + tom + '}\n' + acs.split(' ').map(a => '[' + a + ']').join(' '), n).split('\n')[1].replace(/[[\]]/g, '');

test('o tom de destino usa o nome de armadura mais simples', () => {
  assert.deepEqual([...Array(12).keys()].map(n => tomMudado('C', n)), ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']);
  assert.deepEqual([...Array(12).keys()].map(n => tomMudado('Am', n)), ['Am', 'Bbm', 'Bm', 'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m']);
  assert.equal(tomMudado('G', -2), 'F');
});
test('sustenidos e bemóis seguem o tom de destino', () => {
  assert.equal(mudar('G', 'G Em7 Am7 D7 Bm7 C7M F#m7(b5)', 1), 'Ab Fm7 Bbm7 Eb7 Cm7 Db7M Gm7(b5)');
  assert.equal(mudar('G', 'G Em7 Am7 D7 Bm7 C7M', 2), 'A F#m7 Bm7 E7 C#m7 D7M');
  assert.equal(mudar('F', 'F Bb C7 Dm Gm7', -1), 'E A B7 C#m F#m7');
  assert.equal(mudar('Dm', 'Dm A7 Gm Bb7M Em7(b5)', 2), 'Em B7 Am C7M F#m7(b5)');
});
test('acorde fora da escala guarda a função: empréstimo com b, diminuto de passagem com #', () => {
  assert.equal(mudar('C', 'C C#° Dm7 D#° Em Eb7 Ab7M Db7', 2), 'D D#° Em7 F° F#m F7 Bb7M Eb7');
  assert.equal(mudar('C', 'C C#° Eb7', 5), 'F F#° Ab7');
  /* cifra escrita com o sinal trocado (D# em Bb) sai certa no tom novo */
  assert.equal(mudar('Bb', 'Bb D# F7', -1), 'A D E7');
  assert.equal(mudar('Bb', 'Bb D# F7', 5), 'Eb Ab Bb7');
});
test('o baixo acompanha o acorde', () => {
  assert.equal(mudar('D', 'D/F# A7/C# G/B D/C', 6), 'Ab/C Eb7/G Db/F Ab/Gb');
  assert.equal(mudar('D', 'D/F# A7/C#', -3), 'B/D# F#7/A#');
  assert.equal(mudar('C', 'E7/G# Am/G', 1), 'F7/A Bbm/Ab');
});
test('nunca escreve Cb, Fb, E# nem B#, em nenhum tom', () => {
  const acs = 'C C#° Db7 Dm D#° Eb Em F F#° G G#° Ab Am Bb Bm7(b5) C/E E7/G# F/A G7/B Ab/C B7/D#';
  for (let n = 1; n < 12; n++) for (const k of ['C', 'Am', 'F#', 'Gb', 'D#m', 'Ebm']) assert.doesNotMatch(mudar(k, acs, n), /Cb|Fb|E#|B#|undefined|##|bb/, k + n);
});
test('muda só os acordes: letra, comentários, trechos, tablatura e espaços ficam', () => {
  const t = `# feito por mim [C]
{title: A Casa de D}
{key: G}
{capo: 2}

{comment: A}
Vem  can[G]tar [Xis]A [D7/F#]noite (2x)
{start_of_tab}
E|--0--1--| [G]
{end_of_tab}
{start_of_grid}
A (Em7) |:  G  | % | Am7~D7 |1 G :|2 G |. Ao 𝄋 A
{end_of_grid}
[G]`;
  assert.equal(transpor(t, 2), t.replace('{key: G}', '{key: A}').replace('can[G]', 'can[A]').replace('[D7/F#]', '[E7/G#]').replace('(Em7)', '(F#m7)')
    .replace('|:  G  | % | Am7~D7 |1 G :|2 G |.', '|:  A  | % | Bm7~E7 |1 A :|2 A |.').replace(/\[G\]$/, '[A]'));
  assert.equal(transpor(t, 0), t);
  assert.equal(transpor(t, 12), t);
  assert.equal(transpor('Só letra, sem acorde', 3), 'Só letra, sem acorde');
});
test('sem tom escrito, calcula pelos acordes', () => {
  const tom = s => estimarTom(s.split(' '));
  assert.equal(tom('C Am Dm G7 C'), 'C');
  assert.equal(tom('Dm Gm A7 Dm D7 Gm A7 Dm'), 'Dm');
  assert.equal(tom('Em7 A7 D7M Bm7 Em7 A7 D7M'), 'D');
  assert.equal(tom('Am E7 Am A7 Dm Am B7 E7 Am'), 'Am');
  assert.equal(tom('Bb7M G7 Cm7 F7 Bb7M Bb7 Eb7M Ebm6 Bb7M G7 Cm7 F7 Bb6'), 'Bb');
  assert.equal(tom('A7 D7 A7 E7 D7 A7'), 'A');
  assert.equal(tom(''), '');
  assert.deepEqual(tomDaCifra('{key: Bbm}\n[C]a'), { tom: 'Bbm', calculado: false });
  assert.deepEqual(tomDaCifra('{key: Sol maior}\n[G]a [D7]b [G]c'), { tom: 'G', calculado: true });
  assert.match(transpor('{key: Sol maior}\n[G]a [D7]b [G]c', 1), /\{key: Ab\}\n\[Ab\]a \[Eb7\]b/);
});
