// Memória por cifra: o que você ajustou numa cifra volta sozinho quando ela é aberta de novo.
// A chave é o nome do arquivo (o mesmo usado pelas marcas e pelo Roteiro desde o começo), então vale
// para a mesma cifra aberta do arquivo, da pasta ou do Google Drive.
import { store, fmt } from './util.js';
import { lerAnotacoes } from './tracos.js';

const K = 'ce_cifra:';
/* o que já era guardado por cifra, cada coisa numa chave própria (ver app.js, tempo.js, roteiro-letra.js, cifra-texto.js e anotacoes.js) */
export const CHAVES = ['ce_marks:', 'ce_score:', 'ce_lscore:', 'ce_bpm:', 'ce_sig:', 'ce_texto:', 'ce_tom:', 'ce_anot:'];

/* { musicas: { yt, prem, link, file }, rate, zoom, rot, lp: [A, B], faixa: { i, nome } }: uma música por aba
   Nas tabs do Guitar Pro/MusicXML (ver tab.js) valem também: faixa, zoom em %, rate, metro, trecho: [tick início,
   tick fim], som: 'musica', sinc: [marcas de sincronia { barIndex, barPosition, barOccurence, millisecondOffset }]
   mudas: [índices das trilhas silenciadas] e vols: { índice da trilha: volume em % }, só as fora de 100%
   tom: o tom que a pessoa escolheu no Campo harmônico, quando o escrito ou calculado não é o certo
   (a versão anterior guardava uma só em `musica`; ela vale para a aba dela) */
export function lembrar(nome, st = store) {
  if (!nome) return {};
  try { const m = JSON.parse(st.get(K + nome) || '{}'); return m && typeof m === 'object' ? m : {}; } catch { return {}; }
}
const ABAS = ['yt', 'prem', 'link', 'file'];
const musicasDe = m => {
  const out = { ...(m.musicas && typeof m.musicas === 'object' ? m.musicas : {}) };
  if (m.musica?.aba && !out[m.musica.aba]) out[m.musica.aba] = m.musica;
  return out;
};
/* a música guardada para a cifra nesta aba (ou null): cada aba tem a sua, e uma não muda a outra */
export function musicaDaAba(nome, aba, st = store) { return musicasDe(lembrar(nome, st))[aba] || null; }
/* Regra do YouTube e do Spotify: nome, canal e artista vindos da API não podem ficar guardados por tempo indeterminado
   (YouTube: 30 dias). Só o id/uri da música fica; o nome vem de novo do player quando ela carrega e vive nesta lista,
   em memória, para o "Esquecer" poder mostrá-lo. `meta` fica só se saiu da própria cifra (daCifra), não do vídeo. */
const titulos = new Map();
export const lembrarTitulo = (id, t) => { if (id && t) titulos.set(id, t); };
export function semDadosDaApi(m) {
  if (!m || m.aba === 'file') return m;
  const out = { aba: m.aba };
  if (m.id) out.id = m.id;
  if (m.uri) out.uri = m.uri;
  if (m.meta?.daCifra) out.meta = m.meta;
  return out;
}
/* tira o que versões anteriores guardaram; mudando a chave por `st.set`, a conta na nuvem também é limpa */
export function limparDadosDaApi(st, chaves) {
  for (const k of chaves) {
    if (!k.startsWith(K)) continue;
    const nome = k.slice(K.length), m = lembrar(nome, st);
    if (!m.musicas && !m.musica) continue;
    const ms = Object.fromEntries(Object.entries(musicasDe(m)).map(([a, x]) => [a, semDadosDaApi(x)]));
    if (m.musica || JSON.stringify(ms) !== JSON.stringify(m.musicas)) guardar(nome, { musicas: ms, musica: null }, st);
  }
}
/* guarda a música na aba dela, sem mexer nas das outras abas */
export function guardarMusica(nome, m, st = store) {
  if (!nome || !m?.aba) return {};
  lembrarTitulo(m.id || m.uri, m.title);
  m = semDadosDaApi(m);
  const ms = musicasDe(lembrar(nome, st));
  if (JSON.stringify(ms[m.aba]) === JSON.stringify(m)) return lembrar(nome, st);
  ms[m.aba] = m;
  return guardar(nome, { musicas: ms, musica: null }, st);
}
/* junta as mudanças ao que já está guardado; null apaga o item */
export function guardar(nome, mud, st = store) {
  if (!nome) return {};
  const m = { ...lembrar(nome, st), ...mud };
  for (const k of Object.keys(m)) if (m[k] == null) delete m[k];
  st.set(K + nome, Object.keys(m).length ? JSON.stringify(m) : null);
  return m;
}
/* apaga tudo o que foi guardado para a cifra (a leitura OCR fica: é só um atalho, não um ajuste seu) */
export function esquecer(nome, st = store) { for (const p of [K, ...CHAVES]) st.set(p + nome, null); }

