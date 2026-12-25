// Núcleo do app: abrir a cifra (PDF) e a árvore de cifras, abas de música, playlist, visualizador,
// marcas e Roteiro da partitura, rolagem automática (frame()), modo estudo e boas-vindas.
// Mapa do código, estado compartilhado (S, cur()) e o que fica guardado: DOCUMENTACAO.md.
import { $, PLAY, PAUSE, fmt, store, esc, stem, byName, observarStore } from './util.js';
import { avisarErro } from './erros.js';
import { fold, hiName, tidyName, bestMatch, findSheetIn, clean, GENERIC, isPdf, isTab, isCifra, tipoDe, semExt, separaTom, tomDaPasta, parDe } from './nomes.js';
import { PASTA, chavePasta, aplicarPastas, pastaAtual, pastaOriginal, caminhoEm, semRaiz, tomPelaPasta } from './pastas.js';
import { iniciarMover, arrastando, nomePasta } from './mover.js';
import { yP, yReady, yPlaying, yMeta, yId, yVol, yMuted, yRate, yPosNow, yPlayingNow, yDurNow, yVolSet, ytEnsure, ytAuto, ytAbrir, yToggle, ySeek, iniciarYouTube } from './youtube.js';
import { au, fUrl, fMeta, fName, loadAudio, aItems, aRender, audioForSheet, aPlay, iniciarAudio } from './audio.js';
import { spAbrir, REDIRECT, login, tokenReq, api, VOL_ON, VOL_OFF, vol, volMuted, pVez, pNovaVez, volSet, sdk, deviceId, pPlaying, pPos, pDur, pAt, pMeta, pUri, setPendingAuto, spCid, playUri, startSdk, render, searchTracks, iniciarSpotifyPremium } from './spotify-premium.js';
import { eCtl, ePaused, ePos, eDur, eAt, eMeta, linkUri, linkAbrir, linkAviso, iniciarSpotifyLink } from './spotify-link.js';
import { contar, contarAbertura } from './metricas.js';
import { aceitar, iniciarTermos } from './termos.js';
import { limparDadosDaApi, lembrar, guardar, esquecer, resumo, musicaDaAba, guardarMusica } from './memoria.js';
import { lineModel, lineOn, lineMap, uRect, lineOrderText, drawLineEditor, openLinePop, lerRoteiro, linhaEm, drawRoteiroBar, escolhendo, escolherLinha, cancelarRepeticao, iniciarRoteiroLetra } from './roteiro-letra.js';
import { lerp, timeMap, isScore, tempoNow, tempoUi, scoreMap, mRect, iniciarTempo } from './tempo.js';
import { iniciarMetronomo, metronomoLigado, metronomoTocando, metronomoLugar, metronomoAlterna, metronomoIr, metronomoInfo, sairDoMetronomo } from './metronomo.js';
import { lyrCheck } from './letra.js';
import { readRows, findStaves, orderText } from './partitura.js';
import { gTok, gExp, gFolder, setGFolder, driveSrc, driveOpen, driveStart, iniciarDrive } from './drive.js';
import { contando, pararContagem } from './contagem.js';
import { abrirTab, fecharTab, iniciarTab, T, tabTocando, tabPlayPause, tabZoom } from './tab.js';
import { iniciarAfinador } from './afinador.js';
import { iniciarCifraTexto, fecharTexto, textoAberto, seguirTexto, pararTexto, letraPct, mudarLetra, imprimirTexto, baixarTexto, avisoTom } from './cifra-texto.js';
import { iniciarDicionario, fecharPop } from './dicionario.js';
import { iniciarCampo } from './campo-harmonico.js';
import { iniciarAnotacoes, desenharAnotacoes, pararAnotar, anotando } from './anotacoes.js';
import { acharAcordesDaPagina, girarAcordes } from './acordes-na-pagina.js';
import { iniciarNuvem, logado, arquivosMudaram } from './nuvem.js';


/* ---------- PDF ---------- */
/* S = a cifra aberta (criada em showDoc; campos descritos em DOCUMENTACAO.md). openTok sobe a cada cifra aberta:
   trabalho assíncrono de uma cifra anterior compara o tok e desiste. plSkipFind = nome do PDF aberto por causa de
   uma música (playlist, YouTube, pasta de MP3), que por isso não deve disparar a busca automática da música. */
export let pdfUrl = null, docP = null, S = null, openTok = 0, plSkipFind = null;
/* a tela inicial ("Solte aqui o PDF da cifra"), para voltar a ela quando a cifra aberta é excluída */
const VIEW0 = $('view').innerHTML;
/* para os módulos (um import não pode ser reatribuído de fora) */
export const setPlSkipFind = v => { plSkipFind = v; };
/* o hash garante que o arquivo do CDN é o esperado (mudou a versão, muda o hash: openssl dgst -sha512 -binary | base64) */
const PDFJS_HASH = 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==';
async function pdfjs() {
  if (!window.pdfjsLib) await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.integrity = PDFJS_HASH; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => no(new Error('Não foi possível carregar o leitor de PDF. Verifique a internet.')); document.head.append(s);
  });
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return pdfjsLib;
}
export async function openPdf(file) {
  if (!file || !isCifra(file)) return;
  /* tab do Guitar Pro ou MusicXML: o js/tab.js desenha no lugar do PDF (a música da coluna não muda) */
  parUi(file.name);
  if (telaPequena()) side(false);
  /* a busca que esperava o player do Spotify conectar era da cifra anterior */
  setPendingAuto(null);
  if (isTab(file)) { abrirTabAqui(file); return; }
  /* saindo de uma tab: os botões dela voltam do menu do modo estudo antes de ela fechar */
  if (T) { zSet(false); fecharTab(); }
  const tok = ++openTok;
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(file);
  nomeTopo(file.name);
  loopReset();
  lastGuess = { title: '', artist: '' };
  cifraArq = file; abasDaCifra = new Set([curTab]);
  const fromMusic = plSkipFind === file.name;
  if (fromMusic) plSkipFind = null;
  /* o que já tocava antes de abrir a cifra à mão não vira a música dela (ver o laço de musKey) */
  musAntes = !fromMusic && cur().playing() ? musicaChave() : '';
  /* a música que você tocou com esta cifra da última vez volta (sem nova busca) */
  const back = !fromMusic && musicaVolta(musicaDaAba(file.name, curTab));
  /* cifra aberta à mão: procura o áudio dela (mesmo nome na pasta da cifra, ou na lista de músicas do modo Áudio) */
  let a = fromMusic || back ? null : audioByName.get(stem(file.name));
  const ai = !fromMusic && !back && !a ? audioForSheet(file.name) : null;
  if (a) loadAudio(a, true);
  else if (ai && curTab === 'file') aPlay(ai, false);
  /* isEvalSupported: false é segurança: no pdf.js antes do 4.2.67 um PDF malicioso roda código na página (CVE-2024-4367)
     e poderia ler as sessões da nuvem, do Spotify e do Drive */
  /* fontExtraProperties: traz o nome de cada sinal da fonte, que o desenhos.js usa para ler o # e o b do LilyPond */
  docP = file.arrayBuffer().then(async buf => (await pdfjs()).getDocument({ data: buf, isEvalSupported: false, fontExtraProperties: true }).promise);
  if (back) guess(file).then(g => { if (tok === openTok) lastGuess = g; });
  else if (!fromMusic && !(ai && curTab === 'file')) autoFind(file);
  let doc;
  try { doc = await docP; } catch (err) {
    avisarErro('abrir-pdf', err);
    /* solta a cifra anterior: sem isso as barras dela ficavam na tela e a música desta era guardada nela */
    if (tok === openTok) { soltarPdf(); $('view').innerHTML = '<div class="drop"><b>Não deu para abrir o PDF</b><span>' + esc(ERRO_PDF[err.name] || err.message || err) + '</span></div>'; }
    return;
  }
  if (tok !== openTok) return;
  showDoc(doc, file.name, tok);
  contar('cifra', file.name === DEMO.name + '.pdf' ? 'exemplo' : 'pdf');
}
/* os motivos mais comuns, que o pdf.js diz em inglês */
const ERRO_PDF = { InvalidPDFException: 'O arquivo está estragado ou não é um PDF.', PasswordException: 'O PDF tem senha. Salve uma cópia sem senha e abra de novo.' };
export const isAudio = f => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus)$/i.test(f.name);
let audioByName = new Map();
/* ---------- Memória por cifra (js/memoria.js) ---------- */
/* põe de volta a música guardada para a cifra na aba que está aberta (nunca troca de aba);
   false se não der (ex.: o MP3 não está mais aberto), e aí a busca normal segue */
function musicaVolta(m) {
  if (!m?.aba) return false;
  if (m.aba === 'yt' && m.id) { ytAbrir({ id: m.id, title: m.title || '', ch: m.ch || '', meta: m.meta || null }); return true; }
  if (m.aba === 'prem' && m.uri && store.get('ce_tok')) { if (deviceId) playUri(m.uri, true); else setPendingAuto({ uri: m.uri }); return true; }
  if (m.aba === 'link' && m.uri) { linkAbrir(m.uri); return true; }
  if (m.aba === 'file' && m.nome) {
    const it = aItems.find(x => x.file.name === m.nome);
    if (it) { aPlay(it, false); return true; }
    const f = [...audioByName.values()].find(x => x.name === m.nome);
    if (f) { loadAudio(f, true); return true; }
  }
  return false;
}
/* a música que está carregada agora, no formato guardado */
function musicaAgora() {
  if (curTab === 'yt') return yId ? { aba: 'yt', id: yId, title: $('yTitle').textContent, meta: yMeta.title ? yMeta : null } : null;
  if (curTab === 'prem') return pUri ? { aba: 'prem', uri: pUri, title: [pMeta.title, pMeta.artist].filter(Boolean).join(' - ') } : null;
  if (curTab === 'link') return linkUri ? { aba: 'link', uri: linkUri, title: eMeta.title || '' } : null;
  return fName && au.src ? { aba: 'file', nome: fName } : null;
}
/* a música que tocou 5 s com a cifra aberta fica sendo a música dela. musAntes = a que já tocava quando a cifra foi
   aberta à mão: é da cifra anterior, e só passa a valer se a pessoa pausar e tocar de novo. */
let musKey = '', musT = 0, musAntes = '';
const musicaChave = () => { const m = musicaAgora(); return m ? m.id || m.uri || fUrl : ''; };
setInterval(() => {
  /* vale também para a tab que toca com a música (som "Com a música", ver tab.js) */
  const nome = S?.name || (T?.som === 'musica' ? T.name : null);
  if (!nome || !cur().playing()) return;
  /* outra cifra está sendo aberta: a música já é dela, e S ainda é a anterior */
  if (cifraArq && cifraArq.name !== nome) return;
  const m = musicaAgora(); if (!m) return;
  if (musAntes) { if (musAntes === musicaChave()) return; musAntes = ''; }
  const k = nome + '|' + (m.id || m.uri || m.nome);
  if (k !== musKey) { musKey = k; musT = 0; }
  if (++musT === 5) { guardarMusica(nome, m); contar('musica', m.aba); }
}, 1000);
/* nome da cifra no título do cabeçalho, sem a extensão. No celular ele toma o lugar de "Cifra Expert" (css: .name.nada) */
export function nomeTopo(nome) {
  $('pdfName').textContent = nome ? semExt(nome) : 'Nenhuma cifra aberta';
  $('pdfName').title = nome;
  $('pdfName').classList.toggle('nada', !nome);
}
const menuOpen = v => { $('pickMenu').hidden = !v; $('pickBtn').setAttribute('aria-expanded', v); };
$('pickBtn').onclick = e => { e.stopPropagation(); menuOpen($('pickMenu').hidden); };
document.addEventListener('click', () => menuOpen(false));
$('pickFile').onclick = () => $('pdfInput').click();
$('pickDir').onclick = () => $('dirInput').click();
/* botões da tela inicial. Escuta no #view porque o conteúdo dele é refeito ao fechar uma cifra */
const INICIO = { dropFile: 'pickFile', dropDir: 'pickDir', dropDrive: 'pickDrive', dropDemo: 'wDemo' };
$('view').addEventListener('click', e => { const alvo = INICIO[e.target.closest('button')?.id]; if (alvo) $(alvo).click(); });
/* quem já tem cifras na lista não está abrindo a primeira */
function telaInicial() { const b = document.querySelector('#drop:not(.need)>b'); if (b) b.textContent = treeItems.length ? 'Abra uma cifra' : 'Abra sua primeira cifra'; }
/* PDF avulso: abre e entra na árvore (pasta "Enviadas pelo app"), igual ao arrastar */
async function avulso(f) {
  openPdf(f);
  if (!await guardarNaArvore(f)) flash('Não deu para guardar a cifra no navegador; ela some da lista ao recarregar a página.');
}
const NAO_ABRE = 'O app não abre esse tipo de arquivo. Use PDF, Guitar Pro ou MusicXML.';
$('pdfInput').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (isCifra(f)) avulso(f); else flash(NAO_ABRE); };
$('dirInput').onchange = e => { const l = [...e.target.files].map(f => ({ path: f.webkitRelativePath || f.name, file: f })); e.target.value = ''; abrirPasta(l); };

/* barra lateral. No celular ela cobre a cifra (css: .side em telas pequenas), então fecha sozinha ao abrir uma cifra */
const telaPequena = () => matchMedia('(max-width:520px),(max-height:500px)').matches;
export let curPath = null;
export const setCurPath = v => { curPath = v; };
export function side(show) {
  $('side').hidden = !show;
  $('sideBtn').setAttribute('aria-expanded', show);
  store.set('ce_side', show ? '1' : '0');
}
$('sideBtn').onclick = () => side($('side').hidden);
if (store.get('ce_side') === '1') side(true);

export let treeItems = [];
/* ---------- Cifras enviadas: ficam guardadas neste navegador (IndexedDB) ----------
   A chave (`name` no store `up`) diz de onde a cifra veio: só o nome do arquivo = avulsa, vai para "Enviadas pelo
   app"; caminho com barra ("Samba/G/Espelho.pdf") = veio numa pasta enviada. Nome de arquivo não pode ter barra,
   então as duas não se confundem, e a mesma chave serve para a nuvem (nuvem.js).
   Os MP3 da pasta ficam no mesmo store (upAudios), para o pareamento pelo nome continuar valendo ao recarregar. */
