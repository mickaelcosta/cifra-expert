// Testes unitários da conta na nuvem (js/nuvem.js): o que sobe, a fila e como o que vem da nuvem entra no aparelho.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vaiParaNuvem, aplicarLinhas, fila, config, loginEsperado } from '../../js/nuvem.js';

const novo = (init = {}) => { const m = new Map(Object.entries(init)); return { m, get: k => m.has(k) ? m.get(k) : null, set: (k, v) => v == null ? m.delete(k) : m.set(k, v) }; };

test('sobe a memória por cifra e as preferências gerais; tokens, volumes e OCR ficam no aparelho', () => {
  for (const k of ['ce_cifra:A.pdf', 'ce_marks:A.pdf', 'ce_score:A.pdf', 'ce_lscore:A.pdf', 'ce_bpm:A.pdf', 'ce_sig:A.pdf', 'ce_texto:A.pdf', 'ce_tom:A.pdf', 'ce_anot:A.pdf', 'ce_ocultas', 'ce_afin', 'ce_zoom2'])
    assert.equal(vaiParaNuvem(k), true, k);
  for (const k of ['ce_tok', 'ce_conta', 'ce_vol', 'ce_sw', 'ce_ocr:A.pdf:1', 'ce_ytq:x', 'ce_nuvem_fila', 'ce_cifra:', 'ce_supa'])
    assert.equal(vaiParaNuvem(k), false, k);
});

test('a fila não repete chave e some quando esvazia', () => {
  const st = novo();
  fila.por('ce_bpm:A.pdf', st); fila.por('ce_bpm:A.pdf', st); fila.por('up:A.pdf', st);
  assert.deepEqual(fila.ler(st), ['ce_bpm:A.pdf', 'up:A.pdf']);
  fila.tirar(['ce_bpm:A.pdf', 'up:A.pdf'], st);
  assert.equal(st.m.has('ce_nuvem_fila'), false);
});

test('o que vem da nuvem vence, menos o que mudou aqui e ainda não subiu', () => {
  const st = novo({ 'ce_bpm:A.pdf': '80', 'ce_bpm:B.pdf': '100', 'ce_sig:A.pdf': '3/4' });
  const linhas = [
    { chave: 'ce_bpm:A.pdf', valor: '90' },     /* muda */
    { chave: 'ce_bpm:B.pdf', valor: '120' },    /* mudou aqui também: fica o daqui */
    { chave: 'ce_sig:A.pdf', valor: null },     /* apagada em outro aparelho */
    { chave: 'ce_rate', valor: '0.8' },         /* nova */
    { chave: 'up:A.pdf', valor: '{}' },         /* arquivos têm caminho próprio */
    { chave: 'ce_tok', valor: 'x' }             /* nunca entra, mesmo se aparecer */
  ];
  assert.deepEqual(aplicarLinhas(linhas, ['ce_bpm:B.pdf'], k => st.get(k)),
    [['ce_bpm:A.pdf', '90'], ['ce_sig:A.pdf', null], ['ce_rate', '0.8']]);
});

test('anotações mudadas aqui e em outro aparelho são juntadas; as apagadas não voltam', () => {
  const t = (i, x = 1) => ({ i, p: 0, k: 't', c: 0, x, y: 1, z: 14, t: i, g: 0 }), K = 'ce_anot:A.pdf';
  const junta = (meu, deles) => aplicarLinhas([{ chave: K, valor: deles && JSON.stringify(deles) }], [K], () => meu && JSON.stringify(meu));
  const [[k, v]] = junta({ v: [t('a', 5), t('novo')], x: ['fora'] }, { v: [t('a'), t('la'), t('fora')], x: ['velho'] });
  assert.equal(k, K);
  assert.deepEqual(JSON.parse(v), { v: [t('la'), t('a', 5), t('novo')], x: ['velho', 'fora'] });
  /* a linha que volta é a que este aparelho mandou antes de apagar */
  assert.deepEqual(junta({ v: [], x: ['a'] }, { v: [t('a')], x: [] }), []);
  /* "Esquecer" aqui ou lá: fica o que está neste aparelho */
  assert.deepEqual(junta(null, { v: [t('a')], x: [] }), []);
  assert.deepEqual(junta({ v: [t('a')], x: [] }, null), []);
  /* nada mudou aqui: vale o da nuvem, como nas outras chaves */
  assert.deepEqual(aplicarLinhas([{ chave: K, valor: 'x' }], [], () => 'y'), [[K, 'x']]);
});

test('vale o projeto do app; ce_supa troca o projeto', () => {
  assert.match(config(novo()).url, /^https:\/\/\w+\.supabase\.co$/);
  assert.match(config(novo()).key, /^sb_publishable_/);
  assert.deepEqual(config(novo({ ce_supa: JSON.stringify({ url: 'https://x.supabase.co/', key: 'k' }) })), { url: 'https://x.supabase.co', key: 'k' });
});

test('login só é aceito sem perguntar se foi pedido aqui, há menos de 1 h e para o mesmo e-mail', () => {
  const agora = 10 * 3600e3, p = (at, email = '') => JSON.stringify({ at, email });
  assert.equal(loginEsperado(p(agora - 60e3), 'a@b.com', agora), true); /* Google: não se sabe o e-mail antes */
  assert.equal(loginEsperado(p(agora - 60e3, 'A@b.com'), 'a@B.com', agora), true);
  assert.equal(loginEsperado(p(agora - 60e3, 'a@b.com'), 'outro@b.com', agora), false);
  assert.equal(loginEsperado(p(agora - 2 * 3600e3), 'a@b.com', agora), false);
  assert.equal(loginEsperado(null, 'a@b.com', agora), false);
  assert.equal(loginEsperado('estragado', 'a@b.com', agora), false);
});
