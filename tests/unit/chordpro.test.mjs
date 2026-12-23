// Testes unitários da cifra em texto (js/chordpro.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerChordPro, escreverChordPro, htmlDaCifra } from '../../js/chordpro.js';

const TXT = `{title: Teste}
{artist: Alguém}
{key: Dm}

{comment: Refrão}
Vem can[Dm]tar co[A7]migo

{start_of_tab}
E|--0--1--|
{end_of_tab}
{start_of_grid}
Canto |: Dm | % | Gm A7 |1 Dm :|2 Dm | . |. Ao 𝄋 e ⊕
| Dm :|: Gm |:2 A7 :|
{end_of_grid}
`;
test('ler e escrever de novo dá o mesmo texto', () => {
  const m = lerChordPro(TXT);
  assert.deepEqual(m.avisos, []);
  assert.equal(escreverChordPro(m), TXT);
});
test('lê a letra, os compassos, as casas e os ritornelos', () => {
  const m = lerChordPro(TXT), g = m.blocos.find(b => b.tipo === 'grade').linhas[0];
  assert.equal(m.titulo, 'Teste'); assert.equal(m.tom, 'Dm');
  assert.deepEqual(m.blocos.find(b => b.tipo === 'linha').partes, [{ ac: '', txt: 'Vem can' }, { ac: 'Dm', txt: 'tar co' }, { ac: 'A7', txt: 'migo' }]);
  assert.equal(g.antes, 'Canto'); assert.equal(g.depois, 'Ao 𝄋 e ⊕');
  assert.deepEqual(g.comps.map(c => [c.ini, c.volta, c.igual ? '%' : c.acs.join(' '), c.fim]),
    [['|:', '', 'Dm', '|'], ['|', '', '%', '|'], ['|', '', 'Gm A7', '|'], ['|', '1', 'Dm', ':|'], ['|', '2', 'Dm', '|'], ['|', '', '', '|.']]);
});
test('avisa do que parece erro de digitação sem perder o texto', () => {
  const m = lerChordPro('[C]Oi [Xyz]gente\n[G7 sem fechar\n{start_of_grid}\n| C | Gx |\n');
  assert.deepEqual(m.avisos.map(a => a.linha), [1, 2, 4, 5]);
  assert.match(escreverChordPro(m), /\[C\]Oi \[Xyz\]gente/);
});
test('mostra a cifra sem deixar passar HTML do texto', () => {
  const h = htmlDaCifra(lerChordPro('{title: <img src=x onerror=1>}\n[C]<b>oi</b>\n{start_of_grid}\n<i> |: C | <u> :| <s>\n{end_of_grid}\n'));
  assert.doesNotMatch(h, /<img|<b>oi|<i>\s*\||<u>|<s>/);
  assert.match(h, /cxAb/);
});
