// Ligação entre o PDF e a cifra em texto, usada pela rolagem com a música.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itensDaCifra, casarItens, montarGuia, lugarDoPf } from '../../js/guia-texto.js';
import { lerChordPro, escreverChordPro } from '../../js/chordpro.js';

const linha = (txt, pf) => ({ tipo: 'linha', partes: [{ ac: 'C', txt }], pf });
const comp = (id, ac, pf = 0) => ({ ini: '|', volta: '', acs: ac === '%' ? [] : [ac], igual: ac === '%', fim: '|', id, pf });
const letra = { blocos: [{ tipo: 'secao', texto: 'Refrão', pf: 0.1 }, linha('Abro a janela', 0.2), { tipo: 'vazia' }, linha('Vejo a rua', 0.3), linha('Pego o violão', 0.4)] };
const grade = { blocos: [{ tipo: 'grade', linhas: [{ antes: 'A', depois: '', comps: [comp('b', 'Dm'), comp('c', '%')] }, { antes: '', depois: '', comps: [comp('e', 'A7')] }] }] };
const ida = m => lerChordPro(escreverChordPro(m));

test('sem correções, cada item cai nele mesmo', () => {
  assert.deepEqual(montarGuia(letra, ida(letra)).pontos, [{ pf: 0.1, i: 0 }, { pf: 0.2, i: 1 }, { pf: 0.3, i: 2 }, { pf: 0.4, i: 3 }]);
  assert.deepEqual(casarItens(itensDaCifra(grade), itensDaCifra(ida(grade))), [0, 1, 2]);
});
test('linha incluída, corrigida ou apagada não desloca as outras', () => {
  const g = txt => montarGuia(letra, lerChordPro(txt)).pontos.map(p => p.i);
  assert.deepEqual(g('{comment: Refrão}\nNova\n[C]Abro a janela\n[C]Vejo a rua\n[C]Pego o violão'), [0, 2, 3, 4]);
  assert.deepEqual(g('{comment: Refrão}\n[C]Abro a janela\n[Dm]Olho a praça\n[C]Pego o violão'), [0, 1, 2, 3]);
  assert.deepEqual(g('{comment: Refrão}\n[C]Abro a janela\n[C]Pego o violão'), [0, 1, 2]);
});
test('compasso que não aparece no texto vale o seguinte; no fim, o anterior', () => {
  const { porId } = montarGuia(grade, ida(grade), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'f'].map(k => porId.get(k)), [0, 0, 1, 2, 2, 2]);
});
test('altura no PDF vira item e fração até o próximo', () => {
  const ps = [{ pf: 0.2, i: 1 }, { pf: 0.4, i: 2 }];
  assert.deepEqual(lugarDoPf(ps, 0.1, 1), { i: -1, j: 1, f: 0.5 });
  const l = lugarDoPf(ps, 0.3, 1); assert.equal(l.i, 1); assert.equal(l.j, 2); assert.ok(Math.abs(l.f - 0.5) < 1e-9);
  assert.deepEqual(lugarDoPf(ps, 1, 1), { i: 2, j: -1, f: 1 });
});
test('texto sem nada em comum com o PDF não tem pontos', () => {
  assert.deepEqual(montarGuia({ blocos: [] }, ida(letra), ['a']), { pontos: [], porId: new Map() });
});
