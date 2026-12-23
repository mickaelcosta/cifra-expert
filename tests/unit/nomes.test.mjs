// Testes unitários do pareamento por nome (js/nomes.js). Rodam no Node, sem navegador: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, hiName, tidyName, segCounts, nameScore, bestMatch, findSheetIn, clean, ytIdOf, isoMs, ytParse, norm, toks, isPdf, isTab, isCifra, tipoDe, semExt, separaTom, tomDaPasta, parDe } from '../../js/nomes.js';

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

test('tipos de arquivo da árvore: PDF, tabs do Guitar Pro e MusicXML', () => {
  for (const n of ['a.gp', 'b.GP5', 'c.gp4', 'd.gp3', 'e.gpx', 'f.musicxml', 'g.mxl', 'h.xml']) {
    assert.ok(isTab({ name: n }), n);
    assert.ok(isCifra({ name: n }), n);
    assert.ok(!isPdf({ name: n, type: 'application/pdf' }), n + ' com tipo de PDF errado continua tab');
  }
  assert.ok(isPdf({ name: 'Carinhoso.pdf' }));
  assert.ok(isPdf({ name: 'sem extensão', type: 'application/pdf' }));
  assert.ok(!isCifra({ name: 'leia-me.txt' }));
  assert.ok(!isCifra({ name: 'música.mp3', type: 'audio/mpeg' }));
  assert.equal(tipoDe('x.pdf'), 'application/pdf');
  assert.equal(tipoDe('x.gp5'), 'application/octet-stream');
  assert.equal(semExt('Carinhoso - Pixinguinha.gp5'), 'Carinhoso - Pixinguinha');
  assert.equal(semExt('Choro.musicxml'), 'Choro');
  assert.equal(semExt('Cifra.PDF'), 'Cifra');
  assert.equal(semExt('Sem.mp3'), 'Sem.mp3');
});

test('parDe acha a tab da cifra e a cifra da tab (mesmo nome, outro tipo)', () => {
  const it = p => ({ path: p, file: { name: p.split('/').pop() } });
  const lista = [it('C/Choro/Carinhoso - Pixinguinha.pdf'), it('C/Tabs/CARINHOSO – pixinguinha.gp5'), it('C/Outra.pdf'), it('C/Outra.pdf.txt')];
  assert.equal(parDe(lista, 'Carinhoso - Pixinguinha.pdf'), lista[1]);
  assert.equal(parDe(lista, 'Carinhoso - Pixinguinha.gp'), lista[0]);
  assert.equal(parDe(lista, 'Outra.pdf'), null);
  assert.equal(parDe(lista, 'Outra.gpx'), lista[2]);
});

test('separaTom tira o tom do fim do nome, sem confundir com o resto', () => {
  assert.deepEqual(separaTom('Espelho - G'), ['Espelho', 'G']);
  assert.deepEqual(separaTom('As Rosas Não Falam - Cartola - Dm'), ['As Rosas Não Falam - Cartola', 'Dm']);
  assert.deepEqual(separaTom('Alvorada - tom F#'), ['Alvorada', 'F#']);
  for (const n of ['AC-DC', 'Lado - a', 'Espelho - João Nogueira', 'Bossa - Garota', 'G']) assert.deepEqual(separaTom(n), [n, '']);
});

test('tomDaPasta lê o tom do nome da pasta mais perto do arquivo', () => {
  assert.equal(tomDaPasta(['Cifras', 'Tonalidade de A']), 'A');
  assert.equal(tomDaPasta(['Cifras', 'Tonalidade de F#m']), 'F#m');
  assert.equal(tomDaPasta(['Cifras', 'tonalidade de Eb']), 'Eb');
  assert.equal(tomDaPasta(['Tom de C', 'Tom Dm']), 'Dm');
  assert.equal(tomDaPasta(['Dm', 'Cartola']), 'Dm');
  for (const p of [['Cifras'], ['a'], ['e'], ['Samba de A'], ['Tom Jobim'], ['Tom Zé'], ['ABC'], []]) assert.equal(tomDaPasta(p), '', String(p));
});
