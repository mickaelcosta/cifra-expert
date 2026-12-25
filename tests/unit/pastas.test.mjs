// Testes unitários das cifras movidas de pasta na árvore (js/pastas.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarPastas, chavePasta, pastasDaArvore, tomPelaPasta, pastaAtual } from '../../js/pastas.js';
import { vaiParaNuvem } from '../../js/nuvem.js';

const enviada = chave => ({ up: true, chave, orig: 'Cifras/' + chave });
const drive = orig => ({ drive: 'id', orig });
const ler = m => k => m[k] ?? null;
const cmp = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });

test('a movida aparece na pasta escolhida; as outras ficam onde estavam', () => {
  const a = enviada('Cavaco/A/Espelho.pdf'), b = enviada('Cavaco/G/Alvorada.pdf'), c = enviada('Cavaco/G/Solta.pdf');
  aplicarPastas([a, b, c], ler({ 'ce_pasta:Cavaco/A/Espelho.pdf': 'Cavaco/G', 'ce_pasta:Cavaco/G/Solta.pdf': '' }));
  assert.deepEqual([a.path, b.path, c.path], ['Cifras/Cavaco/G/Espelho.pdf', 'Cifras/Cavaco/G/Alvorada.pdf', 'Cifras/Solta.pdf']);
  aplicarPastas([a, b, c], ler({}));
  assert.equal(a.path, a.orig);
});

test('com outra de mesmo nome no destino, a movida volta para a pasta dela', () => {
  const a = enviada('X/Espelho.pdf'), b = enviada('Y/Espelho.pdf'), c = enviada('Z/Espelho.pdf');
  aplicarPastas([a, b, c], ler({ 'ce_pasta:X/Espelho.pdf': 'Y' }));
  assert.equal(a.path, a.orig);
  aplicarPastas([a, b, c], ler({ 'ce_pasta:X/Espelho.pdf': 'W', 'ce_pasta:Y/Espelho.pdf': 'W' }));
  assert.deepEqual([a.path, b.path], ['Cifras/W/Espelho.pdf', b.orig]);
});

test('a mesma pasta enviada e no Drive não se confunde, e a chave vai para a nuvem', () => {
  assert.notEqual(chavePasta(enviada('Cavaco/A/Espelho.pdf')), chavePasta(drive('Cavaco/A/Espelho.pdf')));
  assert.equal(vaiParaNuvem(chavePasta(enviada('Cavaco/A/Espelho.pdf'))), true);
});

test('lista de pastas: as de dentro logo depois da de fora, com as que só têm subpastas', () => {
  const l = [enviada('Cavaco/G/a.pdf'), enviada('Cavaco/A/b.pdf'), enviada('Bossa/c.pdf')];
  aplicarPastas(l, ler({}));
  assert.deepEqual(pastasDaArvore(l, ['Vazia'], cmp), ['Bossa', 'Cavaco', 'Cavaco/A', 'Cavaco/G', 'Vazia']);
  aplicarPastas(l, ler({ 'ce_pasta:Bossa/c.pdf': '' }));
  assert.equal(pastasDaArvore(l, [], cmp)[0], '');
});

test('o tom da pasta de origem continua valendo onde a pasta nova não diz o tom', () => {
  const a = enviada('Tonalidade de A/Espelho.pdf');
  aplicarPastas([a], ler({ [chavePasta(a)]: 'Para o show' }));
  assert.deepEqual([pastaAtual(a), tomPelaPasta(a)], ['Para o show', 'A']);
  aplicarPastas([a], ler({ [chavePasta(a)]: 'Tonalidade de G' }));
  assert.equal(tomPelaPasta(a), 'G');
});
