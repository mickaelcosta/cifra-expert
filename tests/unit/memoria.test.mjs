// Testes unitários da memória por cifra (js/memoria.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lembrar, guardar, esquecer, resumo, musicaDaAba, guardarMusica, limparDadosDaApi } from '../../js/memoria.js';

const novo = (init = {}) => { const m = new Map(Object.entries(init)); return { m, get: k => m.has(k) ? m.get(k) : null, set: (k, v) => v == null ? m.delete(k) : m.set(k, v) }; };

test('guardar junta, null apaga, vazio some do armazenamento', () => {
  const st = novo();
  assert.deepEqual(lembrar('A.pdf', st), {});
  guardar('A.pdf', { rate: 0.8 }, st);
  guardar('A.pdf', { zoom: 150 }, st);
  assert.deepEqual(lembrar('A.pdf', st), { rate: 0.8, zoom: 150 });
  guardar('A.pdf', { rate: null }, st);
  assert.deepEqual(lembrar('A.pdf', st), { zoom: 150 });
  guardar('A.pdf', { zoom: null }, st);
  assert.equal(st.m.has('ce_cifra:A.pdf'), false);
  /* uma cifra não mexe na outra */
  guardar('B.pdf', { rot: 90 }, st);
  assert.deepEqual(lembrar('A.pdf', st), {});
});

test('lembrar aguenta lixo no armazenamento', () => {
  assert.deepEqual(lembrar('A.pdf', novo({ 'ce_cifra:A.pdf': '{quebrado' })), {});
  assert.deepEqual(lembrar('A.pdf', novo({ 'ce_cifra:A.pdf': 'null' })), {});
  assert.deepEqual(lembrar('', novo()), {});
});

test('esquecer apaga tudo da cifra (marcas, Roteiro, BPM…) e só dela', () => {
  const st = novo({
    'ce_cifra:A.pdf': '{"rate":0.8}', 'ce_marks:A.pdf': '[{"t":1,"pf":0}]', 'ce_score:A.pdf': '{"3":{"rep":1}}',
    'ce_lscore:A.pdf': '{"1":{}}', 'ce_bpm:A.pdf': '96', 'ce_sig:A.pdf': '2/4', 'ce_texto:A.pdf': '[C]Oi', 'ce_tom:A.pdf': '2', 'ce_ocr:A.pdf:0': '[]', 'ce_bpm:B.pdf': '120'
  });
  esquecer('A.pdf', st);
  assert.deepEqual([...st.m.keys()].sort(), ['ce_bpm:B.pdf', 'ce_ocr:A.pdf:0']);
});

test('resumo diz em português o que está guardado', () => {
  const st = novo({
    'ce_cifra:A.pdf': JSON.stringify({ musicas: { yt: { aba: 'yt', id: 'x', title: 'Carinhoso' } }, rate: 0.75, zoom: 'page', rot: 90, tom: 'Em', lp: [12000, 30000] }),
    'ce_marks:A.pdf': '[{"t":1,"pf":0},{"t":2,"pf":1}]', 'ce_score:A.pdf': '{"3":{}}', 'ce_texto:A.pdf': '[C]Oi', 'ce_tom:A.pdf': '-1', 'ce_bpm:A.pdf': '96', 'ce_sig:A.pdf': '2/4'
  });
  assert.deepEqual(resumo('A.pdf', st), [
    'Música no YouTube', '2 marcas na cifra', 'Roteiro da partitura', 'Cifra em texto com as suas correções', 'Cifra em texto 1 semitom abaixo', 'Tom escolhido: Em', '96 BPM, compasso 2/4',
    'Velocidade 75%', 'Zoom na página inteira', 'Cifra girada', 'Trecho A–B: 0:12 a 0:30'
  ]);
  assert.deepEqual(resumo('B.pdf', st), []);
  assert.deepEqual(resumo('T.gp', novo({ 'ce_cifra:T.gp': '{"mudas":[1],"vols":{"0":40}}' })), ['1 trilha silenciada na tab', 'Volume das trilhas da tab']);
  assert.deepEqual(resumo('C.pdf', novo({ 'ce_cifra:C.pdf': '{"musica":{"aba":"file","nome":"c.mp3"},"zoom":150}' })), ['Música no Áudio (MP3): c.mp3', 'Zoom 150%']);
});