const UP_DIR = 'Enviadas pelo app';
let upItems = [], upAudios = [];
const pastaDe = chave => chave.includes('/') ? chave.split('/')[0] : '';
const upDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('cifra-expert', 2);
  r.onupgradeneeded = () => { for (const [n, k] of [['up', 'name'], ['tree', 'k']]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: k }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function upAll() {
  try { const db = await upDb(); return await new Promise(ok => { const q = db.transaction('up').objectStore('up').getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); }); } catch { return []; }
}
/* null = não existe. Falha de leitura vira erro, e não null: a nuvem apagaria da conta uma cifra que ainda está aqui */
async function upGet(name) {
  const db = await upDb();
  return new Promise((ok, no) => { const q = db.transaction('up').objectStore('up').get(name); q.onsuccess = () => ok(q.result || null); q.onerror = () => no(q.error); });
}
/* grava ou apaga vários de uma vez: ou vai tudo, ou nada (sem espaço, a transação inteira é desfeita) */
async function upTx(fn) {
  try { const db = await upDb(); await new Promise((ok, no) => { const t = db.transaction('up', 'readwrite'); fn(t.objectStore('up')); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); return true; } catch { return false; }
}
const upDel = (...names) => upTx(o => { for (const n of names) o.delete(n); });
/* at: quando a cifra foi enviada; a que vem da nuvem (nuvem.js) guarda o do aparelho que enviou */
const upSave = (file, at = Date.now(), chave = file.name) => upTx(o => o.put({ name: chave, blob: file, at }));
async function mesmoArquivo(a, b) {
  if (a.size !== b.size) return false;
  const [x, y] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map(v => new Uint8Array(v));
  return x.every((v, i) => v === y[i]);
}
/* Pasta do aparelho (escolhida ou arrastada): aparece na hora e fica guardada, junto das que já estavam.
   Reenviar a mesma pasta troca as cifras que mudaram e acrescenta as novas; as que saíram da pasta ficam, porque
   sumir com cifra sem a pessoa pedir seria pior do que sobrar uma. */
async function abrirPasta(lista) {
  /* arquivos ocultos (ex.: "._Espelho.pdf", que o Mac cria em pendrives) não são cifras */
  lista = lista.filter(i => !i.file.name.startsWith('.') && (isCifra(i.file) || isAudio(i.file)));
  const cifras = lista.filter(i => isCifra(i.file)), audios = lista.filter(i => isAudio(i.file));
  driveSrc(null); treeDel();
  if (!cifras.length) { buildTree(lista); flash('Nenhuma cifra nem tab nessa pasta.'); return; }
  const chaves = new Set(lista.map(i => i.path)), pasta = pastaDe(cifras[0].path);
  const outros = l => l.filter(u => !chaves.has(u.name));
  const novos = l => l.map(i => ({ name: i.path, file: i.file }));
  upItems = outros(upItems).concat(novos(cifras)); upAudios = outros(upAudios).concat(novos(audios));
  /* reenviar a pasta traz de volta o que tinha sido oculto nela quando as pastas ainda não eram guardadas */
  const oc = ocultas(), ocFica = oc.filter(p => !chaves.has(p));
  if (ocFica.length < oc.length) setOcultas(ocFica);
  pastaNova = pasta;
  buildTree([]);
  /* a cifra igual à que já está guardada mantém a data: assim ela não sobe de novo para a nuvem */
  const velhas = new Map((await upAll()).map(r => [r.name, r])), mudou = [];
  let salvou = true;
  try {
    for (const i of cifras) { const v = velhas.get(i.path); if (!v || !await mesmoArquivo(v.blob, i.file)) mudou.push(i); }
  } catch { salvou = false; /* o arquivo sumiu ou não deu para ler */ }
  const at = Date.now(), gravar = l => upTx(o => { for (const i of l) o.put({ name: i.path, blob: i.file, at }); });
  if (!salvou || !await gravar(mudou)) {
    /* sem espaço: a pasta fica aberta só até recarregar, como uma pasta comum */
    upItems = outros(upItems); upAudios = outros(upAudios);
    buildTree(lista);
    flash('Não deu para guardar a pasta neste navegador (falta espaço?). Ela some da lista ao recarregar a página.');
    return;
  }
  /* os áudios vão à parte: são grandes, e a falta de espaço para eles não pode impedir de guardar as cifras */
  const comAudio = !audios.length || await gravar(audios);
  arquivosMudaram(mudou.map(i => i.path));
  const varias = new Set(cifras.map(i => i.path.split('/')[0])).size > 1; /* soltas juntas na tela */
  flash((varias ? 'Pastas guardadas' : pasta ? 'Pasta “' + pasta + '” guardada' : 'Cifras guardadas') + (logado() ? ' aqui e indo para a sua conta.' : ' neste navegador.') + (comAudio ? '' : ' Os áudios dela não couberam.'));
}
/* tira cifras enviadas de vez: da lista, do navegador e da conta */
async function apagarEnviadas(chaves) {
  const fora = new Set(chaves);
  upItems = upItems.filter(u => !fora.has(u.name));
  treeItems = treeItems.filter(i => !(i.up && fora.has(i.chave)));
  /* enviada de novo um dia, ela entra na pasta de onde veio, e não na que tinha sido movida */
  for (const c of chaves) if (store.get(PASTA + c) != null) store.set(PASTA + c, null);
  await upDel(...chaves);
  arquivosMudaram(chaves);
  limparAudios();
}
/* pasta que ficou sem nenhuma cifra: os MP3 dela saem também (não aparecem na árvore, só ocupariam espaço) */
function limparAudios() {
  const vivas = new Set(upItems.map(u => pastaDe(u.name))), fora = upAudios.filter(a => !vivas.has(pastaDe(a.name)));
  if (!fora.length) return;
  upAudios = upAudios.filter(a => !fora.includes(a));
  upDel(...fora.map(a => a.name));
}
/* ---------- A árvore de cifras sobrevive ao recarregar a página ----------
   O login do Spotify troca de página (vai ao spotify.com e volta), e isso apagava a árvore da memória.
   Pasta do Google Drive: a lista (nomes e ids, sem os PDFs) fica guardada e volta sempre.
   Pasta do aparelho: já fica guardada no store `up`. Só a que não coube lá é guardada aqui, na hora de sair
   para o login, e volta uma vez, logo depois. */
const TREE_JUMP_MS = 15 * 60e3;
async function treeDb(mode, fn) {
  try { const db = await upDb(); return await new Promise(ok => { const t = db.transaction('tree', mode); const q = fn(t.objectStore('tree')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ok(null); }); } catch { return null; }
}
const treeDel = () => treeDb('readwrite', o => o.delete('cur'));
/* jump: a página vai ser trocada agora (login/sair do Spotify); guarda também a cifra aberta */
export function treeSave(jump) {
  const drive = !$('driveSrc').hidden && !!gFolder;
  /* as ocultas também são guardadas, para "Mostrar" trazê-las de volta depois do login */
  const todas = treeItems.concat(hidItems);
  /* só cifras enviadas: não há lista para guardar, mas na troca de página a cifra aberta precisa voltar */
  if (!todas.some(i => !i.up) && !(jump && curPath)) return drive ? Promise.resolve() : treeDel();
  const items = todas.filter(i => !i.up).map(i => ({
    path: i.orig, name: i.file.name, drive: i.drive,
    blob: i.file instanceof Blob && (!drive || jump && i.path === curPath) ? i.file : undefined
  }));
  const audio = drive ? [] : audiosBase;
  return treeDb('readwrite', o => o.put({ k: 'cur', src: drive ? 'drive' : 'local', folder: drive ? gFolder : null, at: Date.now(), jump: !!jump, curPath: jump ? curPath : null, side: !$('side').hidden, items, audio }));
}
/* antes de sair da página: guarda, mas sem segurar o login mais de 5 s */
export const treeSaveJump = () => Promise.race([treeSave(true), new Promise(ok => setTimeout(ok, 5000))]);
async function treeRestore() {
  const s = await treeDb('readonly', o => o.get('cur'));
  if (!s?.items) return false;
  const fresh = s.jump && Date.now() - s.at < TREE_JUMP_MS;
  if (s.src === 'local' && !fresh) { treeDel(); return false; }
  if (treeItems.some(i => !i.up)) return true; /* o usuário já abriu outra pasta enquanto isso */
  const items = s.items.map(i => ({ path: i.path, file: i.blob ? (i.blob instanceof File ? i.blob : new File([i.blob], i.name, { type: tipoDe(i.name) })) : { name: i.name, type: tipoDe(i.name) }, ...(i.drive ? { drive: i.drive } : {}) }));
  for (const f of s.audio || []) items.push({ path: '_/' + f.name, file: f });
  if (s.src === 'drive') { setGFolder(s.folder || gFolder); driveSrc(gFolder); } else driveSrc(null);
  buildTree(items);
  if (s.src === 'drive' && !s.items.length) $('dirName').textContent = gFolder.name + ' · nenhuma cifra';
  if (!s.side) side(false);
  const it = fresh && s.curPath && treeItems.find(i => i.path === s.curPath);
  if (it && !curPath && !pdfUrl) {
    curPath = it.path; renderTree();
    if (it.file instanceof Blob) openPdf(it.file);
    else if (gTok && gExp > Date.now() + 60e3) driveOpen(it);
  }
  if (s.src === 'local') treeDel(); else if (s.jump) treeSave();
  return true;
}
upAll().then(list => {
  /* o que entrou enquanto o banco era lido (pasta enviada, cifra da nuvem) é mais novo e fica */
  const ja = new Set(upItems.concat(upAudios).map(u => u.name));
  const lidos = list.filter(r => !ja.has(r.name)).map(r => { const n = r.name.split('/').pop(); return { name: r.name, file: new File([r.blob], n, { type: tipoDe(n) || r.blob.type }) }; });
  upItems = lidos.filter(u => isCifra(u.file)).concat(upItems);
  upAudios = lidos.filter(u => !isCifra(u.file)).concat(upAudios);
  if (treeItems.length) { juntarEnviadas(); contagem(); renderTree(true); }
  return treeRestore();
}).then(restored => {
  if (!restored && upItems.length && !treeItems.length) buildTreeQuiet();
});
function buildTreeQuiet() {
  const keep = $('side').hidden;
  buildTree([]); if (keep) side(false);
}
export function buildTree(items) {
  audiosBase = items.filter(i => i.file instanceof Blob && isAudio(i.file)).map(i => i.file);
  items = items.filter(i => isCifra(i.file));
  const oc = new Set(ocultas());
  for (const i of items) i.orig ||= i.path;
  hidItems = items.filter(i => oc.has(i.orig));
  items = items.filter(i => !oc.has(i.orig));
  treeItems = items.concat(treeItems.filter(i => i.up));
  juntarEnviadas();
  if (aItems.length) setTimeout(aRender);
  contagem();
  $('treeFilter').value = '';
  renderTree();
  side(true);
}
/* Refaz a parte das enviadas em treeItems a partir de upItems: elas entram junto de qualquer pasta do Drive aberta,
   as avulsas em "Enviadas pelo app" e as pastas com o nome delas. Reaproveita o objeto de cada cifra (o diálogo de
   excluir e a lista de áudios guardam referência a ele), põe as cifras movidas na pasta escolhida (pastas.js) e
   corrige o curPath quando o caminho da cifra aberta muda. `orig` é o caminho de origem; `path`, onde ela aparece. */
let audiosBase = [], pastaNova = '';
function juntarEnviadas() {
  const base = treeItems.filter(i => !i.up), velhas = new Map(treeItems.filter(i => i.up).map(i => [i.chave, i]));
  const aberta = treeItems.find(i => i.path === curPath);
  const root = (base[0] || hidItems[0])?.path.split('/')[0] || 'Cifras';
  treeItems = base.concat(upItems.map(u => Object.assign(velhas.get(u.name) || { up: true, chave: u.name }, { orig: root + '/' + (pastaDe(u.name) ? '' : UP_DIR + '/') + u.name, file: u.file })));
  aplicarPastas(treeItems, store.get);
  if (aberta) curPath = aberta.path;
  audioByName = new Map(upAudios.map(a => a.file).concat(audiosBase).map(f => [stem(f.name), f]));
}
const treeWords = () => fold($('treeFilter').value).split(' ').filter(Boolean);
/* manter: a lista mudou sozinha (nuvem) ou por excluir; as pastas que estavam abertas continuam abertas */
/* o tom do fim do nome ("Espelho - G") ou da pasta ("Tonalidade de G") vira uma etiqueta à direita: assim ele não some quando o nome é comprido */
const nomeETom = (arq, words, it) => {
  const [nome, noNome] = separaTom(semExt(arq)), tom = noNome || tomPelaPasta(it);
  return `<span class="nm">${hiName(nome, words)}</span>` + (tom ? `<span class="tom" title="Tom: ${esc(tom)}">${hiName(tom, words)}</span>` : '');
};
/* tom que a pasta da cifra aberta indica (cifra-texto.js) */
export function tomDaPastaAberta() {
  const it = treeItems.find(i => i.path === curPath);
  return it ? tomPelaPasta(it) : tomDaPasta((curPath || '').split('/').slice(0, -1));
}
/* cifras enviadas que aparecem dentro de uma pasta de primeiro nível: as movidas para outro lugar não contam */
const enviadasEm = pasta => treeItems.filter(i => i.up && pastaAtual(i).split('/')[0] === pasta);
export function renderTree(manter) {
  const abertas = new Set(manter === true ? [...$('tree').querySelectorAll('details[open]')].map(d => d.dataset.p) : []);
  const words = treeWords(), f = words.length > 0;
  const list = treeItems.filter(i => !f || (k => words.every(w => k.includes(w.length > 2 ? w : ' ' + w)))(' ' + fold(semExt(i.path.split('/').slice(1).join('/')) || i.file.name) + ' '));
  $('treeFilterX').hidden = !$('treeFilter').value;
  $('treeCount').textContent = f && list.length ? list.length + ' de ' + treeItems.length + ' cifra' + (treeItems.length > 1 ? 's' : '') : '';
  const root = { d: {}, f: [] };
  for (const it of list) {
    const parts = it.path.split('/').slice(1);
    const name = parts.pop() || it.file.name;
    let n = root;
    for (const p of parts) n = n.d[p] ||= { d: {}, f: [] };
    n.f.push({ name, it });
  }
  /* a pasta da cifra aberta já vem aberta, para ela aparecer marcada (ex.: a que acabou de ser solta na tela) */
  const aberta = curPath ? curPath.split('/').slice(1, -1) : [];
  /* pasta enviada: tem lixeira, e já vem aberta se é a única da lista ou se acabou de chegar */
  const pastas = new Set(upItems.map(u => pastaDe(u.name)).filter(p => p && enviadasEm(p).length)), so = pastas.size === 1 && !treeItems.some(i => !i.up);
  const html = (n, nivel = 0, noCaminho = true, pai = '') => '<ul>' +
    Object.keys(n.d).sort(byName).map(k => {
      const c = noCaminho && aberta[nivel] === k, p = pai + '/' + k, env = !nivel && pastas.has(k);
      const abre = f || c || abertas.has(p) || env && !manter && (so || k === pastaNova);
      return `<li><details data-p="${esc(p)}"${abre ? ' open' : ''}><summary>${hiName(k, words)}${env ? `<button class="fx" data-pasta="${esc(k)}" aria-label="Excluir a pasta ${esc(k)}" title="Excluir a pasta">${LIXO}</button>` : ''}</summary>${html(n.d[k], nivel + 1, c, p)}</details></li>`;
    }).join('') +
    n.f.sort((a, b) => byName(a.name, b.name)).map(x => { const i = treeItems.indexOf(x.it), nm = esc(semExt(x.name)), tb = isTab(x.it.file); return `<li class="fi"><button class="f${tb ? ' tab' : ''}${x.it.path === curPath ? ' on' : ''}" data-i="${i}" title="${esc(x.name)}">${tb ? ICO_TAB : ICO_PDF}${nomeETom(x.name, words, x.it)}</button><button class="fx" data-i="${i}" aria-label="Excluir ${nm}" title="Excluir da lista">${LIXO}</button></li>`; }).join('') +
    '</ul>';
  telaInicial();
  if (!$('fxPop').hidden) fxFechar();
  $('tree').innerHTML = list.length ? html(root) : '<p class="empty">' + (treeItems.length ? `Nenhuma cifra com “${esc($('treeFilter').value.trim())}”.` : 'Nenhuma cifra nem tab nessa pasta.') + '</p>';
}
$('treeFilter').oninput = () => renderTree();
const treeClear = () => { $('treeFilter').value = ''; renderTree(); };
$('treeFilterX').onclick = () => { treeClear(); $('treeFilter').focus(); };
const treeBtns = () => [...$('tree').querySelectorAll('button.f')].filter(b => b.offsetParent);
/* Enter abre a primeira cifra encontrada (e fecha o teclado no celular); Esc limpa; ↓ vai para os resultados */
$('treeFilter').addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.stopPropagation(); if ($('treeFilter').value) treeClear(); else $('treeFilter').blur(); }
  else if (e.key === 'Enter') { e.preventDefault(); const b = treeBtns()[0]; if (b) { b.click(); $('treeFilter').blur(); } }
  else if (e.key === 'ArrowDown') { const b = treeBtns()[0]; if (b) { e.preventDefault(); b.focus(); } }
});
$('tree').addEventListener('keydown', e => {
  if (e.target.matches('button.f') && e.key === 'Delete') { e.preventDefault(); excluirPedir(treeItems[+e.target.dataset.i]); return; }
  if (!e.target.matches('button.f') || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  e.preventDefault();
  const bs = treeBtns(), i = bs.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
  if (i < 0) $('treeFilter').focus(); else bs[Math.min(i, bs.length - 1)]?.focus();
});
/* ---------- Excluir cifra da árvore ----------
   Lixeira na linha (no computador, ao passar o mouse), menu da linha (⋮ no celular/tablet, clique direito no
   computador) ou tecla Delete. Sempre pergunta antes.
   Cifra enviada (avulsa ou de uma pasta) é apagada do navegador e da conta de verdade; a pasta enviada inteira também
   pode ser (lixeira na linha da pasta). O arquivo original no aparelho não é tocado. Cifra do Google Drive:
   o app não pode apagar o arquivo, então ela só fica oculta (lembrado em `ce_ocultas`,
   pelo caminho) e o botão "Mostrar" embaixo da busca traz de volta. */
/* ícones da árvore: folha de cifra (PDF) e tablatura (Guitar Pro, MusicXML), para saber qual é qual */
const ICO_PDF = '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l5 5v15H6zm7 1.5V8h4.5zM8.5 12v1.5h8V12zm0 3.5V17h8v-1.5zm0 3.5v1.5h5V19z"/></svg>';
const ICO_TAB = '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v1.5H3zm0 4.5h18V11H3zM3 14h18v1.5H3zm0 4.5h18V20H3zM6.5 3.5h2.2v4.4H6.5zm6 4.5h2.2v4.4h-2.2zm-4 4.5h2.2v4.4H8.5zm8 4.5h2.2v4.4h-2.2z"/></svg>';
/* no celular (css) o ⋮ aparece no lugar da lixeira e o toque abre o menu #fxPop */
const LIXO = '<svg class="mv" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a2 2 0 100 4 2 2 0 000-4zm0 7a2 2 0 100 4 2 2 0 000-4zm0 7a2 2 0 100 4 2 2 0 000-4z"/></svg><svg class="lx" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 12H7zm4 2v8h1.5v-8zm2.5 0v8H14v-8z"/></svg>';
const OCULTAS = 'ce_ocultas';
let hidItems = [];
function ocultas() { try { const a = JSON.parse(store.get(OCULTAS) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
const setOcultas = a => store.set(OCULTAS, a.length ? JSON.stringify([...new Set(a)]) : null);
function contagem() {
  parUi();
  const n = treeItems.length, root = (treeItems[0] || hidItems[0])?.path.split('/')[0] || 'Cifras';
  $('dirName').textContent = n ? root + ' · ' + n + ' cifra' + (n > 1 ? 's' : '') : 'Nenhuma cifra nessa pasta';
  $('treeHid').hidden = !hidItems.length;
  $('treeHidN').textContent = hidItems.length === 1 ? '1 cifra oculta' : hidItems.length + ' cifras ocultas';
}
$('treeHid').querySelector('button').onclick = () => {
  const volta = new Set(hidItems.map(i => i.orig));
  setOcultas(ocultas().filter(p => !volta.has(p)));
  treeItems = treeItems.concat(hidItems); hidItems = [];
  juntarEnviadas();
  contagem(); renderTree();
  if (aItems.length) aRender();
};
/* delIt = o que o diálogo vai excluir: uma cifra da árvore ou { pasta: nome } */
let delIt = null;
const ONDE = () => logado() ? 'deste aparelho e da sua conta (some dos outros aparelhos também)' : 'deste aparelho';
const fxExcluir = x => x.dataset.pasta ? excluirPastaPedir(x.dataset.pasta) : excluirPedir(treeItems[+x.dataset.i]);
/* menu de uma linha da lista (mover e excluir): ⋮ em tela pequena ou de toque, clique direito, ou segurar o dedo.
   Com o dedo, excluir fica a dois toques, para não acertar a lixeira ao rolar */
const usaMenu = () => telaPequena() || matchMedia('(hover:none)').matches;
let fxDe = null;
const fxFechar = () => { fxDe?.setAttribute('aria-expanded', 'false'); fxDe = null; $('fxPop').hidden = true; };
function fxMenu(x) {
  if (fxDe === x) return fxFechar();
  fxFechar(); fxDe = x; x.setAttribute('aria-expanded', 'true');
  const p = $('fxPop'), r = x.getBoundingClientRect();
  $('fxMover').hidden = !!x.dataset.pasta;
  $('fxExcluir').textContent = x.dataset.pasta ? 'Excluir a pasta' : 'Excluir da lista';
  p.hidden = false;
  p.style.left = Math.max(8, r.right - p.offsetWidth) + 'px';
  p.style.top = (r.bottom + p.offsetHeight > innerHeight - 8 ? r.top - p.offsetHeight : r.bottom) + 'px';
  (x.dataset.pasta ? $('fxExcluir') : $('fxMover')).focus({ preventScroll: true });
}
$('fxPop').onclick = e => {
  const x = fxDe, b = e.target.closest('button');
  if (!x || !b) return;
  fxFechar();
  if (b.id === 'fxMover') pedirPasta(treeItems[+x.dataset.i]); else fxExcluir(x);
};
$('fxPop').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); const x = fxDe; fxFechar(); x?.focus(); } });
document.addEventListener('pointerdown', e => { if (fxDe && !e.target.closest?.('#fxPop,.fx')) fxFechar(); });
/* a lista rolou ou foi refeita: o menu ficaria solto, longe da linha dele */
$('tree').addEventListener('scroll', fxFechar);
function excluirPastaPedir(pasta) {
  const as = enviadasEm(pasta), n = as.length, d = $('delConfirm');
  /* avulsas movidas para cá: delas o app não sabe se existe outra cópia */
  const av = as.filter(i => !pastaDe(i.chave)).length;
  const drive = treeItems.some(i => !i.up && pastaAtual(i).split('/')[0] === pasta);
  delIt = { pasta };
  $('delConfirmT').textContent = 'Excluir esta pasta?';
  $('delName').textContent = pasta;
  $('delWhat').textContent = (n === 1 ? '1 cifra sai' : n + ' cifras saem') + ' da lista e ' + (n === 1 ? 'é apagada ' : 'são apagadas ') + ONDE() + '. Os arquivos originais, na sua pasta, continuam lá. O que o app guardou delas (músicas, marcas, Roteiros) volta se você enviar a pasta de novo.'
    + (av ? (av === 1 ? ' Uma delas foi enviada avulsa e movida para cá' : ' ' + av + ' delas foram enviadas avulsas e movidas para cá') + ': o app não tem como trazer de volta.' : '')
    + (drive ? ' As cifras do Google Drive que estão nela continuam na lista.' : '');
  $('delMemBox').hidden = true; $('delMem').checked = false;
  $('delOk').textContent = 'Excluir';
  d.returnValue = ''; d.showModal();
}
function excluirPedir(it) {
  if (!it) return;
  delIt = it;
  $('delConfirmT').textContent = 'Excluir esta cifra?';
  const d = $('delConfirm'), name = it.file.name, mem = resumo(name);
  /* outra cifra com o mesmo nome usa a mesma memória: aí não vem marcado para não apagar a dela */
  const outra = treeItems.concat(hidItems).some(i => i !== it && i.file.name === name);
  $('delName').textContent = semExt(name);
  $('delWhat').textContent = it.up ? 'Ela sai da lista e é apagada ' + ONDE() + '.' + (pastaDe(it.chave) ? ' O arquivo original, na sua pasta, continua lá.' : ' Não dá para desfazer.')
    : 'Ela some da lista. O arquivo continua ' + (it.drive ? 'no seu Google Drive' : 'na sua pasta') + '; para trazer de volta, toque em “Mostrar” embaixo da busca.';
  $('delMemBox').hidden = !mem.length;
  /* cifra de uma pasta enviada: o arquivo continua na pasta da pessoa e pode voltar, então a memória fica */
  $('delMem').checked = mem.length > 0 && it.up && !pastaDe(it.chave) && !outra;
  $('delMemList').innerHTML = mem.map(x => '<li>' + esc(x) + '</li>').join('');
  $('delOk').textContent = it.up ? 'Excluir' : 'Tirar da lista';
  d.returnValue = ''; d.showModal();
}
$('delConfirm').addEventListener('close', async () => {
  const it = delIt; delIt = null;
  if ($('delConfirm').returnValue !== 'ok' || !it) return;
  if (it.pasta) {
    const aberta = treeItems.find(i => i.path === curPath);
    const fora = enviadasEm(it.pasta);
    await apagarEnviadas(fora.map(i => i.chave));
    if (fora.includes(aberta)) { curPath = null; fecharCifra(); }
    contagem(); renderTree(true);
    if (aItems.length) aRender();
    flash('Pasta excluída.');
    return;
  }
  if (!treeItems.includes(it)) return;
  const name = it.file.name;
  if ($('delMem').checked && !$('delMemBox').hidden) {
    if (S?.name === name) fecharTexto();
    esquecer(name);
    if (S?.name === name) { loopReset(); musKey = ''; }
  }
  treeItems = treeItems.filter(i => i !== it);
  if (it.up) await apagarEnviadas([it.chave]);
  else { hidItems.push(it); setOcultas(ocultas().concat(it.orig)); treeSave(); }
  /* a cifra excluída que estava aberta fecha: a tela volta para "Solte aqui o PDF da cifra" */
  if (curPath === it.path) { curPath = null; fecharCifra(); }
  contagem(); renderTree(true);
  if (aItems.length) aRender();
  flash(it.up ? 'Cifra excluída.' : 'Cifra tirada da lista.');
});
/* fecha a cifra aberta: para a música dela, sai do modo estudo e volta à tela inicial do #view */
function fecharCifra() {
  /* para qualquer player que esteja tocando, não só o da aba atual (a aba pode ter mudado sozinha) */
  if (!au.paused) au.pause();
  if (sdk && pPlaying) sdk.pause();
  if (eCtl && !ePaused) eCtl.pause();
  if (yPlayingNow()) yToggle();
  fecharTab(); soltarPdf(); parUi('');
  ++openTok;
  nomeTopo('');
  $('view').innerHTML = VIEW0; telaInicial();
}
/* solta o PDF aberto (S) e esconde as barras dele, sem mexer na música nem na tela */
function soltarPdf() {
  fecharTexto(); pararAnotar();
  zSet(false); setMarking(false); setEditing(false); loopReset();
  S = null; docP = null; cifraArq = null; musKey = '';
  if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null; }
  $('pdfbar').hidden = $('toggles').hidden = $('status').hidden = $('helpBtn').hidden = true;
  $('thumbs').hidden = true; $('thumbs').dataset.tok = ''; avisoTom();
}
/* abre uma tab (js/tab.js) no lugar do PDF. A música da coluna fica como está: nesta primeira etapa a tab
   toca com o som do próprio arquivo, e a rolagem, as marcas e o Roteiro do PDF não valem para ela. */
