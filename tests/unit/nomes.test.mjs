// Testes unitários do pareamento por nome (js/nomes.js). Rodam no Node, sem navegador: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, hiName, tidyName, segCounts, nameScore, bestMatch, findSheetIn, clean, ytIdOf, isoMs, ytParse, norm, toks } from '../../js/nomes.js';

test('fold/norm: sem acento, sem maiúsculas, sem pontuação', () => {
  assert.equal(fold('Coração-Já'), 'coracao ja');
  assert.equal(norm('  Pé de Moleque!! '), 'pe de moleque');
  assert.deepEqual(toks('A Volta do Boêmio'), ['volta', 'do', 'boemio']);
});

test('hiName marca as palavras buscadas, sem acento', () => {
  assert.equal(hiName('Coração', ['cora']), '<mark>Cora</mark>ção');
  assert.equal(hiName('Tom & Jerry', []), 'Tom &amp; Jerry');
  /* palavras de 1–2 letras só no começo de uma palavra */
  assert.equal(hiName('Ela e Carioca', ['ca']), 'Ela e <mark>Ca</mark>rioca');
});

test('tidyName arruma nomes de arquivo difíceis', () => {
  assert.equal(tidyName('Waldir Azevedo-Carioquinha-C'), 'Waldir Azevedo - Carioquinha');
  assert.equal(tidyName('ElaECarioca.pdf'), 'Ela E Carioca');
  assert.equal(tidyName('Santa_Morena_-_Jacob_do_Bandolim_-_C'), 'Santa Morena - Jacob do Bandolim');
  assert.equal(tidyName('Espelho - João Nogueira - tom G'), 'Espelho - João Nogueira');
});

test('nameScore: um nome dentro do outro', () => {
  assert.ok(nameScore('Espelho.mp3', 'ESPELHO - JOÃO NOGUEIRA.pdf') > 0);
  assert.ok(nameScore('Gamei - Exaltasamba.mp3', 'Cifra Club - Exaltasamba - Gamei.pdf') > 0);
  assert.equal(nameScore('Espelho.mp3', 'Carinhoso - Pixinguinha.pdf'), 0);
});

test('bestMatch: nome de artista repetido não basta sozinho', () => {
  const pdfs = ['Exaltasamba - Gamei.pdf', 'Exaltasamba - Anjo Meu.pdf', 'Pixinguinha - Carinhoso.pdf'];
  const id = x => x;
  assert.equal(bestMatch('Anjo Meu.mp3', pdfs, id)?.x, 'Exaltasamba - Anjo Meu.pdf');
  assert.equal(bestMatch('01 - Carinhoso (Ao Vivo).mp3', pdfs, id)?.x, 'Pixinguinha - Carinhoso.pdf');
  /* só o artista em comum: não pareia */
  assert.equal(bestMatch('Exaltasamba - Tá Vendo Aquela Lua.mp3', pdfs, id, segCounts(['Exaltasamba - Tá Vendo Aquela Lua.mp3', 'Exaltasamba - Outra.mp3'])), null);
  assert.equal(bestMatch('qualquer', [], id), null);
});

test('findSheetIn: título da música do Spotify/YouTube → PDF da árvore', () => {
  const tree = ['Cifras/Samba/Espelho - João Nogueira.pdf', 'Cifras/Choro/Espelho d\'água.pdf', 'Cifras/Choro/Carinhoso.pdf'].map(path => ({ path }));
  assert.equal(findSheetIn(tree, 'Espelho', 'João Nogueira')?.path, 'Cifras/Samba/Espelho - João Nogueira.pdf');
  assert.equal(findSheetIn(tree, 'Carinhoso (Remasterizado)', 'Pixinguinha')?.path, 'Cifras/Choro/Carinhoso.pdf');
  assert.equal(findSheetIn(tree, 'Aquarela', 'Toquinho'), null);
});

test('clean tira as palavras de site de cifra', () => {
  assert.equal(clean('Cifra Club - Espelho (ao vivo)'), '- Espelho ao vivo');
});

test('YouTube: id do vídeo, duração e "Artista - Música"', () => {
  for (const v of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=3', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'])
    assert.equal(ytIdOf(v), 'dQw4w9WgXcQ', v);
  assert.equal(ytIdOf('não é link'), '');
  assert.equal(isoMs('PT3M5S'), 185000);
  assert.equal(isoMs('PT1H2M'), 3720000);
  assert.deepEqual(ytParse('João Nogueira - Espelho (Clipe Oficial)', 'JoaoNogueiraVEVO'), { title: 'Espelho', artist: 'João Nogueira' });
  assert.deepEqual(ytParse('Espelho', 'João Nogueira - Topic'), { title: 'Espelho', artist: 'João Nogueira' });
});