test('uma música por aba: guardar numa aba não mexe na outra', () => {
  const st = novo();
  const yt = { aba: 'yt', id: 'AAA', title: 'Carinhoso' }, prem = { aba: 'prem', uri: 'spotify:track:1', title: 'Carinhoso - Pixinguinha' };
  guardarMusica('A.pdf', yt, st);
  /* o título veio da API: não fica guardado, só o id */
  assert.deepEqual(musicaDaAba('A.pdf', 'yt', st), { aba: 'yt', id: 'AAA' });
  assert.equal(musicaDaAba('A.pdf', 'prem', st), null);
  guardarMusica('A.pdf', prem, st);
  assert.equal(musicaDaAba('A.pdf', 'yt', st).id, 'AAA');
  assert.deepEqual(musicaDaAba('A.pdf', 'prem', st), { aba: 'prem', uri: 'spotify:track:1' });
  /* trocar o vídeo do YouTube não apaga a do Spotify */
  guardarMusica('A.pdf', { aba: 'yt', id: 'BBB', title: 'Outro' }, st);
  assert.equal(musicaDaAba('A.pdf', 'yt', st).id, 'BBB');
  assert.equal(musicaDaAba('A.pdf', 'prem', st).uri, 'spotify:track:1');
  /* o nome aparece no resumo porque a música carregou agora (lista em memória) */
  assert.deepEqual(resumo('A.pdf', st), ['Música no YouTube: Outro', 'Música no Spotify Premium: Carinhoso - Pixinguinha']);
});

test('a música guardada no formato antigo (uma só) vale só para a aba dela', () => {
  const st = novo({ 'ce_cifra:A.pdf': JSON.stringify({ musica: { aba: 'yt', id: 'AAA' }, rate: 0.8 }) });
  assert.equal(musicaDaAba('A.pdf', 'yt', st).id, 'AAA');
  assert.equal(musicaDaAba('A.pdf', 'prem', st), null);
  guardarMusica('A.pdf', { aba: 'link', uri: 'spotify:track:2' }, st);
  assert.deepEqual(lembrar('A.pdf', st), { rate: 0.8, musicas: { yt: { aba: 'yt', id: 'AAA' }, link: { aba: 'link', uri: 'spotify:track:2' } } });
});

test('limparDadosDaApi tira título, canal e artista guardados por versões antigas e mantém o resto', () => {
  const st = novo({
    'ce_cifra:A.pdf': JSON.stringify({ rate: 0.8, musicas: {
      yt: { aba: 'yt', id: 'AAA', title: 'Título do vídeo', meta: { title: 'X', artist: 'Canal' } },
      prem: { aba: 'prem', uri: 'spotify:track:1', title: 'Faixa - Artista' }, file: { aba: 'file', nome: 'a.mp3' } } }),
    'ce_cifra:B.pdf': JSON.stringify({ musica: { aba: 'yt', id: 'BBB', title: 'T', meta: { title: 'Da cifra', artist: '', daCifra: true } } }),
    'ce_cifra:C.pdf': '{"zoom":150}', 'ce_tab': 'yt'
  });
  limparDadosDaApi(st, [...st.m.keys()]);
  assert.deepEqual(lembrar('A.pdf', st), { rate: 0.8, musicas: { yt: { aba: 'yt', id: 'AAA' }, prem: { aba: 'prem', uri: 'spotify:track:1' }, file: { aba: 'file', nome: 'a.mp3' } } });
  assert.deepEqual(lembrar('B.pdf', st), { musicas: { yt: { aba: 'yt', id: 'BBB', meta: { title: 'Da cifra', artist: '', daCifra: true } } } });
  assert.deepEqual(lembrar('C.pdf', st), { zoom: 150 });
});