function abrirTabAqui(file) {
  soltarPdf();
  const tok = ++openTok;
  nomeTopo(file.name);
  abrirTab(file, tok, t => t === openTok);
}
$('tree').addEventListener('contextmenu', e => {
  const b = e.target.closest('button.f');
  if (!b) return;
  e.preventDefault();
  /* no Android, segurar o dedo também dispara este evento: ali quem abre o menu é o soltar (mover.js) */
  if (!arrastando()) fxMenu(b.parentElement.querySelector('.fx'));
});
/* ---------- Mover cifra de pasta (mover.js, pastas.js) ---------- */
let movendo = false;
function moverPara(it, destino) {
  if (destino === pastaAtual(it)) return;
  const nome = semExt(it.file.name), novo = semRaiz(caminhoEm(it, destino));
  if (treeItems.some(i => i !== it && semRaiz(i.path) === novo)) { flash('Já existe uma cifra “' + nome + '” em “' + nomePasta(destino) + '”. Ela não foi movida.'); return; }
  movendo = true;
  store.set(chavePasta(it), destino === pastaOriginal(it) ? null : destino);
  movendo = false;
  juntarEnviadas(); contagem(); renderTree(true);
  if (aItems.length) aRender();
  flash(pastaAtual(it) === destino ? '“' + nome + '” foi para “' + nomePasta(destino) + '”.' : 'Não deu para guardar a mudança neste navegador (falta espaço?).');
}
const pedirPasta = iniciarMover({ item: b => treeItems[+b.dataset.i], itens: () => treeItems, mover: moverPara, menu: b => fxMenu(b.parentElement.querySelector('.fx')) });
/* movida em outro aparelho: a mudança chega pela nuvem */
observarStore(k => { if (!movendo && k.startsWith(PASTA) && treeItems.length) redesenhar(); });
/* PDF ou tab avulsa (solta na tela, "Abrir arquivo" ou enviada pela playlist): entra na pasta "Enviadas pelo app"
   e fica guardado no navegador, para continuar na árvore depois de recarregar ou fechar o app.
   Devolve false se o navegador não deixou guardar (ela fica na árvore só até recarregar). */
export async function guardarNaArvore(file) {
  const saved = await upSave(file);
  if (saved) arquivosMudaram([file.name]);
  upItems = upItems.filter(u => u.name !== file.name).concat({ name: file.name, file });
  juntarEnviadas();
  contagem();
  if (!telaPequena()) side(true);
  curPath = treeItems.find(i => i.up && i.chave === file.name).path; $('treeFilter').value = ''; renderTree();
  if (aItems.length) aRender();
  return saved;
}
/* cifra enviada em outro aparelho que chegou pela nuvem (nuvem.js): entra na árvore sem abrir nem mudar a seleção */
function upChegou(file, chave) {
  upItems = upItems.filter(u => u.name !== chave).concat({ name: chave, file });
  redesenhar();
}
/* cifra enviada apagada em outro aparelho: some daqui também (se estiver aberta, fecha) */
function upSumiu(chave) {
  upItems = upItems.filter(u => u.name !== chave);
  const it = treeItems.find(i => i.up && i.chave === chave);
  if (it && curPath === it.path) { curPath = null; fecharCifra(); }
  limparAudios();
  redesenhar();
}
/* uma pasta chega da nuvem cifra por cifra: a lista é redesenhada no máximo a cada 300 ms */
let tRedes = 0;
function redesenhar() {
  tRedes ||= setTimeout(() => {
    tRedes = 0;
    if (arrastando()) { redesenhar(); return; }
    if (!treeItems.length && !hidItems.length) { buildTreeQuiet(); return; }
    juntarEnviadas(); contagem(); renderTree(true);
    if (aItems.length) aRender();
  }, 300);
}
$('tree').onclick = e => {
  const x = e.target.closest('button.fx');
  /* a lixeira da pasta fica dentro do <summary>: sem o preventDefault, o clique também abriria/fecharia a pasta */
  if (x) { e.preventDefault(); if (usaMenu()) fxMenu(x); else fxExcluir(x); return; }
  const b = e.target.closest('button.f');
  if (!b) return;
  abrirItem(treeItems[+b.dataset.i]);
};
/* abre uma cifra ou tab da árvore (clique na lista, ou "Ver a tab"/"Ver a cifra") */
function abrirItem(it) {
  if (!it) return;
  curPath = it.path;
  $('tree').querySelectorAll('.f.on').forEach(x => x.classList.remove('on'));
  $('tree').querySelector(`.f[data-i="${treeItems.indexOf(it)}"]`)?.classList.add('on');
  if (it.drive && !(it.file instanceof Blob)) { parUi(it.file.name); driveOpen(it); } else openPdf(it.file);
}
/* ---------- Cifra e tab da mesma música ----------
   Se a árvore tem um PDF e uma tab com o mesmo nome, a barra de um oferece abrir o outro ("Ver a tab" /
   "Ver a cifra"). Confere de novo quando a árvore muda (pasta nova, cifra enviada ou excluída). */
let parIt = null, parNome = '';
function parUi(nome) {
  if (nome !== undefined) parNome = nome;
  parIt = parNome ? parDe(treeItems, parNome) : null;
  $('pdfPar').hidden = $('tabPar').hidden = !parIt;
}
$('pdfPar').onclick = $('tabPar').onclick = () => abrirItem(parIt);