const ABA = { yt: 'YouTube', prem: 'Spotify Premium', link: 'Link Spotify', file: 'Áudio (MP3)' };
const json = (st, k, vazio) => { try { return JSON.parse(st.get(k) || vazio); } catch { return JSON.parse(vazio); } };
/* lista, em português, do que está guardado para a cifra */
export function resumo(nome, st = store) {
  if (!nome) return [];
  const m = lembrar(nome, st), out = [];
  const ms = musicasDe(m);
  for (const a of ABAS) { const x = ms[a]; const t = x && (titulos.get(x.id || x.uri) || x.nome); if (x) out.push('Música no ' + ABA[a] + (t ? ': ' + t : '')); }
  const marks = json(st, 'ce_marks:' + nome, '[]');
  if (marks.length) out.push(marks.length === 1 ? '1 marca na cifra' : marks.length + ' marcas na cifra');
  const an = lerAnotacoes(st.get('ce_anot:' + nome)).v.length;
  if (an) out.push(an === 1 ? '1 anotação' : an + ' anotações');
  if (Object.keys(json(st, 'ce_score:' + nome, '{}')).length) out.push('Roteiro da partitura');
  if (Object.keys(json(st, 'ce_lscore:' + nome, '{}')).length) out.push('Roteiro da letra');
  if (st.get('ce_texto:' + nome)) out.push('Cifra em texto com as suas correções');
  const tom = +st.get('ce_tom:' + nome);
  if (tom) out.push('Cifra em texto ' + Math.abs(tom) + (Math.abs(tom) === 1 ? ' semitom ' : ' semitons ') + (tom > 0 ? 'acima' : 'abaixo'));
  if (m.tom) out.push('Tom escolhido: ' + m.tom);
  const bpm = +st.get('ce_bpm:' + nome), sig = st.get('ce_sig:' + nome);
  if (bpm || sig) out.push([bpm ? bpm + ' BPM' : '', sig ? 'compasso ' + sig : ''].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()));
  if (m.rate && m.rate !== 1) out.push('Velocidade ' + Math.round(m.rate * 100) + '%');
  if (m.zoom != null) out.push('Zoom ' + (m.zoom === 'width' ? 'na largura' : m.zoom === 'page' ? 'na página inteira' : m.zoom + '%'));
  if (m.rot) out.push('Cifra girada');
  if (m.faixa?.nome != null) out.push('Faixa da tab: ' + (m.faixa.nome || 'nº ' + (m.faixa.i + 1)));
  if (m.som === 'musica') out.push('Tab tocando com a música');
  if (Array.isArray(m.sinc) && m.sinc.length) out.push(m.sinc.length === 1 ? '1 marca de sincronia na tab' : m.sinc.length + ' marcas de sincronia na tab');
  if (Array.isArray(m.trecho)) out.push('Trecho marcado na tab');
  if (m.metro) out.push('Metrônomo ligado');
  if (Array.isArray(m.mudas)) out.push(m.mudas.length === 1 ? '1 trilha silenciada na tab' : m.mudas.length ? m.mudas.length + ' trilhas silenciadas na tab' : 'Todas as trilhas da tab tocando');
  if (m.vols && typeof m.vols === 'object') out.push('Volume das trilhas da tab');
  if (Array.isArray(m.lp) && m.lp.length === 2) out.push('Trecho A–B: ' + fmt(m.lp[0]) + ' a ' + fmt(m.lp[1]));
  return out;
}