/* arrastar arquivo ou pasta */
async function walk(entry, out) {
  if (entry.isFile) { out.push({ path: entry.fullPath.replace(/^\//, ''), file: await new Promise((ok, no) => entry.file(ok, no)) }); return; }
  const rd = entry.createReader();
  for (;;) {
    const batch = await new Promise((ok, no) => rd.readEntries(ok, no));
    if (!batch.length) break;
    for (const e of batch) await walk(e, out);
  }
}
document.addEventListener('dragover', e => { e.preventDefault(); $('drop')?.classList.add('on'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop')?.classList.remove('on'); });
document.addEventListener('drop', async e => {
  e.preventDefault(); $('drop')?.classList.remove('on');
  /* pastas e arquivos podem vir juntos. Tudo é lido antes do primeiro await: depois dele o navegador esvazia o dataTransfer.
     Nos arquivos (files) as pastas também aparecem, como um arquivo com o nome delas: ficam de fora pelo índice */
  const itens = [...e.dataTransfer.items || []].map(i => ({ pasta: i.webkitGetAsEntry?.(), f: i.getAsFile?.() }));
  const pastas = itens.filter(i => i.pasta?.isDirectory).map(i => i.pasta);
  const fs = pastas.length ? itens.filter(i => !i.pasta?.isDirectory && i.f).map(i => i.f) : [...e.dataTransfer.files];
  const [primeira, ...outras] = fs.filter(isCifra), som = fs.find(isAudio);
  if (pastas.length) { const out = []; for (const p of pastas) await walk(p, out); await abrirPasta(out); }
  /* várias de uma vez: todas entram na lista e a primeira abre (por último, para ficar marcada na árvore) */
  for (const f of outras) await guardarNaArvore(f);
  if (primeira) avulso(primeira);
  else if (som) loadAudio(som);
  else if (fs.length && !pastas.length) flash(NAO_ABRE);
});

iniciarDrive();
iniciarTab();
/* ---------- Abas ---------- */
export let curTab = 'link';
export function tab(which) {
  curTab = which;
  for (const [t, b, p] of [['link', 'tabLink', 'paneLink'], ['yt', 'tabYt', 'paneYt'], ['prem', 'tabPrem', 'panePrem'], ['file', 'tabFile', 'paneFile']]) {
    $(b).setAttribute('aria-selected', t === which);
    $(p).hidden = t !== which;
  }
  if (which !== 'file') store.set('ce_tab', which);
  if (which !== 'link' && eCtl && !ePaused) eCtl.pause();
  if (which !== 'prem' && sdk && pPlaying) sdk.pause();
  if (which !== 'file' && !au.paused) au.pause();
  if (which !== 'yt' && yPlaying) yP?.pauseVideo();
  if (which === 'yt') ytEnsure();
  treinoLugar();
  rateUi();
}
/* no YouTube, o Treino fica logo abaixo do vídeo (antes dos resultados da busca e dos avisos); sem vídeo e nas
   outras abas, no fim da coluna. Só o Treino muda de lugar: mover o iframe do vídeo faria ele recarregar. */
export function treinoLugar() {
  const t = document.querySelector('.study'), noVideo = curTab === 'yt' && !$('ytBox').hidden;
  if (noVideo === !!t.closest('#paneYt')) return;
  if (noVideo) $('yLogo').before(t); else document.querySelector('.music').append(t);
}
/* troca de aba feita pelo usuário (as trocas que o próprio app faz já cuidam da música) */
function abaClicada(which) {
  tab(which);
  if (cifraArq && !abasDaCifra.has(which)) { abasDaCifra.add(which); musicaNaAba(which); }
}
/* ---------- Música da cifra em cada aba ----------
   Ao abrir a cifra, a música é procurada só na aba aberta. Trocando de aba com a cifra aberta, a outra aba
   também recebe a música dela, uma vez por cifra: a que ficou guardada para essa aba (memória por cifra)
   ou, se não houver, uma busca nova. Assim cada aba tem a sua e o usuário não precisa buscar à mão. */
export let cifraArq = null;
let abasDaCifra = new Set();
async function musicaNaAba(aba) {
  const file = cifraArq, tok = openTok;
  if (musicaVolta(musicaDaAba(file.name, aba))) return;
  if (aba === 'file') { const ai = audioByName.get(stem(file.name)) || audioForSheet(file.name); if (ai instanceof Blob) loadAudio(ai, true); else if (ai) aPlay(ai, false); return; }
  const g = lastGuess.title ? lastGuess : await guess(file);
  if (tok !== openTok || curTab !== aba || !g.title) return;
  lastGuess = g;
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  if (aba === 'yt') ytAuto(g);
  else if (aba === 'prem') { if (!store.get('ce_tok')) { premEntrar(q); return; } if (deviceId) runAuto(g); else { setPendingAuto(g); $('searchInput').value = q; } }
  else if (aba === 'link') {
    linkAviso('A busca automática usa o modo Spotify Premium. Aqui, <a style="color:var(--acc)" href="https://open.spotify.com/search/' + encodeURIComponent(q) + '">procure “' + esc(q) + '” no Spotify</a> e cole o link no campo acima.');
  }
}
/* sem entrar no Spotify, a aba Premium não tem como procurar: diz o que falta, na própria aba */
function premEntrar(q) { $('premMsg').textContent = 'Para ouvir “' + q + '” aqui, entre no Spotify. Sem Premium, use a aba YouTube.'; }
/* tab tocando "Com a música" (tab.js): procura a música dela como numa cifra aberta, uma vez por abertura.
   g = título e artista escritos no próprio arquivo, que valem mais que o nome do arquivo. */
export function musicaDaTab(file, g) {
  if (cifraArq === file) return;
  cifraArq = file; abasDaCifra = new Set([curTab]);
  lastGuess = g?.title ? g : { title: '', artist: '' };
  if (musicaVolta(musicaDaAba(file.name, curTab))) return;
  /* o MP3 de mesmo nome na pasta: aqui a pessoa pediu para tocar com a música, então a aba Áudio abre */
  const a = audioByName.get(stem(file.name));
  if (a) { abasDaCifra.add('file'); loadAudio(a); return; }
  const ai = audioForSheet(file.name);
  if (ai && curTab === 'file') { aPlay(ai, false); return; }
  autoFind(file, g);
}
$('tabLink').onclick = () => abaClicada('link');
$('tabYt').onclick = () => abaClicada('yt');
$('tabPrem').onclick = () => abaClicada('prem');
$('tabFile').onclick = () => abaClicada('file');

iniciarSpotifyLink();
iniciarSpotifyPremium();
/* ---------- Playlist: toca uma playlist sua e abre a cifra de cada música ---------- */
let plCur = null, plLastUri = null, plCache = null;
/* música da playlist sem cifra: a coluna da cifra mostra um convite para enviar o PDF */
let plWant = null;
export function plNeed(t) {
  plWant = { name: t.name, artist: (t.artists || []).map(a => a.name).join(', '), uri: t.uri };
  /* fecha a cifra ou a tab anterior com as barras dela (soltarPdf antes: ele devolve os botões que estão no menu do modo estudo) */
  soltarPdf(); fecharTab(); parUi('');
  if (telaPequena()) side(false);
  setPendingAuto(null);
  ++openTok; curPath = null;
  nomeTopo('Sem cifra: ' + t.name);
  if (treeItems.length) renderTree();
  $('view').innerHTML = `<div class="drop need" id="drop"><b>Faça o upload da cifra dessa música</b><span class="song">${esc(plWant.name)}${plWant.artist ? ' · ' + esc(plWant.artist) : ''}</span><span>O PDF entra na sua lista de cifras (pasta “${UP_DIR}”) e, da próxima vez que essa música tocar, abre sozinho.</span><button class="upBtn" type="button" id="upBtn">Enviar a cifra (PDF)</button></div>`;
  $('upBtn').onclick = () => $('upInput').click();
}
$('upInput').onchange = async e => {
  let file = e.target.files[0]; e.target.value = '';
  if (!file || !isPdf(file) || !plWant) return;
  /* se o nome do arquivo não lembrar a música, ele ganha o nome "Música - Artista.pdf" para casar sempre */
  if (!findSheetIn([{ path: file.name, file }], plWant.name, plWant.artist)) {
    const base = (plWant.name + (plWant.artist ? ' - ' + plWant.artist.split(',')[0] : '')).replace(/[\\/:*?"<>|]+/g, ' ').trim();
    file = new File([file], base + '.pdf', { type: 'application/pdf' });
  }
  const saved = await guardarNaArvore(file);
  plSay('“' + plWant.name + '”: cifra enviada e aberta.' + (saved ? '' : ' (Não deu para guardar no navegador; ela some ao recarregar a página.)'), true);
  plWant = null;
  if (plTracks?.length) { for (const t of plTracks) t.sheet = !!findSheet(t.name, plArtists(t)); if (plView === 'tracks') plRender(); }
  plSkipFind = file.name;
  openPdf(file);
};
/* procura na árvore o PDF da música: o nome do arquivo precisa ter todas as palavras do título; o artista desempata */
export function findSheet(title, artist) { return findSheetIn(treeItems, title, artist) || bestMatch(title + (artist ? ' - ' + artist : ''), treeItems, it => it.path.split('/').pop())?.x || null; }
/* anterior / próxima / aleatório: só com uma playlist tocando (música avulsa não tem fila) */
let plShuffle = false;
function plCtrls() {
  const on = !!plCur;
  for (const id of ['pPrev', 'pNext', 'pShuf']) {
    $(id).disabled = !on;
    $(id).title = ({ pPrev: 'Música anterior', pNext: 'Próxima música', pShuf: plShuffle ? 'Ordem aleatória: ligada' : 'Ordem aleatória: desligada' })[id] + (on ? '' : ' (escolha uma playlist para usar)');
  }
  $('pShuf').setAttribute('aria-pressed', on && plShuffle);
}
$('pPrev').onclick = () => { if (!plCur) return; sdk?.activateElement?.(); sdk?.previousTrack(); };
$('pNext').onclick = () => { if (!plCur) return; sdk?.activateElement?.(); sdk?.nextTrack(); };
$('pShuf').onclick = async () => {
  if (!plCur || !deviceId) return;
  const v = !plShuffle;
  try { await api('/me/player/shuffle?' + new URLSearchParams({ state: v, device_id: deviceId }), { method: 'PUT' }); plShuffle = v; plCtrls(); }
  catch (err) { plSay('Não foi possível mudar a ordem aleatória: ' + err.message); }
};
export function plSay(msg, ok) { for (const id of ['plState', 'aState']) { $(id).textContent = msg; $(id).classList.toggle('ok', !!ok); } }
export function plStop() { if (plCur) { plCur = null; plLastUri = null; plCtrls(); plSay('Playlist encerrada. Escolha outra para voltar a abrir as cifras sozinho.'); } }
export function plTrack(s, t) {
  if (typeof s.shuffle === 'boolean' && s.shuffle !== plShuffle) { plShuffle = s.shuffle; plCtrls(); }
  if (!plCur || !t?.uri || t.uri === plLastUri) return;
  if (s.context?.uri && s.context.uri !== plCur.uri) return;
  plLastUri = t.uri;
  if (plView === 'tracks' && !$('plList').hidden) plRender();
  const artists = (t.artists || []).map(a => a.name).join(' ');
  if (!treeItems.length) { plSay('Tocando “' + t.name + '”. Abra a sua pasta de cifras (botão Abrir arquivo ou pasta) para as cifras abrirem sozinhas.'); plNeed(t); return; }
  const it = findSheet(t.name, artists);
  if (!it) { plSay('“' + t.name + '” não tem cifra na sua pasta.'); plNeed(t); return; }
  plSay('“' + t.name + '”: cifra aberta (' + semExt(it.path.split('/').pop()) + ').', true);
  if (it.path === curPath) return;
  curPath = it.path; renderTree();
  plSkipFind = it.file.name;
  if (it.drive && !(it.file instanceof Blob)) driveOpen(it); else openPdf(it.file);
}
async function plLoad() {
  const out = [];
  let url = '/me/playlists?limit=50';
  for (let n = 0; url && n < 6; n++) {
    const j = await api(url);
    out.push(...(j?.items || []).filter(Boolean));
    url = j?.next ? j.next.replace('https://api.spotify.com/v1', '') : null;
  }
  return out;
}
const plTotal = p => p.items?.total ?? p.tracks?.total ?? '';
/* a lista mostra as playlists ou, depois de escolher uma, as músicas dela */
let plView = 'lists', plOpen = null, plTracks = [];
const plArtists = t => (t.artists || []).map(a => a.name).join(', ');
function plRender() {
  const L = $('plList');
  $('plHead').hidden = plView !== 'tracks' || L.hidden;
  if (plView === 'lists') {
    L.innerHTML = plCache?.length ? plCache.map((p, i) =>
      `<li><button data-pl="${i}"${plCur?.uri === p.uri ? ' class="on"' : ''}><img alt="" src="${esc(p.images?.at(-1)?.url || p.images?.[0]?.url || '')}"><span>${esc(p.name)}<em>${plTotal(p) !== '' ? plTotal(p) + ' músicas' : ''}${p.owner?.display_name ? ' · ' + esc(p.owner.display_name) : ''}</em></span></button>${spAbrir(p.uri)}</li>`).join('')
      : '<li><small>Você ainda não tem playlists na sua conta.</small></li>';
    return;
  }
  $('plName').textContent = plOpen?.name || '';
  if (plTracks === null) { L.innerHTML = '<li><small>Carregando as músicas…</small></li>'; return; }
  if (!plTracks.length) { L.innerHTML = '<li><small>Não foi possível ler as músicas desta playlist, mas ela continua tocando e as cifras abrem sozinhas.</small></li>'; return; }
  L.innerHTML = plTracks.map((t, i) =>
    `<li><button data-tr="${i}"${t.uri === plLastUri ? ' class="on"' : ''}><img alt="" src="${esc(t.album?.images?.at(-1)?.url || '')}"><span>${esc(t.name)}<em>${esc(plArtists(t))} · ${t.sheet ? '<b class="yes">tem cifra</b>' : 'sem cifra'}</em></span></button>${spAbrir(t.uri)}</li>`).join('');
  L.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
async function plItems(p) {
  const out = [];
  let url = '/playlists/' + p.id + '/items?limit=100';
  for (let n = 0; url && n < 10; n++) {
    const j = await api(url);
    for (const x of j?.items || []) { const t = x?.item || x?.track; if (t?.name) out.push(t); }
    url = j?.next ? j.next.replace('https://api.spotify.com/v1', '') : null;
  }
  for (const t of out) t.sheet = !!(treeItems.length && findSheet(t.name, plArtists(t)));
  return out;
}
function plShowLists() { plView = 'lists'; plRender(); }
$('plBackBtn').onclick = plShowLists;
$('plBtn').onclick = async () => {
  const L = $('plList');
  if (!L.hidden) { L.hidden = true; $('plHead').hidden = true; $('plBtn').textContent = 'Escolher playlist'; return; }
  L.hidden = false; $('plBtn').textContent = 'Esconder lista';
  if (plCache) { plRender(); return; }
  plView = 'lists'; $('plHead').hidden = true;
  L.innerHTML = '<li><small>Carregando suas playlists…</small></li>';
  try { plCache = await plLoad(); plRender(); }
  catch (err) {
    plCache = null;
    avisarErro('playlist-listar', err);
    const scope = /scope|permiss|forbidden|401|403/i.test(err.message);
    L.innerHTML = scope
      ? '<li><small>Para ver suas playlists, o app precisa de uma permissão nova do Spotify.</small> <button class="ghost" type="button" id="plRelog">Conectar de novo</button></li>'
      : `<li><small>${esc(err.message)}</small></li>`;
    $('plRelog')?.addEventListener('click', () => { const cid = spCid(); if (cid) { store.set('ce_tok', null); login(cid); } });
  }
};
async function plPlay(p, offset) {
  sdk?.activateElement?.();
  if (!deviceId) { plSay('O player ainda está conectando, tente de novo em instantes.'); return false; }
  try {
    await api('/me/player/play?device_id=' + deviceId, { method: 'PUT', body: JSON.stringify({ context_uri: p.uri, ...(offset != null ? { offset: { position: offset } } : {}) }) });
    plCur = { uri: p.uri, name: p.name }; plLastUri = null; plCtrls();
    return true;
  } catch (err) { avisarErro('playlist-tocar', err); plSay('Não foi possível tocar: ' + err.message); return false; }
}
$('plList').onclick = async e => {
  const bt = e.target.closest('button[data-tr]');
  if (bt) { plPlay(plOpen, +bt.dataset.tr); return; }
  const b = e.target.closest('button[data-pl]'); if (!b) return;
  const p = plCache[+b.dataset.pl];
  if (!(await plPlay(p))) return;
  plSay('Tocando a playlist “' + p.name + '”.', true);
  plOpen = p; plView = 'tracks'; plTracks = null; plRender();
  let tr = [];
  try { tr = await plItems(p); } catch {}
  if (plOpen !== p) return;
  plTracks = tr; plRender();
  if (tr.length && treeItems.length && plCur?.uri === p.uri) $('plState').textContent += ` ${tr.filter(t => t.sheet).length} de ${tr.length} músicas têm cifra na sua pasta.`;
};

/* ---------- Busca automática pela cifra ---------- */
async function pdfLines() {
  const doc = await docP;
  const tc = await (await doc.getPage(1)).getTextContent();
  const rows = new Map();
  for (const it of tc.items) { const y = Math.round(it.transform[5]); rows.set(y, (rows.get(y) || '') + ' ' + it.str); }
  return [...rows.entries()].sort((a, b) => b[0] - a[0]).map(r => r[1].replace(/\s+/g, ' ').trim())
    .filter(l => /\p{L}{3}/u.test(l) && !/^(canto|intro|introdu|tom|capo|afina|vers|refr)/i.test(l));
}
async function guess(file) {
  const name = tidyName(semExt(file.name)).replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (/\p{L}{3}/u.test(name) && !GENERIC.test(name)) {
    const [title, artist = ''] = name.split(/\s+[-–|]\s+/).map(clean).filter(Boolean);
    if (title) return { title, artist };
  }
  try { const [title = '', artist = ''] = (await pdfLines()).map(clean); return { title, artist }; }
  catch { return { title: clean(name), artist: '' }; }
}
export async function runAuto(g) {
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  $('searchInput').value = q;
  $('results').innerHTML = '<li><small>Buscando “' + esc(q) + '” no Spotify…</small></li>';
  /* a resposta pode chegar depois de a pessoa abrir outra cifra ou escolher outra música: aí ela não vale mais */
  const arq = cifraArq, vez = pNovaVez(), velha = () => arq !== cifraArq || vez !== pVez;
  try {
    let items = g.artist ? await searchTracks(`track:${g.title} artist:${g.artist}`) : [];
    /* nomes "Artista - Música" (ordem trocada): tenta ao contrário antes da busca livre */
    if (!items.length && g.artist) items = await searchTracks(`track:${g.artist} artist:${g.title}`);
    if (!items.length) items = await searchTracks(q);
    if (velha()) return;
    render(items);
    if (items[0]) playUri(items[0].uri, true);
  } catch (err) { if (!velha()) $('results').innerHTML = `<li><small>${esc(err.message)}</small></li>`; }
}
export let lastGuess = { title: '', artist: '' };
async function autoFind(file, g0) {
  const g = g0?.title ? g0 : await guess(file);
  if (cifraArq !== file) return;
  lastGuess = g;
  if (!g.title) return;
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  /* a música é procurada na aba que está aberta: no YouTube, mesmo com o Spotify Premium conectado */
  if (curTab === 'yt') ytAuto(g);
  else if (store.get('ce_tok')) {
    abasDaCifra.add('prem'); tab('prem');
    /* indo para outra aba, a música que esta cifra já tem lá (memória por cifra) vale mais que a busca */
    if (musicaVolta(musicaDaAba(file.name, 'prem'))) return;
    if (deviceId) runAuto(g); else { setPendingAuto(g); $('searchInput').value = q; }
  } else if (store.get('ce_premium') === 'nao' || curTab === 'file' && store.get('ce_premium') !== 'sim') {
    /* sem Spotify Premium: a música vem do YouTube */
    abasDaCifra.add('yt'); tab('yt');
    if (!musicaVolta(musicaDaAba(file.name, 'yt'))) ytAuto(g);
  } else if (curTab === 'prem') premEntrar(q);
  else if (curTab === 'file') $('fInfo').textContent = 'Não achei o áudio de “' + q + '”. Escolha o arquivo aqui embaixo ou use a aba YouTube.';
  else {
    linkAviso('A busca automática usa o modo Spotify Premium. Aqui, <a style="color:var(--acc)" href="https://open.spotify.com/search/' + encodeURIComponent(q) + '">procure “' + esc(q) + '” no Spotify</a> e cole o link no campo acima.');
  }
}
$('results').onclick = e => { const b = e.target.closest('button[data-uri]'); if (b) playUri(b.dataset.uri); };

iniciarAudio();
iniciarYouTube();
/* ---------- Fonte de música ativa (as quatro abas falam a mesma língua) ----------
   pos()/dur() em ms, playing(), seek(ms) e meta() { title, artist }. O resto do app só usa cur(), nunca o player direto.
   Spotify (embed e Premium) só avisam a posição de tempos em tempos: entre um aviso e outro ela é estimada pelo relógio. */
export const now = () => performance.now();
const SRC = {
  link: { pos: () => !eCtl ? 0 : ePaused ? ePos : Math.min(eDur || Infinity, ePos + now() - eAt), dur: () => eDur, playing: () => !!eCtl && !ePaused, seek: ms => eCtl?.seek(Math.max(0, ms) / 1000), meta: () => eMeta },
  yt: { pos: yPosNow, dur: yDurNow, playing: yPlayingNow, seek: ySeek, meta: () => yMeta },
  prem: { pos: () => pPlaying ? Math.min(pDur, pPos + now() - pAt) : pPos, dur: () => pDur, playing: () => pPlaying, seek: ms => sdk?.seek(Math.max(0, Math.round(ms))), meta: () => pMeta },
  file: { pos: () => au.currentTime * 1000, dur: () => isFinite(au.duration) ? au.duration * 1000 : 0, playing: () => !au.paused && !au.ended, seek: ms => { au.currentTime = Math.max(0, ms) / 1000; }, meta: () => fMeta }
};
export const cur = () => SRC[curTab];
/* há música carregada na aba aberta? */
export const isTocavel = () => !!musicaAgora();
/* pula d ms na música da aba aberta (botões "voltar 10 s" e setas ← →). O player demora um pouco para avisar a posição
   nova: num segundo toque logo em seguida a conta parte de onde o primeiro mandou, senão dois toques voltariam só 10 s. */
const SEM_MUSICA = { yt: 'Escolha um vídeo do YouTube primeiro.', prem: 'Escolha uma música do Spotify primeiro.', link: 'Cole o link da música no Spotify primeiro.', file: 'Escolha um arquivo de áudio primeiro.' };
let pulo = { em: -Infinity };
function pular(d) {
  if (!isTocavel()) { flash(SEM_MUSICA[curTab]); return; }
  /* a contagem da tab "Com a música" valia para o lugar de antes: a música entraria fora do começo do compasso */
  if (contando() && T?.som === 'musica') pararContagem();
  const s = cur(), t = now(), id = curTab + musicaChave(), passou = t - pulo.em;
  /* o MP3 muda de posição na hora: não precisa da conta */
  const de = curTab !== 'file' && pulo.id === id && passou < 1000 ? pulo.alvo + (s.playing() ? passou * (curTab === 'yt' ? yRate() : 1) : 0) : s.pos();
  const alvo = Math.max(0, Math.min(s.dur() || Infinity, de + d));
  pulo = { em: t, alvo, id }; s.seek(alvo);
}
for (const id of ['yBack', 'pBack', 'fBack', 'eBack', 'zBack']) $(id).onclick = () => pular(-10000);
/* algo está andando com a cifra: a música ou só o metrônomo (metronomo.js) */
const andando = () => cur().playing() || metronomoTocando();

/* ---------- Velocidade ---------- */
export const rate = () => +$('rate').value / 100;
$('rate').value = Math.round((+store.get('ce_rate') || 1) * 100);
export function rateUi() {
  const file = curTab === 'file';
  if (curTab === 'yt') {
    const got = Math.round(yRate() * 100), want = +$('rate').value;
    $('rate').disabled = false;
    $('rateOut').textContent = (yReady && yId ? got : want) + '%';
    $('rateNote').textContent = yReady && yId && yPlaying && got !== want
      ? `Este vídeo só aceita algumas velocidades: tocando a ${got}%. Para qualquer velocidade, use a aba “Áudio”.`
      : '';
    return;
  }
  $('rate').disabled = !file;
  $('rateOut').textContent = file ? $('rate').value + '%' : '100%';
  $('rateNote').textContent = file
    ? (au.src ? '' : 'Escolha um arquivo de áudio acima para usar a velocidade.')
    : 'O Spotify não permite mudar a velocidade da música. Para treinar mais devagar, use a aba “Áudio” com o arquivo da música' + (au.src ? ' (já tem um carregado para esta cifra).' : '.');
}
$('rate').oninput = () => {
  au.defaultPlaybackRate = au.playbackRate = rate();
  if (yReady && yId) yP.setPlaybackRate(rate());
  store.set('ce_rate', String(rate()));
  if (S) guardar(S.name, { rate: rate() === 1 ? null : rate() });
  rateUi();
};
function rateSet(r) {
  $('rate').value = Math.round(r * 100);
  au.defaultPlaybackRate = au.playbackRate = rate();
  if (yReady && yId) yP.setPlaybackRate(rate());
  rateUi();
}

/* ---------- Loop A-B ---------- */
export let lpA = null, lpB = null, lpOn = false, lpGuard = 0;
let lpAj = ''; /* ponta em ajuste ('A' ou 'B'): mostra as setas, "Marcar aqui" e "Limpar" */
function lpUi() {
  $('lpAt').textContent = lpA == null ? '—' : fmt(lpA);
  $('lpBt').textContent = lpB == null ? '—' : fmt(lpB);
  const ok = lpA != null && lpB != null && lpB > lpA;
  if (!ok) lpOn = false;
  if (S && ok) guardar(S.name, { lp: [Math.round(lpA), Math.round(lpB)] });
  if ((lpAj === 'A' ? lpA : lpB) == null) lpAj = '';
  $('lpAj').hidden = !lpAj;
  $('lpAjT').textContent = lpAj === 'A' ? 'Início' : 'Fim';
  $('lpAj').setAttribute('aria-label', 'Ajustar o ' + (lpAj === 'A' ? 'início' : 'fim') + ' do trecho');
  for (const k of 'AB') $('lp' + k).classList.toggle('on', lpAj === k);
  $('lpOn').disabled = !ok;
  $('lpOn').setAttribute('aria-pressed', lpOn);
  $('lpOn').textContent = lpOn ? 'Repetindo' : 'Repetir';
  $('lpMsg').textContent = lpOn ? '' : ok ? 'Trecho marcado. Toque em “Repetir”.'
    : lpA != null ? 'Agora toque em “Fim” no final da parte difícil.'
    : 'Com a música tocando, toque em “Início” e em “Fim” para repetir uma parte difícil.';
}
function loopReset() { lpA = lpB = null; lpOn = false; lpAj = ''; lpUi(); }
function lpMarcar(k) {
  const p = cur().pos();
  if (k === 'A') { lpA = p; if (lpB != null && lpB <= lpA + 500) lpB = null; lpAj = 'A'; lpUi(); return; }
  if (p <= (lpA ?? 0) + 500) { lpUi(); $('lpMsg').textContent = 'O fim precisa ficar depois do início: deixe a música andar e toque de novo.'; return; }
  lpA ??= 0; lpB = p; lpOn = true; lpGuard = 0; lpAj = 'B'; lpUi();
}
/* o 1º toque marca; com a ponta já marcada, o toque abre (ou fecha) os ajustes dela, para não perder o ponto sem querer */
for (const k of 'AB') $('lp' + k).onclick = () => { if ((k === 'A' ? lpA : lpB) == null) return lpMarcar(k); lpAj = lpAj === k ? '' : k; lpUi(); };
$('lpAqui').onclick = () => lpMarcar(lpAj);
$('lpOn').onclick = () => {
  lpOn = !lpOn; lpUi();
  if (lpOn) { const s = cur(), p = s.pos(); if (p < lpA - 300 || p >= lpB) { lpGuard = now() + 800; s.seek(lpA); } }
};
$('lpClr').onclick = () => { loopReset(); if (S) guardar(S.name, { lp: null }); };
$('lpAj').addEventListener('click', e => {
  const b = e.target.closest('.nud'); if (!b) return;
  const d = +b.dataset.d, dur = cur().dur() || Infinity;
  if (lpAj === 'A') lpA = Math.max(0, Math.min(lpA + d, (lpB ?? dur) - 500));
  else lpB = Math.min(dur, Math.max(lpB + d, (lpA ?? 0) + 500));
  lpUi();
});
setInterval(() => {
  if (!lpOn) return;
  const s = cur();
  if (!s.playing() || now() < lpGuard) return;
  /* B no fim da música: volta um pouco antes, senão ela termina e o trecho não repete */
  if (s.pos() >= Math.min(lpB, (s.dur() || Infinity) - 300)) { lpGuard = now() + 800; s.seek(lpA); }
}, 50);
/* com a aba do navegador escondida o laço acima fica lento e o MP3 pode chegar ao fim antes dele */
au.addEventListener('ended', () => { if (lpOn && curTab === 'file') { au.currentTime = lpA / 1000; au.play().catch(() => {}); } });
lpUi();

/* ---------- Visualizador da cifra ---------- */
/* zoom: 'width' (ajustar à largura), 'page' (página inteira) ou um número = % do tamanho real */
const zoomDe = z => z === 'width' || z === 'page' ? z : +z > 0 ? Math.max(25, Math.min(400, Math.round(+z))) : null;
let zoomMode = zoomDe(store.get('ce_zoom2')) || 'width', rot = 0, scrollOn = store.get('ce_scroll') !== '0';
export let marking = false;
const PT = 96 / 72, STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400];
async function showDoc(doc, name, tok) {
  const v = $('view');
  fecharTexto(); pararAnotar();
  v.innerHTML = '';
  const el = document.createElement('div'); el.className = 'sheet'; el.tabIndex = 0;
  el.setAttribute('aria-label', 'Cifra: ' + name);
  const box = document.createElement('div'); box.className = 'pages';
  const cursor = document.createElement('div'); cursor.className = 'cursor'; cursor.hidden = true;
  const mbox = document.createElement('div'); mbox.className = 'mbox'; mbox.hidden = true;
  const mbar = document.createElement('i'); mbox.append(mbar);
  box.append(cursor, mbox); el.append(box); v.append(el);
  closePop(); editing = false; cancelarRepeticao(); $('roteiro').setAttribute('aria-pressed', false);
  /* ajustes guardados desta cifra: giro, zoom, velocidade e trecho A–B */
  const mem = lembrar(name), salvo = resumo(name);
  rot = [90, 180, 270].includes(mem.rot) ? mem.rot : 0;
  /* sem zoom guardado vale o último escolhido (ce_zoom2), e não o da cifra que estava aberta */
  zoomMode = zoomDe(mem.zoom) || zoomDe(store.get('ce_zoom2')) || 'width';
  rateSet(+mem.rate > 0 ? Math.max(0.5, Math.min(1.2, +mem.rate)) : 1);
  if (Array.isArray(mem.lp) && mem.lp[1] > mem.lp[0]) { lpA = mem.lp[0]; lpB = mem.lp[1]; lpOn = false; lpUi(); }
  S = { doc, name, tok, el, box, cursor, mbox, mbar, pages: [], rows: [], items: [], lyric: [], marks: loadMarks(name), edits: loadEdits(name), lyr: null, lyrKey: '', lyrState: '', rendering: 0, ver: 0, scoreVer: -1, score: null, bpm: +store.get('ce_bpm:' + name) || 0, ledits: lerRoteiro(name), lineVer: -1, line: null, sig: store.get('ce_sig:' + name) || '' };
  S.comRoteiro = Object.keys(S.ledits).length > 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    if (S.tok !== tok) return;
    const vp = page.getViewport({ scale: 1 });
    const pe = document.createElement('div'); pe.className = 'pg';
    box.insertBefore(pe, cursor);
    S.pages.push({ page, el: pe, w: vp.width, h: vp.height, staves: null });
  }
  $('pdfbar').hidden = false; $('toggles').hidden = false; $('status').hidden = false; avisoTom();
  $('pgN').textContent = S.pages.length;
  $('pgIn').value = 1;
  el.scrollTop = 0; infoMsgUntil = 0; follow = 0; lastPos = 0;
  bindSheet(el);
  el.addEventListener('scroll', pageUi, { passive: true });
  setMarking(false);
  drawMarks();
  readRows(tok);
  thumbsBuild();
  memUi();
  if (salvo.length) flash('Do jeito que você deixou: ' + salvo.join(' · ') + '.');
  const s = S;
  await renderPages();
  /* por último, para não atrasar a cifra na tela */
  if (S === s) acharAcordesDaPagina(s, rot);
}

function scaleNow() {
  const r = rot % 180 !== 0, mw = Math.max(...S.pages.map(p => r ? p.h : p.w)), mh = Math.max(...S.pages.map(p => r ? p.w : p.h));
  const fitW = (S.el.clientWidth - 24) / mw;
  if (zoomMode === 'width') return fitW;
  if (zoomMode === 'page') return Math.min(fitW, (S.el.clientHeight - 24) / mh);
  return zoomMode / 100 * PT;
}
/* com a cifra em texto por cima, o − e o + são da letra dela: o PDF está escondido e mudar o zoom dele não faria nada */
export function zoomUi() {
  const t = textoAberto();
  if (document.activeElement !== $('zoomPct')) $('zoomPct').value = (t ? letraPct() : pctNow()) + '%';
  $('zoomPct').setAttribute('aria-label', t ? 'Tamanho da letra' : 'Zoom');
  for (const [id, n] of [['zoomIn', t ? 'Aumentar a letra' : 'Aumentar zoom'], ['zoomOut', t ? 'Diminuir a letra' : 'Diminuir zoom'], ['zIn', t ? 'Aumentar a letra' : 'Aumentar zoom'], ['zOut', t ? 'Diminuir a letra' : 'Diminuir zoom'],
    ['printBtn', t ? 'Imprimir a cifra em texto' : 'Imprimir']]) { $(id).setAttribute('aria-label', n); $(id).title = n; }
}
function sizePages() {
  const s = scaleNow();
  for (const p of S.pages) {
    const w = rot % 180 ? p.h : p.w, h = rot % 180 ? p.w : p.h;
    p.el.style.width = Math.round(w * s) + 'px';
    p.el.style.aspectRatio = w + ' / ' + h;
  }
  zoomUi();
  $('fitBtn').setAttribute('aria-label', zoomMode === 'page' ? 'Ajustar à largura' : 'Ajustar à página');
  $('fitBtn').title = $('fitBtn').getAttribute('aria-label');
  return s;
}
/* desenha as páginas no zoom atual (S.rendering cancela um desenho antigo se o zoom mudar no meio);
   na primeira vez, sem giro, também procura as pautas da partitura (findStaves) */
async function renderPages() {
  if (!S) return;
  const my = ++S.rendering, s = S, dpr = Math.min(3, devicePixelRatio || 1);
  const sc = sizePages();
  girarAcordes(s, rot); desenharAnotacoes(s, rot);
  drawMarks();
  for (const p of s.pages) {
    const vp = p.page.getViewport({ scale: sc * dpr, rotation: rot });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const detect = !p.staves && rot === 0;
    try { await p.page.render({ canvasContext: c.getContext('2d', { willReadFrequently: detect }), viewport: vp }).promise; }
    catch { return; }
    if (my !== s.rendering || s !== S) return;
    if (detect) {
      /* a leitura da partitura usa sempre uma imagem do mesmo tamanho, para não depender da largura da coluna nem da tela */
      let a = c;
      if (Math.abs(c.width - 1400) > 40) {
        const v0 = p.page.getViewport({ scale: 1 }), va = p.page.getViewport({ scale: 1400 / v0.width });
        a = document.createElement('canvas'); a.width = Math.round(va.width); a.height = Math.round(va.height);
        try { await p.page.render({ canvasContext: a.getContext('2d', { willReadFrequently: true }), viewport: va }).promise; } catch { return; }
        if (my !== s.rendering || s !== S) return;
      }
      p.staves = findStaves(a); s.ver++;
    }
    p.canvas?.remove(); p.el.prepend(c); p.canvas = c;
  }
}
/* posição na cifra: "pf" = número da página (0, 1, …) + fração da altura dela; não muda com o zoom */
export function pxOf(pf) {
  const n = S.pages.length, i = Math.max(0, Math.min(n - 1, Math.floor(pf))), p = S.pages[i].el;
  return p.offsetTop + Math.max(0, Math.min(1, pf - i)) * p.offsetHeight;
}
function pfAtPx(y) {
  for (let i = 0; i < S.pages.length; i++) { const p = S.pages[i].el; if (y < p.offsetTop + p.offsetHeight + 6) return i + Math.max(0, (y - p.offsetTop) / p.offsetHeight); }
  return S.pages.length;
}
/* muda zoom ou giro sem perder o lugar: guarda a posição (pf) do topo da tela e volta para ela depois */
function keepPlace(fn) {
  if (!S) return;
  const top = pfAtPx(S.el.scrollTop - S.box.offsetTop + 12);
  fn();
  sizePages();
  S.el.scrollTop = S.box.offsetTop + pxOf(top) - 12;
  drawMarks();
  renderPages();
}
function setZoom(z) {
  keepPlace(() => { zoomMode = z === 'width' || z === 'page' ? z : Math.max(25, Math.min(400, Math.round(z))); store.set('ce_zoom2', String(zoomMode)); if (S) guardar(S.name, { zoom: zoomMode }); });
}
const pctNow = () => !S ? 100 : Math.round(scaleNow() / PT * 100);
$('zoomIn').onclick = () => { if (textoAberto()) { mudarLetra(1); return; } const c = pctNow(); setZoom(STEPS.find(x => x > c) ?? 400); };
$('zoomOut').onclick = () => { if (textoAberto()) { mudarLetra(-1); return; } const c = pctNow(); setZoom([...STEPS].reverse().find(x => x < c) ?? 25); };
$('zoomPct').onchange = () => { const v = parseFloat($('zoomPct').value); $('zoomPct').blur(); if (textoAberto()) mudarLetra(0, v); else if (v > 0) setZoom(v); else sizePages(); };
$('zoomPct').onfocus = () => $('zoomPct').select();
$('fitBtn').onclick = () => setZoom(zoomMode === 'page' ? 'width' : 'page');
$('rotBtn').onclick = () => keepPlace(() => { rot = (rot + 270) % 360; guardar(S.name, { rot: rot || null }); });
$('dlBtn').onclick = () => { if (!pdfUrl || !S) return; const a = document.createElement('a'); a.href = pdfUrl; a.download = S.name; document.body.append(a); a.click(); a.remove(); };
$('txtBaixar').onclick = baixarTexto;
$('printBtn').onclick = () => {
  if (!pdfUrl || imprimirTexto()) return;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  f.src = pdfUrl;
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(pdfUrl, '_blank', 'noopener'); } setTimeout(() => f.remove(), 60000); };
  document.body.append(f);
};
/* página atual e ir para página */
function curPage() {
  const y = S.el.scrollTop - S.box.offsetTop + S.el.clientHeight * 0.3;
  let i = 0;
  S.pages.forEach((p, k) => { if (p.el.offsetTop <= y) i = k; });
  return i;
}
function pageUi() {
  if (!S) return;
  const i = curPage();
  if (document.activeElement !== $('pgIn')) $('pgIn').value = i + 1;
  $('thumbs').querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
}
function goPage(i) {
  if (!S) return;
  i = Math.max(0, Math.min(S.pages.length - 1, i));
  if (andando()) holdUntil = now() + 4000;
  S.el.scrollTop = S.box.offsetTop + S.pages[i].el.offsetTop - 12;
  pageUi();
}
$('pgIn').onchange = () => { goPage((parseInt($('pgIn').value) || 1) - 1); $('pgIn').blur(); };
$('pgIn').onfocus = () => $('pgIn').select();
/* miniaturas */
let thumbsOn = store.get('ce_thumbs') === '1';
function thumbsShow(v) {
  thumbsOn = v; store.set('ce_thumbs', v ? '1' : '0');
  $('thumbs').hidden = !v || !S;
  $('thumbBtn').setAttribute('aria-pressed', v);
  if (v) thumbsBuild();
}
async function thumbsBuild() {
  const t = $('thumbs');
  if (!S || !thumbsOn) { t.hidden = true; return; }
  t.hidden = false;
  if (t.dataset.tok === String(S.tok)) return;
  t.dataset.tok = S.tok; t.innerHTML = '';
  const s = S;
  for (const [i, p] of s.pages.entries()) {
    const b = document.createElement('button');
    b.innerHTML = `<span>${i + 1}</span>`; b.title = 'Página ' + (i + 1);
    b.onclick = () => goPage(i);
    t.append(b);
  }
  pageUi();
  for (const [i, p] of s.pages.entries()) {
    const vp = p.page.getViewport({ scale: 260 / p.w }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    try { await p.page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; } catch { return; }
    if (s !== S) return;
    t.children[i]?.prepend(c);
  }
}
$('thumbBtn').onclick = () => thumbsShow(!thumbsOn);
$('thumbBtn').setAttribute('aria-pressed', thumbsOn);
let lastW = 0, lastH = 0, rsT = 0;
new ResizeObserver(() => {
  if (!S) return;
  const w = S.el.clientWidth, h = S.el.clientHeight;
  if (Math.abs(w - lastW) < 2 && (zoomMode !== 'page' || Math.abs(h - lastH) < 2)) return;
  lastW = w; lastH = h;
  clearTimeout(rsT); sizePages(); drawMarks();
  rsT = setTimeout(renderPages, 250);
}).observe($('view'));

iniciarTempo();
iniciarMetronomo();
iniciarAfinador();
iniciarDicionario();
iniciarCampo();
/* ---------- Marcas de correção ----------
   Marca = "neste tempo (t, em ms) a música está aqui". Três tipos, conforme o modelo da cifra:
   { t, pf } posição na cifra; { t, li } linha do Roteiro da letra; { t, mi } id de compasso da partitura.
   Os mapas de tempo (tempo.js, roteiro-letra.js) usam as marcas para acertar a rolagem com a gravação. */
function loadMarks(name) { try { return JSON.parse(store.get('ce_marks:' + name) || '[]'); } catch { return []; } }
export function saveMarks() { store.set('ce_marks:' + S.name, S.marks.length ? JSON.stringify(S.marks) : null); S.ver++; drawMarks(); }
function loadEdits(name) { try { return JSON.parse(store.get('ce_score:' + name) || '{}'); } catch { return {}; } }
function saveEdits() {
  for (const k of Object.keys(S.edits)) if (!Object.keys(S.edits[k]).length) delete S.edits[k];
  store.set('ce_score:' + S.name, Object.keys(S.edits).length ? JSON.stringify(S.edits) : null);
  S.ver++; drawMarks();
}
/* cifra com letra (sem compassos): "Marcar" fica dentro do Roteiro, na barra #rotBar. Partitura, e cifra sem linhas
   lidas (sem Roteiro), continuam com o "Marcar" do cabeçalho. */
const comLetra = () => !isScore() && !!lineModel();
/* o Marcar do cabeçalho só some depois de procurar pautas em todas as páginas: até lá uma partitura parece cifra com letra */
const marcarNoRoteiro = () => !rot && comLetra() && S.pages.every(p => p.staves);
export function drawMarks() {
  if (!S) return;
  $('markBtn').hidden = marcarNoRoteiro(); ritmoUi();
  /* "Marcar" ligado antes de a letra ser lida: continua ligado, agora dentro do Roteiro */
  if ($('markBtn').hidden && marking && !editing) { setEditing(true); return; }
  drawRoteiroBar(editing && !rot && comLetra() ? lineModel() : null);
  S.box.querySelectorAll('.mk,.mnum,.repfx').forEach(x => x.remove());
  if (rot) { $('marksClr').hidden = true; return; }
  const sc = isScore(), lm = !sc && lineModel(), lon = lineOn();
  $('roteiro').hidden = !sc && !lm;
  tempoUi();
  if (!sc && !lm && editing) setEditing(false);
  const seen = {};
  for (const [i, m] of S.marks.entries()) {
    let top, left = null;
    if (m.li != null) {
      const u = lon && lm.U.find(x => x.id === m.li);
      if (!u) continue;
      const r = uRect(u), n = seen[m.li] = (seen[m.li] || 0) + 1;
      top = r.y + r.h / 2; left = Math.max(2, r.x - 40) + (n - 1) * 46;
    } else if (m.mi != null) {
      const mm = sc?.M.find(x => x.id === m.mi);
      if (!mm) continue;
      const r = mRect(mm), n = seen[m.mi] = (seen[m.mi] || 0) + 1;
      top = r.y - r.h * 0.9; left = r.x + (n - 1) * 46;
    } else { if (sc || lon) continue; top = pxOf(m.pf); }
    const b = document.createElement('button');
    b.className = 'mk'; b.dataset.i = i; b.textContent = fmt(m.t);
    b.title = 'Sua marca: ' + (m.mi != null ? 'este compasso' : 'esta linha') + ' toca em ' + fmt(m.t) + '. Clique para apagar.';
    b.style.top = top + 'px';
    if (left != null) b.style.left = left + 'px';
    S.box.append(b);
  }
  if (lm && editing) drawLineEditor(lm);
  if (sc && editing) {
    const played = new Set(sc.order);
    sc.M.forEach((m, i) => {
      const r = mRect(m), b = document.createElement('button');
      b.className = 'mnum' + (played.has(i) ? '' : ' off') + (popId === m.id ? ' sel' : '');
      b.dataset.id = m.id;
      b.style.cssText = `left:${r.x}px;top:${r.y - r.h * 0.6}px;width:${r.w}px;height:${r.h * 1.9}px`;
      const tags = [];
      if (m.repStart) tags.push('𝄆');
      if (m.vol && (m.volta || i === 0 || sc.M[i - 1].vol !== m.vol)) tags.push('casa ' + m.vol.join('.'));
      if (m.repEnd) tags.push('𝄇 ' + m.nTimes + 'x');
      for (const [k, t] of [['segno', 'Segno'], ['ds', 'D.S.'], ['dc', 'D.C.'], ['toCoda', '→Coda'], ['coda', 'Coda'], ['fine', 'Fine']]) if (m[k]) tags.push(t);
      b.innerHTML = `<span>${i + 1}</span>${tags.length ? '<em>' + esc(tags.join(' ')) + '</em>' : ''}`;
      b.title = 'Compasso ' + (i + 1) + (played.has(i) ? '' : ' (não é tocado na ordem atual)') + '. Clique para ajustar.';
      S.box.append(b);
    });
    for (const m of sc.ignored || []) {
      const r = mRect(m), b = document.createElement('button');
      b.className = 'mnum off ign' + (popId === m.id ? ' sel' : '');
      b.dataset.id = m.id;
      b.style.cssText = `left:${r.x}px;top:${r.y - r.h * 0.6}px;width:${r.w}px;height:${r.h * 1.9}px`;
      b.innerHTML = '<span>–</span><em>ignorado</em>';
      b.title = 'Compasso ignorado' + (S.edits[m.id]?.ignore ? ' por você' : ' (o app achou que é só clave e armadura)') + '. Clique para voltar a contar.';
      S.box.append(b);
    }
  }
  $('marksClr').hidden = !S.marks.length;
}
export function setMarking(v) {
  /* a marca é feita no tempo da música, e com o metrônomo ela está parada */
  if (v) { sairDoMetronomo(); pararAnotar(); fecharTexto(); }
  marking = v;
  /* na partitura, Marcar e Roteiro não ficam ligados juntos; na cifra com letra, Marcar é uma função do Roteiro */
  if (v && editing) { if (comLetra()) { cancelarRepeticao(); closePop(); } else setEditing(false); }
  $('markBtn').setAttribute('aria-pressed', v); $('rotMark').setAttribute('aria-pressed', v);
  ritmoUi();
  S?.el.classList.toggle('marking', v);
  if (v) fecharPop();
  if (editing) drawMarks();
  infoUi();
}
export let editing = false, popId = null;
export const setPopId = v => { popId = v; };
export function setEditing(v) {
  if (v && rot) { flash('Desgire a página para ver o roteiro.'); return; }
  if (v) { pararAnotar(); fecharTexto(); }
  editing = v;
  S?.el.classList.toggle('roteirizando', v);
  if (v) fecharPop();
  if (marking && v !== comLetra()) setMarking(false);
  if (!v) cancelarRepeticao();
  $('roteiro').setAttribute('aria-pressed', v);
  if (!v) closePop();
  drawMarks(); infoUi();
}
export function closePop() { popId = null; const el = S?.box.querySelector('.pop'); if (el) try { el.remove(); } catch {} }
/* celular: a janela do ajuste sobe da borda de baixo (css: .pop); a cifra rola para o compasso ou a linha não ficar atrás dela */
export function aVistaDaJanela(pop, id) {
  if (!telaPequena()) return;
  /* deitado a coluna inteira rola: tira o cabeçalho da frente, senão não sobra altura para a cifra */
  const col = document.querySelector('.score');
  col.scrollTop += S.el.getBoundingClientRect().top - col.getBoundingClientRect().top;
  const alvo = S.box.querySelector(`.mnum[data-id="${CSS.escape(id)}"]`); if (!alvo) return;
  const sobra = alvo.getBoundingClientRect().bottom + 12 - pop.getBoundingClientRect().top;
  if (sobra > 0) S.el.scrollTop += sobra;
}
export function openPop(id) {
  closePop();
  if (id[0] === 'L') return openLinePop(id);
  const sc = isScore(); if (!sc) return;
  const i = sc.M.findIndex(m => m.id === id), ig = (sc.ignored || []).find(m => m.id === id);
  if (i < 0 && !ig) return;
  const m = ig || sc.M[i], r = mRect(m), e = S.edits[id] || {};
  popId = id;
  const pop = document.createElement('div');
  pop.className = 'pop';
  const ck = (k, label) => `<label><input type="checkbox" data-k="${k}"${m[k] ? ' checked' : ''}> ${label}${e[k] !== undefined ? ' <small>(seu)</small>' : ''}</label>`;
  const ignBox = `<label><input type="checkbox" data-k="ignore"${ig ? ' checked' : ''}> Ignorar este compasso${e.ignore !== undefined ? ' <small>(seu)</small>' : ig ? ' <small>(automático)</small>' : ''}</label>`;
  pop.innerHTML = ig ? `<b>Compasso ignorado</b>
    <small>Não entra na contagem nem na rolagem.</small>
    ${ignBox}
    <div class="acts"><button type="button" data-a="close">Pronto</button></div>` : `<b>Compasso ${i + 1}</b>
    ${ignBox}
    ${ck('repStart', 'Começa ritornelo 𝄆')}
    ${ck('repEnd', 'Termina ritornelo 𝄇')}
    ${m.repEnd ? `<label class="in">Tocar o trecho <input type="number" data-k="times" min="2" max="12" value="${m.nTimes}"> vezes</label>` : ''}
    <label class="in">Casa <input type="text" data-k="volta" value="${esc(m.volta)}" placeholder="ex.: 1 ou 1,2" size="6"> <small>só no 1º compasso da casa</small></label>
    ${ck('segno', 'Segno (𝄋) aqui')}
    ${ck('ds', 'D.S. no fim deste compasso')}
    ${ck('dc', 'D.C. no fim deste compasso')}
    ${m.ds || m.dc ? ck('dsRep', 'Na volta, repetir os ritornelos (c/ Repet)') : ''}
    ${ck('toCoda', 'Daqui pula para a Coda')}
    ${ck('coda', 'A Coda começa aqui')}
    ${ck('fine', 'Fine: a música termina aqui')}
    <div class="acts"><button type="button" data-a="merge">Juntar com o próximo</button><button type="button" data-a="split">Dividir em dois</button><button type="button" data-a="reset">Voltar ao automático</button><button type="button" data-a="close">Pronto</button></div>`;
  const w = 290, x = Math.min(Math.max(8, r.x), S.box.clientWidth - w - 8);
  pop.style.cssText = `left:${x}px;top:${r.y + r.h * 1.5}px;width:${w}px`;
  S.box.append(pop);
  drawMarks(); aVistaDaJanela(pop, id);
  const set = (k, v) => { (S.edits[id] ||= {})[k] = v; saveEdits(); openPop(id); };
  pop.addEventListener('change', ev => {
    const k = ev.target.dataset.k; if (!k) return;
    if (k === 'times') set(k, Math.max(2, Math.min(12, +ev.target.value || 2)));
    else if (k === 'volta') set(k, ev.target.value.replace(/[^\d]+/g, ',').replace(/^,|,$/g, ''));
    else set(k, ev.target.checked);
  });
  pop.addEventListener('click', ev => {
    const a = ev.target.closest('button[data-a]')?.dataset.a; if (!a) return;
    if (a === 'close') { closePop(); drawMarks(); return; }
    const base = id.replace(/b$/, '');
    if (a === 'merge') { (S.edits[id] ||= {}).merge = true; saveEdits(); closePop(); drawMarks(); return; }
    if (a === 'split') { (S.edits[base] ||= {}).split = true; saveEdits(); closePop(); drawMarks(); return; }
    if (a === 'reset') { delete S.edits[id]; if (S.edits[base]) delete S.edits[base].split; saveEdits(); openPop(id); }
  });
}
/* conta uma vez por cifra aberta: abrir e fechar o Roteiro várias vezes é o mesmo uso */
let rotContado = 0;
$('roteiro').onclick = () => {
  setEditing(!editing);
  if (editing && rotContado !== openTok) { rotContado = openTok; contar('roteiro', comLetra() ? 'letra' : 'partitura'); }
};
$('markBtn').onclick = () => { ritmoOpen(false); setMarking(!marking); };
/* botão do andamento no cabeçalho: guarda Marcar, BPM, compasso, Toque e Metrônomo. No modo estudo eles ficam soltos no menu (css: .zbar .rpop).
   Com o Marcar ligado o botão vira "Marcando" e desliga o Marcar, para não ser preciso abrir a janelinha de novo. */
const ritmoOpen = v => { $('ritmoPop').hidden = !v; $('ritmoBtn').setAttribute('aria-expanded', v); };
export function ritmoUi() {
  const semTempo = $('tempo').hidden, marca = marking && !$('markBtn').hidden, bpm = $('bpmIn').value || $('bpmIn').placeholder;
  $('ritmo').hidden = semTempo && $('markBtn').hidden;
  const t = marca ? 'Marcando' : semTempo || !+bpm ? 'Ajustar' : bpm + ' BPM';
  if ($('ritmoBtn').textContent !== t) $('ritmoBtn').textContent = t;
  $('ritmoBtn').classList.toggle('marca', marca);
}
$('ritmoBtn').onclick = () => { if ($('ritmoBtn').classList.contains('marca')) setMarking(false); else ritmoOpen($('ritmoPop').hidden); };
document.addEventListener('click', e => { if (!e.target.closest('#ritmo')) ritmoOpen(false); });
iniciarRoteiroLetra();
iniciarCifraTexto();
iniciarAnotacoes();
$('marksClr').onclick = () => { if (S) { S.marks = []; saveMarks(); } };
$('scrollOn').setAttribute('aria-pressed', scrollOn);
$('scrollOn').onclick = () => { scrollOn = !scrollOn; store.set('ce_scroll', scrollOn ? '1' : '0'); $('scrollOn').setAttribute('aria-pressed', scrollOn); holdUntil = 0; follow = now() + 1500; infoUi(); };
/* atalhos do player: Espaço = tocar/pausar, ← → = 10 s, ↑ ↓ = volume 5%.
   Com uma cifra aberta (no PDF ou em texto), Espaço e ← → valem em qualquer lugar da tela. ↑ ↓ só mudam o volume depois de um
   clique na coluna da música: na cifra elas continuam rolando a página. O Link Spotify não deixa mudar o volume.
   Em campo de texto as teclas são do campo; num controle deslizante (velocidade) as setas continuam movendo o controle. */
let keyArea = '';
/* o foco chegou onde está pelo teclado (Tab, ou ↑ ↓ na lista de cifras)? Aí o espaço aciona o botão com foco, como quem navega
   pelo teclado espera. Depois de um clique ou toque, não: o botão clicado fica com o foco, e o espaço repetiria o clique em vez de
   tocar. O mesmo vale para a cifra aberta com Enter na lista. */
let focoTeclado = false;
document.addEventListener('pointerdown', () => { focoTeclado = false; }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Tab') focoTeclado = true;
  else if (e.target.closest?.('#tree,#treeFilter')) { if (/^Arrow(Up|Down)$/.test(e.key)) focoTeclado = true; else if (e.key === 'Enter') focoTeclado = false; }
}, true);
/* com uma tab aberta, o menu do modo estudo é da tab: as teclas ficam com ela (atalhos em tab.js) */
document.addEventListener('pointerdown', e => { keyArea = e.target.closest?.('.music') || (!T && e.target.closest?.('.zbar')) ? 'music' : 'other'; }, true);
/* as teclas de atalho estão com a música (clique na coluna da música)? tab.js usa para não disputar as teclas */
export const teclasNaMusica = () => keyArea === 'music';
const keyTyping = t => !!t.closest?.('textarea,select,[contenteditable]:not([contenteditable="false"]),input:not([type=range],[type=checkbox],[type=radio],[type=button],[type=submit],[type=file])');
/* na cifra: Espaço e ← →, menos na divisória das colunas (as setas mudam a largura) e no botão que recebeu o foco pelo teclado */
const keyCifra = e => !!S && !T && !/^Arrow(Up|Down)$/.test(e.key) && !e.target.closest?.('[role=separator]') &&
  !(e.key === ' ' && focoTeclado && e.target.closest?.('button,a,summary,input'));
const keyOn = e => (keyArea === 'music' || keyCifra(e)) && !document.querySelector('dialog[open]') && !e.metaKey && !e.ctrlKey && !e.altKey && !keyTyping(e.target);
let fBump = 0;
function auVol(d) {
  au.muted = false; au.volume = Math.round(Math.max(0, Math.min(1, au.volume + d)) * 100) / 100;
  $('fVolBox').classList.add('open'); clearTimeout(fBump); fBump = setTimeout(() => $('fVolBox').classList.remove('open'), 1500);
}
/* barra de volume do Áudio (MP3): acompanha o volume do player, das setas ou do próprio controle; fica guardado no navegador */
function fVolUi() {
  const v = au.muted ? 0 : Math.round(au.volume * 100);
  $('fVol').value = v; $('fVolOut').textContent = v + '%';
  $('fMute').innerHTML = v ? VOL_ON : VOL_OFF;
  $('fMute').setAttribute('aria-label', v ? 'Tirar o som' : 'Ligar o som'); $('fMute').title = $('fMute').getAttribute('aria-label');
}
{ const v = +(store.get('ce_fvol') ?? 100); au.volume = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) / 100 : 1; }
let fVolPrev = au.volume || 1;
au.addEventListener('volumechange', () => { if (au.volume) fVolPrev = au.volume; store.set('ce_fvol', String(Math.round(au.volume * 100))); fVolUi(); });
$('fVol').oninput = () => { au.muted = false; au.volume = +$('fVol').value / 100; };
$('fMute').onclick = () => { if (au.muted || !au.volume) { au.muted = false; au.volume = fVolPrev || 1; } else au.muted = true; };
fVolUi();
/* tocar, tempo e barra de progresso do MP3 */
function fBarUi() {
  const d = isFinite(au.duration) ? au.duration : 0, on = !au.paused && !au.ended;
  $('fPlay').innerHTML = on ? PAUSE : PLAY; $('fPlay').setAttribute('aria-label', on ? 'Pausar' : 'Tocar');
  $('fCur').textContent = fmt(au.currentTime * 1000); $('fDur').textContent = fmt(d * 1000);
  $('fFill').style.width = d ? Math.min(100, au.currentTime / d * 100) + '%' : '0';
}
for (const ev of ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'loadedmetadata', 'emptied', 'seeked']) au.addEventListener(ev, fBarUi);
$('fPlay').onclick = () => { if (!au.src) { flash('Escolha um arquivo de áudio primeiro.'); return; } auAlterna(); };
$('fTrack').onclick = e => { const d = au.duration; if (!isFinite(d) || !d) return; const r = e.currentTarget.getBoundingClientRect(); au.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d; };
fBarUi();
document.addEventListener('keydown', e => {
  if (!keyOn(e)) return;
  const k = e.key, vert = k === 'ArrowUp' || k === 'ArrowDown';
  if (k !== ' ' && k !== 'ArrowRight' && k !== 'ArrowLeft' && !vert) return;
  if (k !== ' ' && e.target.matches?.('input[type=range]') && e.target.id !== 'pVol') return;
  if (vert && curTab === 'link') return;
  e.preventDefault(); e.stopPropagation();
  if (k === ' ' && e.repeat) return;
  if (k === ' ' && metronomoLigado()) { metronomoAlterna(); return; }
  if (k === ' ') { if (isTocavel()) musicaAlterna(); else flash(SEM_MUSICA[curTab]); }
  else if (!vert) pular(k === 'ArrowRight' ? 10000 : -10000);
  else if (curTab === 'yt') {
    /* parte do volume atual do vídeo (pode ter sido mudado no controle do próprio YouTube) */
    const base = yReady ? (yP.isMuted() ? 0 : yP.getVolume()) : yMuted ? 0 : yVol;
    yVolSet(base + (k === 'ArrowUp' ? 5 : -5), false);
    flash('Volume do YouTube: ' + yVol + '%');
  }
  else if (curTab === 'prem') volSet((volMuted ? 0 : vol) + (k === 'ArrowUp' ? 5 : -5), false);
  else auVol(k === 'ArrowUp' ? 0.05 : -0.05);
}, true);
document.addEventListener('keyup', e => { if (e.key === ' ' && keyOn(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
/* ---------- Modo estudo: só a cifra na tela, com um menu flutuante ---------- */
/* entra sozinho quando a música começa a tocar (qualquer aba); "Sair" ou Esc volta. Depois de sair, não volta sozinho na mesma cifra. */
let zOn = false, zSkip = '', zWas = false, zHome = null, zIdle = 0;
/* com o som da própria tab ou com o metrônomo não há música para voltar */
function zVolta() { $('zBack').hidden = T ? T.som !== 'musica' : metronomoLigado(); }
function zSet(on, byUser) {
  on = !!on && !!(S || T);
  if (on === zOn) return;
  zOn = on;
  zVolta(); /* já aqui, e não só no laço: o menu mudava de altura logo depois de abrir */
  /* os botões da barra vão para o menu flutuante enquanto o modo está ligado: os da cifra (PDF) ou os da tab */
  if (on) { zHome = (T ? [$('tabMid'), $('tabCtl')] : [$('toggles')]).map(el => [el, el.parentNode, el.nextSibling]); for (const [el] of zHome) $('zTg').append(el); }
  else if (zHome) { for (const [el, pai, prox] of zHome) pai.insertBefore(el, prox); zHome = null; }
  $('zAnot').hidden = !!T; /* anotar é só no PDF */
  document.documentElement.classList.toggle('estudo', on);
  $('zbar').hidden = !on;
  $('tabZ').setAttribute('aria-pressed', on);
  if (!on && byUser && (S || T)) zSkip = (S || T).name;
  if (on) { /* celular deitado: aberto, o menu cobriria metade da cifra */ zMin(matchMedia('(max-width:820px),(max-height:500px)').matches); zSize(); zWake(); if (matchMedia('(max-width:820px)').matches) document.querySelector('.score').scrollIntoView({ block: 'start' }); }
}
function zMin(v) { $('zbar').classList.toggle('min', v); $('zMore').setAttribute('aria-expanded', !v); zSize(); }
/* as anotações (anotacoes.js) chamam ao começar: aberto, o menu cobre a parte de baixo da cifra em que se desenha */
export const recolherMenu = () => { if (zOn && matchMedia('(max-width:820px),(max-height:500px)').matches) zMin(true); };
$('zMore').onclick = () => zMin(!$('zbar').classList.contains('min'));
function zSize() { if (zOn) document.documentElement.style.setProperty('--zh', $('zbar').offsetHeight + 20 + 'px'); }
function zWake() { $('zbar').classList.remove('idle'); clearTimeout(zIdle); zIdle = setTimeout(() => $('zbar').classList.add('idle'), 3000); }
new ResizeObserver(zSize).observe($('zbar'));
$('zbar').addEventListener('pointermove', zWake);
$('tabZ').onclick = () => { zSkip = ''; zSet(!zOn, true); };
$('zHead').onclick = () => { zSkip = ''; zSet(true, true); };
$('zExit').onclick = () => zSet(false, true);
$('zIn').onclick = () => T ? tabZoom(1) : $('zoomIn').click();
$('zOut').onclick = () => T ? tabZoom(-1) : $('zoomOut').click();
$('zPlay').onclick = () => T ? tabPlayPause() : metronomoLigado() ? metronomoAlterna() : musicaAlterna();
/* toca ou pausa a música da aba aberta (para a tab que toca com a música, ver tab.js) */
export function musicaTocar(on) { if (cur().playing() !== !!on) musicaAlterna(); }
function musicaAlterna() {
  if (curTab === 'yt') yToggle();
  else if (curTab === 'prem') $('pPlay').click();
  else if (curTab === 'link') { if (eCtl) eCtl.togglePlay(); else flash('Cole o link da música no Spotify primeiro.'); }
  else if (!au.src) flash('Escolha um arquivo de áudio primeiro.');
  else auAlterna();
}
function auAlterna() { if (au.paused || au.ended) au.play().catch(() => {}); else au.pause(); }
let zPlayIc = '';
setInterval(() => {
  if (musAntes && !cur().playing()) musAntes = '';
  /* a tab também entra sozinha no modo estudo quando começa a tocar (o som dela ou a música que ela segue) */
  const ready = T ? true : !!S && S.pages.length > 0, p = ready && (T ? tabTocando() : andando());
  if (p && !zWas && !zOn && zSkip !== (S || T).name) zSet(true);
  zWas = p;
  if (zOn && !S && !T) zSet(false);
  zVolta();
  const ic = p ? 'pause' : 'play';
  if (ic !== zPlayIc) { zPlayIc = ic; $('zPlay').innerHTML = p ? PAUSE : PLAY; $('zPlay').setAttribute('aria-label', p ? 'Pausar' : 'Tocar'); }
}, 250);
/* ---------- Tela acesa enquanto a música toca ----------
   No celular a tela apagava no meio da música (as mãos estão no instrumento). Pede o Wake Lock só com
   cifra aberta e música tocando, e solta na pausa. O navegador solta sozinho quando a aba sai da tela;
   ao voltar, o laço pede de novo. Sem suporte (navegador antigo), não faz nada. */
let telaAcesa = null, pedindoTela = false;
setInterval(async () => {
  if (!('wakeLock' in navigator)) return;
  const quer = (S ? andando() : tabTocando()) && document.visibilityState === 'visible';
  if (quer && !telaAcesa && !pedindoTela) {
    pedindoTela = true;
    try { telaAcesa = await navigator.wakeLock.request('screen'); telaAcesa.addEventListener('release', () => { telaAcesa = null; }); }
    catch { /* recusado (economia de bateria, aba escondida): tenta de novo no próximo ciclo */ }
    pedindoTela = false;
  } else if (!quer && telaAcesa) { const l = telaAcesa; telaAcesa = null; l.release().catch(() => {}); }
}, 1000);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (popId) { closePop(); drawMarks(); } else if (anotando()) pararAnotar(); else if (escolhendo()) cancelarRepeticao(); else if (marking) setMarking(false); else if (editing) setEditing(false); else if (zOn && !keyTyping(e.target)) zSet(false, true); } });

/* holdUntil: até quando a rolagem automática espera porque o usuário rolou a cifra à mão.
   follow: até quando a rolagem continua seguindo mesmo com a música parada (depois de um salto, de uma marca…).
   infoMsg/infoMsgUntil: aviso curto (flash) mostrado na ajuda do canto por 5 s. */
let holdUntil = 0, follow = 0, lastPos = 0, infoMsg = '', infoMsgUntil = 0;
export const setFollow = v => { follow = v; };
/* compasso da partitura mais perto do clique (ou null): conta mais a distância vertical, para não pegar a pauta de cima/baixo */
function measureAt(e) {
  const sc = isScore(); if (!sc) return null;
  const pg = e.target.closest('.pg'), pi = S.pages.findIndex(p => p.el === pg); if (pi < 0) return null;
  const r = pg.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  let best = null, bd = 1e9;
  for (const m of sc.M) {
    if (m.pi !== pi) continue;
    const h = m.fy1 - m.fy0, dy = fy < m.fy0 - h * 1.5 ? m.fy0 - h * 1.5 - fy : fy > m.fy1 + h * 0.8 ? fy - m.fy1 - h * 0.8 : 0;
    const dx = fx < m.fx0 ? m.fx0 - fx : fx > m.fx1 ? fx - m.fx1 : 0, s = dx + dy * 3;
    if (s < bd) { bd = s; best = m; }
  }
  return bd < 0.05 ? best : null;
}
/* rolar à mão (o PDF ou a cifra em texto) pausa a rolagem automática */
export function rolagemAMao(el) {
  const hold = () => { if (andando()) holdUntil = now() + 3000; };
  el.addEventListener('wheel', hold, { passive: true });
  el.addEventListener('touchmove', hold, { passive: true });
  el.addEventListener('keydown', e => { if (/^(Arrow|Page|Home|End| )/.test(e.key)) hold(); });
  el.addEventListener('pointerdown', e => { if (e.target === el) hold(); });
}
/* só com o metrônomo: clicar num compasso ou numa linha continua dali. Se ele é tocado mais de uma vez, vale a mais perto */
function irComMetronomo(e) {
  if (rot) return;
  const agora = metronomoLugar(), sc = isScore(), dur = cur().dur();
  const perto = (occ, k) => occ.reduce((a, b) => Math.abs(b - k) < Math.abs(a - k) ? b : a);
  if (sc) {
    const m = measureAt(e), occ = []; if (!m) return;
    sc.order.forEach((mi, k) => { if (sc.M[mi].id === m.id) occ.push(k); });
    if (occ.length) { holdUntil = 0; metronomoIr({ k: perto(occ, agora.k) }); }
    return;
  }
  const pg = e.target.closest('.pg'); if (!pg || !dur) return;
  const r = pg.getBoundingClientRect(), pf = S.pages.findIndex(p => p.el === pg) + Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  let ms;
  if (lineOn()) {
    const ln = lineMap(dur), u = linhaEm(ln.lm, pf), occ = []; ln.lm.order.forEach((ui, k) => { if (ln.lm.U[ui].id === u.id) occ.push(k); });
    if (!occ.length) return;
    /* o mapa só vai de tempo para linha: procura o primeiro instante da linha */
    const k = perto(occ, ln.kAt(agora.ms)); let a = 0, b = dur;
    for (let i = 0; i < 30; i++) { const x = (a + b) / 2; if (ln.kAt(x) < k) a = x; else b = x; }
    ms = b;
  } else ms = lerp(timeMap(dur).pts, pf, 'pf', 't');
  holdUntil = 0; metronomoIr({ ms });
}
/* eventos da cifra: clique apaga uma marca, abre o ajuste de um compasso
   do Roteiro ou, com "Marcar" ligado, cria uma marca no que está tocando agora */
function bindSheet(el) {
  rolagemAMao(el);
  el.addEventListener('click', e => {
    if (anotando() || e.target.closest('.pop')) return;
    const mk = e.target.closest('.mk');
    if (mk) { S.marks.splice(+mk.dataset.i, 1); saveMarks(); return; }
    const mn = e.target.closest('.mnum');
    if (escolhendo()) { if (mn) escolherLinha(mn.dataset.id); else flash('Clique em cima de uma linha da cifra.'); return; }
    if (mn && !(marking && comLetra())) { if (popId === mn.dataset.id) { closePop(); drawMarks(); } else openPop(mn.dataset.id); return; }
    if (!marking) { if (metronomoLigado() && !editing && !e.target.closest('[data-ac]')) irComMetronomo(e); return; }
    if (rot) { flash('Desgire a página para marcar.'); return; }
    const s = cur();
    if (!s.dur()) { flash('Toque a música primeiro. Depois clique no que está tocando.'); return; }
    const t = s.pos();
    if (isScore()) {
      const m = measureAt(e);
      if (!m) { flash('Clique em cima de um compasso da partitura.'); return; }
      const sm = scoreMap(s.dur()), sc = sm.sc, kb = sm.kAt(t);
      const occ = []; sc.order.forEach((mi, k) => { if (sc.M[mi].id === m.id) occ.push(k); });
      if (!occ.length) { flash('Esse compasso não é tocado na ordem atual. Confira o roteiro.'); return; }
      const k = occ.reduce((a, b) => Math.abs(b - kb) < Math.abs(a - kb) ? b : a);
      const kOf = mk => { const o = []; sc.order.forEach((mi, j) => { if (sc.M[mi].id === mk.mi) o.push(j); }); return o; };
      /* tira marcas que ficariam fora de ordem com a nova (antes no tempo e depois na música, ou o contrário) */
      S.marks = S.marks.filter(x => x.mi == null || (Math.abs(x.t - t) > 1500 && !kOf(x).every(j => (x.t < t && j >= k) || (x.t > t && j <= k))));
      S.marks.push({ t: Math.round(t), mi: m.id });
      S.marks.sort((a, b) => a.t - b.t);
      saveMarks();
      holdUntil = 0; follow = now() + 1500;
      flash('Marca salva: compasso ' + (sc.M.indexOf(m) + 1) + ' em ' + fmt(t) + '. Marque outro mais adiante para acertar o andamento.');
      return;
    }
    /* com o Roteiro aberto o clique cai no quadro da linha (.mnum); senão, na página */
    const lin = mn && lineModel()?.U.find(x => x.id === mn.dataset.id), pg = e.target.closest('.pg'); if (!pg && !lin) return;
    let pf = lin?.pf0;
    if (!lin) { const r = pg.getBoundingClientRect(); pf = S.pages.findIndex(p => p.el === pg) + Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)); }
    if (lineOn()) {
      const lm = lineModel();
      const u = lin || linhaEm(lm, pf);
      const occ = []; lm.order.forEach((ui, k) => { if (lm.U[ui].id === u.id) occ.push(k); });
      if (!occ.length) { flash('Essa linha não é tocada na ordem atual. Confira o roteiro.'); return; }
      S.marks = S.marks.filter(x => x.li == null || Math.abs(x.t - t) > 1500);
      S.marks.push({ t: Math.round(t), li: u.id });
      S.marks.sort((a, b) => a.t - b.t);
      saveMarks();
      holdUntil = 0; follow = now() + 1500;
      flash('Marca salva: linha ' + (lm.U.indexOf(u) + 1) + ' em ' + fmt(t) + '.');
      return;
    }
    S.marks = S.marks.filter(m => m.pf == null || (Math.abs(m.t - t) > 1500 && !(m.t < t && m.pf > pf) && !(m.t > t && m.pf < pf)));
    S.marks.push({ t: Math.round(t), pf: Math.round(pf * 1e4) / 1e4 });
    S.marks.sort((a, b) => a.t - b.t);
    saveMarks();
    holdUntil = 0; follow = now() + 1500;
    flash('Marca salva em ' + fmt(t) + '. Pode marcar outras linhas, ou desligue “Marcar” para terminar.');
  });
}
/* botão do relógio: o que o app lembra desta cifra, e "esquecer" */
export function memUi() {
  const r = S ? resumo(S.name) : [];
  $('memBtn').classList.toggle('has', r.length > 0);
  $('memList').innerHTML = r.length ? r.map(x => '<li>' + esc(x) + '</li>').join('') : '<li>Nada ainda.</li>';
  $('memForget').disabled = !r.length;
}
const memOpen = v => { if (v) memUi(); $('memPop').hidden = !v; $('memBtn').setAttribute('aria-expanded', v); };
$('memBtn').onclick = e => { e.stopPropagation(); memOpen($('memPop').hidden); };
$('memPop').onclick = e => e.stopPropagation();
/* celular: menu ⋮ da barra do PDF. Fica aberto ao tocar em Girar (dá para girar de novo) e no relógio, que abre ali dentro */
const maisOpen = v => { $('maisPop').hidden = !v; $('maisBtn').setAttribute('aria-expanded', v); if (!v) memOpen(false); };
$('maisBtn').onclick = () => maisOpen($('maisPop').hidden);
document.addEventListener('click', e => { if (!$('maisPop').hidden && !e.target.closest('#maisBtn,#rotBtn,.memWrap')) maisOpen(false); });
document.addEventListener('click', () => { if (!$('memPop').hidden) memOpen(false); });
/* celular: as ferramentas do cabeçalho (afinador, acordes, campo, conta) ficam atrás de um botão, com o nome inteiro */
const ferOpen = v => { $('ferPop').hidden = !v; $('ferBtn').setAttribute('aria-expanded', v); };
$('ferBtn').onclick = () => ferOpen($('ferPop').hidden);
document.addEventListener('click', e => { if (!$('ferPop').hidden && !e.target.closest('#ferBtn')) ferOpen(false); });
/* Esc fecha primeiro o menu aberto, e só na vez seguinte sai do que está por baixo (Marcar, anotações, modo estudo).
   No modo estudo o #ritmoPop fica sempre à vista, dentro do menu flutuante: ali não há o que fechar */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  const m = [['memPop', memOpen, 'memBtn'], ['maisPop', maisOpen, 'maisBtn'], ['ritmoPop', ritmoOpen, 'ritmoBtn'], ['ferPop', ferOpen, 'ferBtn'], ['pickMenu', menuOpen, 'pickBtn'], ['tabMixPop', () => $('tabMix').click(), 'tabMix']].find(([p]) => !$(p).hidden && !(p === 'ritmoPop' && zOn));
  if (!m) return;
  e.stopPropagation(); m[1](false); $(m[2]).focus();
}, true);
/* "Esquecer" pergunta antes, para um toque sem querer não apagar marcas e Roteiro */
$('memForget').onclick = () => {
  if (!S) return;
  memOpen(false); maisOpen(false);
  const d = $('memConfirm');
  $('memConfirmName').textContent = semExt(S.name);
  $('memConfirmList').innerHTML = resumo(S.name).map(x => '<li>' + esc(x) + '</li>').join('');
  d.dataset.name = S.name; d.returnValue = '';
  d.showModal();
};
$('memConfirm').addEventListener('close', async () => {
  const d = $('memConfirm');
  if (d.returnValue !== 'ok' || !S || S.name !== d.dataset.name) return;
  const name = S.name;
  fecharTexto(); pararAnotar(); /* antes de esquecer: ao fechar, eles guardam o que estava sendo escrito */
  esquecer(name); loopReset(); musKey = '';
  const doc = await docP, tok = ++openTok;
  await showDoc(doc, name, tok);
  if (tok === openTok) flash('Pronto: esta cifra voltou ao jeito original.');
});
/* sem cifra aberta o #status fica escondido: o aviso aparece sozinho no mesmo canto (#aviso) */
let tAviso = 0;
export function flash(t) {
  infoMsg = t; infoMsgUntil = now() + 5000;
  if (S) { infoUi(); return; }
  $('aviso').textContent = t; $('aviso').hidden = false;
  clearTimeout(tAviso); tAviso = setTimeout(() => { $('aviso').hidden = true; }, 5000);
}
/* ajuda no canto: o × fecha. A ajuda fixa fica fechada (lembrado) até o "?"; as instruções de Roteiro/Marcar
   fecham até sair do modo; avisos curtos (flash) aparecem sempre. */
let helpOff = store.get('ce_help') === 'off', modeX = '', infoKind = '', ajudaTodo = false, ajudaDe = null;
export function infoUi() {
  if (!S) return;
  /* curto: resumo de uma linha; o texto inteiro (t) abre em "Como ajustar" */
  let t, k = 'help', curto = '';
  const sc = isScore();
  if (marking) k = 'mark'; else if (editing && (sc || lineModel())) k = 'edit';
  if (modeX && modeX !== k) modeX = '';
  infoKind = k;
  if (now() < infoMsgUntil) t = infoMsg;
  else if (marking) t = sc ? 'Com a música tocando, clique no compasso que está tocando agora. Melhor: marque o 1º compasso quando a música entrar e outro perto do fim.' : 'Com a música tocando, clique na linha da cifra que está tocando agora.';
  else if (!sc && lineModel() && !lineModel().order.length) t = 'Todas as linhas estão ignoradas no Roteiro: a cifra rola pela duração da música. Desmarque “Ignorar esta linha” em alguma.';
  else if (editing && !sc && lineModel()) { const lm = lineModel(); t = `Roteiro da letra: use “+ Repetição” para cada trecho que se repete, e clique numa linha para ignorar, pular para outra ou terminar a música. Ordem tocada (${lm.order.length} linhas): ${lineOrderText(lm)}`; }
  else if (editing && sc) t = `Roteiro: clique num compasso para ajustar ritornelo, casa, D.S., Coda… Ordem tocada (${sc.order.length} compassos): ${orderText(sc)}`;
  else if (rot) t = 'Página girada: a rolagem automática fica pausada até voltar a posição normal.';
  else if (!scrollOn) t = 'Rolagem automática desligada.';
  else if (metronomoLigado()) { curto = 'Só o metrônomo'; t = metronomoInfo(); }
  else if (!cur().dur()) t = 'Toque a música para a cifra rolar junto.';
  else if (sc) {
    const nm = S.marks.filter(m => m.mi != null).length, reps = sc.order.length - new Set(sc.order).size;
    const tp = tempoNow(sc);
    curto = `${sc.M.length} compassos, ` + (tp ? tp.bpm + ' BPM' : 'falta o BPM');
    t = `Partitura: ${sc.M.length} compassos, ${sc.order.length} tocados${reps ? ' com as repetições' : ''}. ` +
      (tp ? `Andamento ${tp.bpm} BPM${tp.auto ? ' (automático, ' + tp.auto + ')' : ''} em ${tp.sig}${tp.sigSrc && tp.sigSrc !== 'sua' ? ' (lido ' + (tp.sigSrc === 'duração' ? 'pela duração' : 'na partitura') + ')' : ''}: cada compasso dura ${(tp.D / 1000).toFixed(2).replace('.', ',')} s. ` : 'Digite o BPM da música para o quadro andar no tempo certo. ') +
      (nm ? `${nm} marca${nm > 1 ? 's' : ''} sua${nm > 1 ? 's' : ''}.` : 'Para acertar o andamento, ligue “Marcar” e clique no 1º compasso quando a música entrar.') +
      ' Confira a ordem em “Roteiro”.';
  } else if (lineOn()) {
    const ln = lineMap(cur().dur()), nm = S.marks.filter(m => m.li != null).length;
    curto = `Seguindo o seu roteiro, ${ln.K} linhas`;
    t = `Seguindo o seu roteiro (${ln.K} linhas na ordem)` + (ln.lyr ? `, com a letra sincronizada (${ln.lyr} linhas).` : '. Sem letra sincronizada: use “Marcar”, dentro do Roteiro, para acertar o tempo.');
    if (nm) t += ` ${nm} marca${nm > 1 ? 's' : ''} sua${nm > 1 ? 's' : ''}.`;
  } else {
    const mp = timeMap(cur().dur()), nm = S.marks.filter(m => m.pf != null).length;
    curto = mp.kind === 'letra' ? 'Seguindo a letra' : S.lyrState === 'busca' ? 'Procurando a letra…' : 'Rolando pela duração da música';
    t = mp.kind === 'letra' ? `Seguindo a letra (${S.lyr.length} linhas sincronizadas).` : 'Rolando no ritmo da duração da música. Se adiantar ou atrasar, use “Marcar”' + ($('markBtn').hidden ? ', dentro do Roteiro.' : '.');
    if (mp.kind !== 'letra' && S.lyrState === 'busca') t = 'Procurando a letra sincronizada… ' + t;
    if (mp.kind !== 'letra' && S.lyrState === 'nao-casou') t = 'A letra encontrada não bateu com esta cifra. ' + t;
    if (nm) t += ` ${nm} marca${nm > 1 ? 's' : ''} sua${nm > 1 ? 's' : ''}.`;
  }
  if (!editing && !marking && now() >= infoMsgUntil && now() < holdUntil) { t = 'Você rolou a cifra. A rolagem automática volta em instantes.'; curto = ''; }
  const vis = now() < infoMsgUntil || (k === 'help' ? !helpOff : modeX !== k);
  if (!vis) t = '';
  $('helpBtn').hidden = vis;
  if ($('syncInfo').textContent !== t) $('syncInfo').textContent = t;
  if (S !== ajudaDe) { ajudaDe = S; ajudaTodo = false; }
  const c = vis && !ajudaTodo ? curto : '';
  if ($('syncCurto').textContent !== c) $('syncCurto').textContent = c;
  $('syncMais').hidden = !c;
  $('status').classList.toggle('curta', !!c);
}
$('syncMais').onclick = () => { ajudaTodo = true; infoUi(); };
$('statusX').onclick = () => {
  infoMsgUntil = 0; ajudaTodo = false;
  if (infoKind === 'help') { helpOff = true; store.set('ce_help', 'off'); } else modeX = infoKind;
  infoUi();
};
$('helpBtn').onclick = () => { ajudaTodo = true; helpOff = false; modeX = ''; store.set('ce_help', null); infoUi(); };
setInterval(() => { lyrCheck(); infoUi(); }, 1000);

/* ---------- Laço da rolagem automática (a cada quadro de vídeo) ----------
   Pega o tempo da música (cur().pos()) e o converte em posição na cifra com um de três modelos:
   partitura → scoreMap (compasso), cifra com Roteiro da letra → lineMap (linha), outras → timeMap (pf).
   Com a cifra em texto aberta, seguirTexto (cifra-texto.js) acha o mesmo lugar no texto, e é ele que rola.
   Depois rola suavemente para deixar essa posição a 30% do topo da tela. */
let lastScoreSig = '';
function frame() {
  requestAnimationFrame(frame);
  if (!S || !S.pages.length) return;
  const s = cur(), dur = s.dur(), sc = isScore();
  if (sc && sc !== S.lastSc) { S.lastSc = sc; drawMarks(); }
  /* cifra com letra: o botão Roteiro aparece assim que as linhas do PDF são lidas */
  if (!sc) { const lm = lineModel(); if (!!lm !== !$('roteiro').hidden || $('markBtn').hidden !== marcarNoRoteiro() || (lm && editing && lm !== S.lastLm)) { S.lastLm = lm; drawMarks(); } }
  /* o giro é só do PDF: o texto continua rolando */
  const texto = textoAberto();
  /* só com o metrônomo, o lugar vem dele: na partitura nem precisa de música; na cifra com letra a duração dela ainda conta */
  const mt = metronomoLugar();
  if ((!dur && !(sc && mt)) || (rot && !texto)) { S.cursor.hidden = true; S.mbox.hidden = true; pararTexto(); return; }
  const pos = mt ? mt.ms ?? mt.k * 1e4 : s.pos(), playing = andando(), t = now();
  let y, onde;
  if (sc) {
    const K = sc.order.length, k = mt?.k != null ? Math.min(mt.k, K - 0.001) : scoreMap(dur).kAt(pos), n = Math.max(0, Math.min(K - 1, Math.floor(k))), m = sc.M[sc.order[n]], r = mRect(m);
    S.cursor.hidden = true;
    S.mbox.hidden = !scrollOn;
    const sig = m.id + '|' + Math.round(r.x) + '|' + Math.round(r.y) + '|' + Math.round(r.w);
    if (sig !== lastScoreSig) { lastScoreSig = sig; S.mbox.style.cssText = `left:${r.x}px;top:${r.y - r.h * 0.6}px;width:${r.w}px;height:${r.h * 1.9}px`; }
    S.mbar.style.left = Math.max(0, Math.min(1, k - n)) * 100 + '%';
    y = r.y - r.h * 1.2; onde = { id: m.id, f: k - n };
  } else {
    let pf;
    if (lineOn()) {
      const ln = lineMap(dur), k = ln.kAt(pos), n = Math.floor(k), u = ln.lm.U[ln.lm.order[n]];
      pf = u.pf0 + (k - n) * (u.pf1 - u.pf0);
    } else pf = lerp(timeMap(dur).pts, pos, 't', 'pf');
    y = pxOf(pf); onde = { pf };
    S.mbox.hidden = true;
    S.cursor.hidden = !scrollOn;
    S.cursor.style.top = y + 'px';
  }
  if (Math.abs(pos - lastPos) > 1500) follow = t + 1500;
  lastPos = pos;
  const tx = texto && seguirTexto(onde, dur ? pos / dur : 0, scrollOn);
  if (texto && !tx) return;
  /* editando o Roteiro ou anotando a cifra fica parada (não dá para escrever em cima dela andando); com o Marcar ligado ela acompanha a música */
  if (!scrollOn || (editing && !marking) || anotando() || t < holdUntil || (!playing && t > follow)) return;
  const el = tx ? tx.el : S.el, target = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, (tx ? tx.y : S.box.offsetTop + y) - el.clientHeight * 0.3));
  const d = target - el.scrollTop;
  if (Math.abs(d) < 0.5) return;
  el.scrollTop += Math.abs(d) > el.clientHeight * 1.5 ? d : d * 0.12;
}
requestAnimationFrame(frame);
rateUi();

/* ---------- Colunas com largura ajustável ---------- */
{
  const app = document.querySelector('.app');
  const cfg = {
    side: { el: $('splitSide'), v: '--sw', key: 'ce_sw', def: 280, min: 160, max: () => Math.min(600, innerWidth - 640), calc: (x, r) => x - $('side').getBoundingClientRect().left },
    music: { el: $('splitMusic'), v: '--mw', key: 'ce_mw', def: 420, min: 280, max: () => Math.min(900, innerWidth - 360), calc: x => innerWidth - x }
  };
  const apply = (c, w, save) => {
    w = Math.round(Math.max(c.min, Math.min(Math.max(c.min, c.max()), w)));
    app.style.setProperty(c.v, w + 'px');
    c.el.setAttribute('aria-valuenow', w);
    if (save) store.set(c.key, String(w));
  };
  for (const c of Object.values(cfg)) {
    const saved = +store.get(c.key);
    apply(c, saved || c.def);
    c.el.addEventListener('pointerdown', e => {
      e.preventDefault();
      c.el.setPointerCapture(e.pointerId);
      c.el.classList.add('on'); document.body.classList.add('dragging');
      const move = ev => apply(c, c.calc(ev.clientX));
      const up = ev => {
        c.el.releasePointerCapture(ev.pointerId);
        c.el.classList.remove('on'); document.body.classList.remove('dragging');
        c.el.removeEventListener('pointermove', move); c.el.removeEventListener('pointerup', up); c.el.removeEventListener('pointercancel', up);
        apply(c, c.calc(ev.clientX), true);
      };
      c.el.addEventListener('pointermove', move); c.el.addEventListener('pointerup', up); c.el.addEventListener('pointercancel', up);
    });
    c.el.addEventListener('dblclick', () => { store.set(c.key, null); apply(c, c.def); });
    c.el.addEventListener('keydown', e => {
      const cur = parseFloat(getComputedStyle(app).getPropertyValue(c.v)) || c.def;
      const d = e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0;
      if (d) { e.preventDefault(); apply(c, cur + (c === cfg.music ? -d : d), true); }
    });
  }
  addEventListener('resize', () => { for (const c of Object.values(cfg)) apply(c, parseFloat(getComputedStyle(app).getPropertyValue(c.v)) || c.def); });
}

/* ---------- Primeiro acesso: boas-vindas e cifra de exemplo ---------- */
const DEMO = { name: 'Chorinho de Boas-Vindas', base: 'demo/chorinho-de-boas-vindas' };
let demoFiles = null;
const demoLoad = () => demoFiles ||= Promise.all(['pdf', 'mp3'].map(async ext => {
  const r = await fetch(DEMO.base + '.' + ext);
  if (!r.ok) throw new Error('não foi possível baixar a cifra de exemplo');
  return new File([await r.blob()], DEMO.name + '.' + ext, { type: ext === 'pdf' ? 'application/pdf' : 'audio/mpeg' });
})).catch(err => { demoFiles = null; throw err; });
function demoPlay([pdf, mp3]) {
  welcomeClose();
  plSkipFind = pdf.name;
  /* o exemplo não está na árvore: a cifra anterior deixa de ser a marcada */
  if (curPath) { curPath = null; if (treeItems.length) renderTree(true); }
  tab('file');
  loadAudio(mp3, true);
  $('fInfo').textContent = 'Áudio de exemplo (choro, livre para usar). Acompanhe a cifra: ela rola sozinha.';
  openPdf(pdf);
  au.play().catch(() => { $('fInfo').textContent = 'Aperte o play aqui para ouvir o exemplo.'; });
  scrollTo({ top: 0, behavior: 'smooth' });
}
async function demoOpen() {
  /* já baixado: tudo na mesma ação do toque, para o navegador deixar o áudio começar sozinho */
  if (demoFiles?.ready) return demoPlay(demoFiles.ready);
  const b = $('wDemo'), t = b.textContent;
  b.disabled = true; b.textContent = 'Carregando o exemplo…';
  try { demoPlay(await demoLoad()); }
  catch (err) { flash('Exemplo: ' + err.message); }
  finally { b.disabled = false; b.textContent = t; }
}
const premUi = () => {
  const v = store.get('ce_premium');
  $('wPremY').setAttribute('aria-pressed', v === 'sim'); $('wPremN').setAttribute('aria-pressed', v === 'nao');
};
/* a resposta fica guardada (ce_premium) e escolhe a aba padrão; sem Premium, o YouTube */
$('wPremY').onclick = () => { store.set('ce_premium', 'sim'); tab('prem'); premUi(); };
$('wPremN').onclick = () => { store.set('ce_premium', 'nao'); tab('yt'); premUi(); };
function welcomeOpen() {
  premUi();
  demoLoad().then(f => { demoFiles.ready = f; }, () => {});
  if (!$('welcome').open) $('welcome').showModal();
}
function welcomeClose() { store.set('ce_welcome', '1'); if ($('welcome').open) $('welcome').close(); }
$('welcome').addEventListener('close', () => { store.set('ce_welcome', '1'); aceitar(); });
$('wDemo').onclick = demoOpen;
$('pickDemo').onclick = () => { $('wDemo').click(); };
$('pickHelp').onclick = welcomeOpen;
$('wFile').onclick = () => { welcomeClose(); $('pdfInput').click(); };
$('wDir').onclick = () => { welcomeClose(); $('dirInput').click(); };
$('wDrive').onclick = () => { welcomeClose(); driveStart(); };

/* conta e nuvem (nuvem.js): aqui no fim porque ela pode avisar algo (flash) logo ao abrir */
/* os MP3 das pastas ficam só no aparelho: a nuvem nem fica sabendo deles */
const upCifras = async () => (await upAll()).filter(r => isCifra({ name: r.name }));
iniciarNuvem({ upAll: upCifras, upGet, upSave, upDel, tipoDe, flash, avisarErro, aoChegar: upChegou, aoSumir: upSumiu, antesDeSair: treeSaveJump });
/* depois da nuvem ligada, para a limpeza subir também para a conta */
limparDadosDaApi(store, Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)));

/* ---------- Início: volta do login do Spotify, aba inicial e boas-vindas ----------
   O login do Spotify troca de página e volta com ?code=… (ou ?error=…) na URL. */
(async () => {
  const q = new URLSearchParams(location.search);
  if (q.get('error')) { tab('prem'); $('premMsg').textContent = 'Login cancelado: ' + q.get('error'); history.replaceState(null, '', REDIRECT); return; }
  if (q.get('code')) {
    tab('prem');
    try { await tokenReq({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: sessionStorage.getItem('ce_ver') || '' }); }
    catch (err) { avisarErro('spotify-login', err); $('premMsg').textContent = err.message; }
    history.replaceState(null, '', REDIRECT);
  }
  if (store.get('ce_tok')) { const t = store.get('ce_tab'); tab(t === 'yt' || t === 'link' ? t : 'prem'); startSdk(); }
  else {
    /* quem disse "Não tenho" Premium antes da aba YouTube existir tinha ficado no Link Spotify: passa uma vez para o YouTube */
    if (store.get('ce_premium') === 'nao' && !store.get('ce_ytmig')) { store.set('ce_ytmig', '1'); if (store.get('ce_tab') !== 'prem') store.set('ce_tab', 'yt'); }
    const t = store.get('ce_tab');
    tab(t === 'link' || t === 'yt' ? t : !t && store.get('ce_premium') === 'nao' ? 'yt' : 'prem');
    if (!store.get('ce_welcome') && !q.get('code')) welcomeOpen();
  }
})().finally(() => { iniciarTermos(contarAbertura); contarAbertura(); });
