import { $, PLAY, PAUSE, fmt, store, esc, trackId, stem, byName } from './util.js';
import { fold, hiName, tidyName, segCounts, bestMatch, findSheetIn, clean, GENERIC, ytIdOf, isoMs, ytParse, norm, toks } from './nomes.js';


/* ---------- PDF ---------- */
let pdfUrl = null, docP = null, S = null, openTok = 0, plSkipFind = null;
async function pdfjs() {
  if (!window.pdfjsLib) await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = ok; s.onerror = () => no(new Error('Não foi possível carregar o leitor de PDF. Verifique a internet.')); document.head.append(s);
  });
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return pdfjsLib;
}
async function openPdf(file) {
  if (!file || !isPdf(file)) return;
  const tok = ++openTok;
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(file);
  $('pdfName').textContent = file.name;
  loopReset();
  lastGuess = { title: '', artist: '' };
  const fromMusic = plSkipFind === file.name;
  if (fromMusic) plSkipFind = null;
  /* cifra aberta à mão: procura o áudio dela (mesmo nome na pasta da cifra, ou na lista de músicas do modo Áudio) */
  let a = fromMusic ? null : audioByName.get(stem(file.name));
  const ai = !fromMusic && !a ? audioForSheet(file.name) : null;
  if (a) loadAudio(a, true);
  else if (ai && curTab === 'file') aPlay(ai, false);
  docP = file.arrayBuffer().then(async buf => (await pdfjs()).getDocument({ data: buf }).promise);
  if (!fromMusic && !(ai && curTab === 'file')) autoFind(file);
  let doc;
  try { doc = await docP; } catch (err) { if (tok === openTok) $('view').innerHTML = '<div class="drop"><b>Não deu para abrir o PDF</b><span>' + esc(err.message || err) + '</span></div>'; return; }
  if (tok === openTok) showDoc(doc, file.name, tok);
}
const isPdf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
const isAudio = f => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus)$/i.test(f.name);
let audioByName = new Map();
const menuOpen = v => { $('pickMenu').hidden = !v; $('pickBtn').setAttribute('aria-expanded', v); };
$('pickBtn').onclick = e => { e.stopPropagation(); menuOpen($('pickMenu').hidden); };
document.addEventListener('click', () => menuOpen(false));
$('pickFile').onclick = () => $('pdfInput').click();
$('pickDir').onclick = () => $('dirInput').click();
$('pdfInput').onchange = e => { openPdf(e.target.files[0]); e.target.value = ''; };
$('dirInput').onchange = e => { driveSrc(null); treeDel(); buildTree([...e.target.files].map(f => ({ path: f.webkitRelativePath || f.name, file: f }))); e.target.value = ''; };

/* barra lateral */
let curPath = null;
function side(show) {
  $('side').hidden = !show;
  $('sideBtn').setAttribute('aria-expanded', show);
  store.set('ce_side', show ? '1' : '0');
}
$('sideBtn').onclick = () => side($('side').hidden);
if (store.get('ce_side') === '1') side(true);

let treeItems = [];
/* ---------- Cifras enviadas pelo app: ficam guardadas neste navegador (IndexedDB) ---------- */
const UP_DIR = 'Enviadas pelo app';
let upItems = [];
const upDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('cifra-expert', 2);
  r.onupgradeneeded = () => { for (const [n, k] of [['up', 'name'], ['tree', 'k']]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: k }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function upAll() {
  try { const db = await upDb(); return await new Promise(ok => { const q = db.transaction('up').objectStore('up').getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); }); } catch { return []; }
}
async function upSave(file) {
  try { const db = await upDb(); await new Promise((ok, no) => { const t = db.transaction('up', 'readwrite'); t.objectStore('up').put({ name: file.name, blob: file, at: Date.now() }); t.oncomplete = ok; t.onerror = () => no(t.error); }); return true; } catch { return false; }
}
/* ---------- A árvore de cifras sobrevive ao recarregar a página ----------
   O login do Spotify troca de página (vai ao spotify.com e volta), e isso apagava a árvore da memória.
   Pasta do Google Drive: a lista (nomes e ids, sem os PDFs) fica guardada e volta sempre.
   Pasta do aparelho: o navegador não deixa reabrir a pasta sozinho, então os PDFs são guardados
   só na hora de sair para o login e voltam uma vez, logo depois. */
const TREE_JUMP_MS = 15 * 60e3;
async function treeDb(mode, fn) {
  try { const db = await upDb(); return await new Promise(ok => { const t = db.transaction('tree', mode); const q = fn(t.objectStore('tree')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ok(null); }); } catch { return null; }
}
const treeDel = () => treeDb('readwrite', o => o.delete('cur'));
/* jump: a página vai ser trocada agora (login/sair do Spotify); guarda também a cifra aberta */
function treeSave(jump) {
  const drive = !$('driveSrc').hidden && !!gFolder;
  if (!treeItems.some(i => !i.up)) return drive ? Promise.resolve() : treeDel();
  const items = treeItems.filter(i => !i.up).map(i => ({
    path: i.path, name: i.file.name, drive: i.drive,
    blob: i.file instanceof Blob && (!drive || jump && i.path === curPath) ? i.file : undefined
  }));
  const audio = drive ? [] : [...audioByName.values()];
  return treeDb('readwrite', o => o.put({ k: 'cur', src: drive ? 'drive' : 'local', folder: drive ? gFolder : null, at: Date.now(), jump: !!jump, curPath: jump ? curPath : null, side: !$('side').hidden, items, audio }));
}
/* antes de sair da página: guarda, mas sem segurar o login mais de 5 s */
const treeSaveJump = () => Promise.race([treeSave(true), new Promise(ok => setTimeout(ok, 5000))]);
async function treeRestore() {
  const s = await treeDb('readonly', o => o.get('cur'));
  if (!s?.items) return false;
  const fresh = s.jump && Date.now() - s.at < TREE_JUMP_MS;
  if (s.src === 'local' && !fresh) { treeDel(); return false; }
  if (treeItems.some(i => !i.up)) return true; /* o usuário já abriu outra pasta enquanto isso */
  const items = s.items.map(i => ({ path: i.path, file: i.blob ? (i.blob instanceof File ? i.blob : new File([i.blob], i.name, { type: 'application/pdf' })) : { name: i.name, type: 'application/pdf' }, ...(i.drive ? { drive: i.drive } : {}) }));
  for (const f of s.audio || []) items.push({ path: '_/' + f.name, file: f });
  if (s.src === 'drive') { gFolder = s.folder || gFolder; driveSrc(gFolder); } else driveSrc(null);
  buildTree(items);
  if (s.src === 'drive' && !s.items.length) $('dirName').textContent = gFolder.name + ' · nenhum PDF';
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
  upItems = list.map(r => ({ name: r.name, file: new File([r.blob], r.name, { type: 'application/pdf' }) }));
  return treeRestore();
}).then(restored => {
  if (!restored && upItems.length && !treeItems.length) buildTreeQuiet();
});
function buildTreeQuiet() {
  const keep = $('side').hidden;
  buildTree([]); if (keep) side(false);
}
function buildTree(items) {
  audioByName = new Map(items.filter(i => i.file instanceof Blob && isAudio(i.file)).map(i => [stem(i.file.name), i.file]));
  items = items.filter(i => isPdf(i.file));
  const root = items[0]?.path.split('/')[0] || 'Cifras';
  /* cifras enviadas pelo app (guardadas no navegador) entram em toda pasta aberta */
  for (const u of upItems) items.push({ path: root + '/' + UP_DIR + '/' + u.name, file: u.file, up: true });
  treeItems = items;
  if (aItems.length) setTimeout(aRender);
  $('dirName').textContent = items.length ? root + ' · ' + items.length + ' cifra' + (items.length > 1 ? 's' : '') : 'Nenhum PDF nessa pasta';
  $('treeFilter').value = '';
  renderTree();
  side(true);
}
const treeWords = () => fold($('treeFilter').value).split(' ').filter(Boolean);
function renderTree() {
  const words = treeWords(), f = words.length > 0;
  const list = treeItems.filter(i => !f || (k => words.every(w => k.includes(w.length > 2 ? w : ' ' + w)))(' ' + fold(i.path.split('/').slice(1).join('/').replace(/\.pdf$/i, '') || i.file.name) + ' '));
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
  const html = n => '<ul>' +
    Object.keys(n.d).sort(byName).map(k => `<li><details${f ? ' open' : ''}><summary>${hiName(k, words)}</summary>${html(n.d[k])}</details></li>`).join('') +
    n.f.sort((a, b) => byName(a.name, b.name)).map(x => `<li><button class="f${x.it.path === curPath ? ' on' : ''}" data-i="${treeItems.indexOf(x.it)}" title="${esc(x.name)}">${hiName(x.name.replace(/\.pdf$/i, ''), words)}</button></li>`).join('') +
    '</ul>';
  $('tree').innerHTML = list.length ? html(root) : '<p class="empty">' + (treeItems.length ? `Nenhuma cifra com “${esc($('treeFilter').value.trim())}”.` : 'Nenhum PDF nessa pasta.') + '</p>';
}
$('treeFilter').oninput = renderTree;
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
  if (!e.target.matches('button.f') || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  e.preventDefault();
  const bs = treeBtns(), i = bs.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
  if (i < 0) $('treeFilter').focus(); else bs[Math.min(i, bs.length - 1)]?.focus();
});
$('tree').onclick = e => {
  const b = e.target.closest('button.f');
  if (!b) return;
  const it = treeItems[+b.dataset.i];
  curPath = it.path;
  $('tree').querySelectorAll('.f.on').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  if (it.drive && !(it.file instanceof Blob)) driveOpen(it); else openPdf(it.file);
};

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
  const entry = e.dataTransfer.items?.[0]?.webkitGetAsEntry?.();
  if (entry?.isDirectory) { const out = []; await walk(entry, out); driveSrc(null); treeDel(); buildTree(out); }
  else { const f = e.dataTransfer.files[0]; if (f && isAudio(f)) loadAudio(f); else openPdf(f); }
});

/* ---------- Google Drive ---------- */
/* IDs públicos do app (não são segredo). Com eles preenchidos, quem abre o site só faz login; quem quiser pode usar os seus em "Usar meu próprio…" */
const APP_SPOTIFY_CID = 'bd64e3bb083347298444453aa478ac12';
const APP_GOOGLE_CID = '834111918121-289bhonos52r3socd4h1t5ai22utk6o1.apps.googleusercontent.com';
const spCid = () => store.get('ce_cid') || APP_SPOTIFY_CID;
const gCid = () => store.get('ce_gcid') || APP_GOOGLE_CID;
const GD_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const FOLDER = 'application/vnd.google-apps.folder', SHORTCUT = 'application/vnd.google-apps.shortcut';
let gTok = null, gExp = 0, gClient = null, gWait = null;
try { const t = JSON.parse(sessionStorage.getItem('ce_gtok') || 'null'); if (t && t.exp > Date.now() + 60e3) { gTok = t.tok; gExp = t.exp; } } catch {}
$('gdOrigin').textContent = location.origin;
function gisLoad() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return gisLoad.p ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = ok; s.onerror = () => { gisLoad.p = null; no(new Error('Não consegui carregar o login do Google. Verifique a internet.')); };
    document.head.append(s);
  });
}
function gisInit() {
  const cid = gCid();
  if (!cid || !window.google?.accounts?.oauth2) return null;
  if (gClient?.cid === cid) return gClient;
  gClient = google.accounts.oauth2.initTokenClient({
    client_id: cid, scope: GD_SCOPE,
    callback: r => {
      const w = gWait; gWait = null;
      if (r.error) return w?.no(new Error(r.error === 'access_denied' ? 'Você não autorizou o acesso ao Drive.' : 'Erro do Google: ' + (r.error_description || r.error)));
      gTok = r.access_token; gExp = Date.now() + (+r.expires_in || 3600) * 1000;
      try { sessionStorage.setItem('ce_gtok', JSON.stringify({ tok: gTok, exp: gExp })); } catch {}
      w?.ok(gTok);
    },
    error_callback: e => { const w = gWait; gWait = null; w?.no(new Error(e.type === 'popup_closed' ? 'A janela do Google foi fechada antes de terminar.' : e.type === 'popup_failed_to_open' ? 'O navegador bloqueou a janela do Google. Permita pop-ups para este endereço e tente de novo.' : 'Erro no login do Google.')); }
  });
  gClient.cid = cid;
  return gClient;
}
if (gCid()) gisLoad().then(gisInit).catch(() => {});
/* Pede o token. Chame direto de um clique: o Google abre uma janela. */
function gToken() {
  if (gTok && gExp > Date.now() + 60e3) return Promise.resolve(gTok);
  const c = gisInit();
  if (!c) return gisLoad().then(() => { throw new Error('O login do Google acabou de carregar. Clique de novo.'); });
  return new Promise((ok, no) => { gWait = { ok, no }; c.requestAccessToken({ prompt: gTok ? '' : undefined }); });
}
function gForget() { gTok = null; gExp = 0; try { sessionStorage.removeItem('ce_gtok'); } catch {} }
async function gApi(path, params = {}, raw) {
  if (!gTok) throw new Error('Conecte o Google Drive de novo.');
  const u = new URL('https://www.googleapis.com/drive/v3/' + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + gTok } });
  if (r.status === 401) { gForget(); throw new Error('A conexão com o Google expirou. Clique de novo para reconectar.'); }
  if (!r.ok) {
    let m = ''; try { m = (await r.json()).error?.message || ''; } catch {}
    if (r.status === 403 && /has not been used|disabled/i.test(m)) throw new Error('A Google Drive API não está ativada no seu projeto do Google (passo 2).');
    if (r.status === 404) throw new Error('Pasta ou arquivo não encontrado, ou sua conta não tem acesso a ele.');
    throw new Error('Erro do Google Drive (' + r.status + ')' + (m ? ': ' + m : ''));
  }
  return raw ? r.blob() : r.json();
}
async function gList(q, extra = {}) {
  const out = []; let pageToken = '';
  do {
    const r = await gApi('files', { q, pageSize: 1000, fields: 'nextPageToken,files(id,name,mimeType,shortcutDetails)', orderBy: 'folder,name_natural', supportsAllDrives: true, includeItemsFromAllDrives: true, ...extra, ...(pageToken ? { pageToken } : {}) });
    out.push(...r.files); pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out.map(f => f.mimeType === SHORTCUT && f.shortcutDetails ? { id: f.shortcutDetails.targetId, name: f.name, mimeType: f.shortcutDetails.targetMimeType } : f);
}
const qs = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
/* lê a pasta e todas as subpastas */
async function driveWalk(id, path, out, seen = new Set()) {
  if (seen.has(id)) return; seen.add(id);
  $('dirName').textContent = 'Lendo ' + path + '… ' + out.length + ' cifra' + (out.length === 1 ? '' : 's');
  const files = await gList(`'${qs(id)}' in parents and trashed = false and (mimeType = '${FOLDER}' or mimeType = 'application/pdf' or mimeType = '${SHORTCUT}')`);
  for (const f of files) if (f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.name) && f.mimeType !== FOLDER) out.push({ path: path + '/' + f.name, file: { name: /\.pdf$/i.test(f.name) ? f.name : f.name + '.pdf', type: 'application/pdf' }, drive: f.id });
  for (const f of files) if (f.mimeType === FOLDER) await driveWalk(f.id, path + '/' + f.name.replace(/\//g, '-'), out, seen);
}
let gFolder = null;
try { gFolder = JSON.parse(store.get('ce_gdir') || 'null'); } catch {}
function driveSrc(f) { $('driveSrc').hidden = !f; }
async function driveLoad(folder) {
  side(true);
  $('tree').innerHTML = '<p class="empty">Lendo a pasta no Google Drive…</p>';
  try {
    const out = [];
    await driveWalk(folder.id, folder.name.replace(/\//g, '-'), out);
    gFolder = folder; store.set('ce_gdir', JSON.stringify(folder));
    driveSrc(folder);
    curPath = null;
    buildTree(out);
    treeSave();
    if (!out.length) $('dirName').textContent = folder.name + ' · nenhum PDF';
  } catch (err) {
    $('dirName').textContent = 'Google Drive';
    $('tree').innerHTML = '<p class="empty">' + esc(err.message) + '</p>';
    driveSrc(gFolder);
  }
}
async function driveOpen(it) {
  $('pdfName').textContent = 'Baixando ' + it.file.name + '…';
  try {
    await gToken();
    const blob = await gApi('files/' + encodeURIComponent(it.drive), { alt: 'media', supportsAllDrives: true }, true);
    it.file = new File([blob], it.file.name, { type: 'application/pdf' });
    if (it.path === curPath) openPdf(it.file);
  } catch (err) { $('pdfName').textContent = err.message; }
}
$('driveReload').onclick = () => { if (gFolder) gToken().then(() => driveLoad(gFolder), err => { $('dirName').textContent = err.message; }); };
$('driveOther').onclick = () => driveStart();

/* janela de configuração */
function setupOpen(msg) {
  $('gdCid').value = store.get('ce_gcid') || '';
  $('gdSetupErr').textContent = msg || (location.protocol === 'file:' ? 'Atenção: abra o app pelo endereço http://127.0.0.1:8888/, não pelo arquivo direto.' : '');
  $('gdSetup').showModal();
}
$('gdSave').onclick = e => {
  const v = $('gdCid').value.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) { e.preventDefault(); $('gdSetupErr').textContent = 'Isso não parece um ID do cliente do Google. Ele termina em .apps.googleusercontent.com'; return; }
  if (v !== gCid()) { gForget(); gClient = null; }
  store.set('ce_gcid', v);
  gisLoad().then(gisInit).then(() => { $('gdSetupErr').textContent = ''; }).catch(err => { $('gdSetupErr').textContent = err.message; });
};
/* o login precisa de um clique: depois de salvar, a janela de pasta mostra o botão Conectar */
$('gdSetup').onclose = () => { if ($('gdSetup').returnValue === 'ok' && gCid()) pickerOpen(); };

/* janela de escolher pasta */
let gStack = [], gRoot = 'root';
function pickerOpen() {
  $('gdPickErr').textContent = '';
  $('gdLink').value = '';
  if (!$('gdPick').open) $('gdPick').showModal();
  if (!gTok || gExp < Date.now() + 60e3) {
    $('gdCrumbs').innerHTML = '';
    $('gdList').innerHTML = '<li><p>Clique em “Conectar” para o Google pedir sua permissão.</p></li>';
    $('gdUse').textContent = 'Conectar';
    $('gdUse').dataset.mode = 'connect';
    return;
  }
  $('gdUse').textContent = 'Abrir esta pasta';
  $('gdUse').dataset.mode = 'use';
  $('gdLast').hidden = !gFolder;
  if (gFolder) $('gdLast').textContent = 'Última: ' + gFolder.name;
  if (!gStack.length) gGo(gRoot);
  else gShow();
}
async function gGo(root) {
  gRoot = root;
  document.querySelectorAll('#gdPick .roots button[data-root]').forEach(b => b.setAttribute('aria-pressed', b.dataset.root === root));
  gStack = [root === 'root' ? { id: 'root', name: 'Meu Drive' } : { id: null, name: 'Compartilhados comigo' }];
  gShow();
}
async function gShow() {
  const cur = gStack.at(-1);
  $('gdCrumbs').innerHTML = gStack.map((f, i) => i === gStack.length - 1 ? `<span style="padding:4px 8px;font-weight:600">${esc(f.name)}</span>` : `<button type="button" data-i="${i}">${esc(f.name)}</button><span aria-hidden="true" style="padding:4px 0">›</span>`).join('');
  $('gdUse').disabled = !cur.id;
  $('gdList').innerHTML = '<li><p>Carregando…</p></li>';
  try {
    const q = cur.id ? `'${qs(cur.id)}' in parents and trashed = false and (mimeType = '${FOLDER}' or mimeType = '${SHORTCUT}')` : `sharedWithMe = true and trashed = false and mimeType = '${FOLDER}'`;
    const list = (await gList(q)).filter(f => f.mimeType === FOLDER);
    if (gStack.at(-1) !== cur) return;
    $('gdList').innerHTML = list.length ? list.map(f => `<li><button type="button" data-id="${esc(f.id)}" data-name="${esc(f.name)}">${esc(f.name)}</button></li>`).join('') : '<li><p>Nenhuma subpasta aqui.' + (cur.id ? ' Clique em “Abrir esta pasta” para carregar as cifras dela.' : '') + '</p></li>';
  } catch (err) { $('gdList').innerHTML = ''; $('gdPickErr').textContent = err.message; }
}
document.querySelectorAll('#gdPick .roots button[data-root]').forEach(b => b.onclick = () => { if (gTok) gGo(b.dataset.root); });
$('gdCrumbs').onclick = e => { const b = e.target.closest('button[data-i]'); if (b) { gStack = gStack.slice(0, +b.dataset.i + 1); gShow(); } };
$('gdList').onclick = e => { const b = e.target.closest('button[data-id]'); if (b) { gStack.push({ id: b.dataset.id, name: b.dataset.name }); gShow(); } };
$('gdUse').onclick = () => {
  if ($('gdUse').dataset.mode === 'connect') {
    $('gdPickErr').textContent = '';
    gToken().then(() => pickerOpen(), err => { $('gdPickErr').textContent = err.message; });
    return;
  }
  const cur = gStack.at(-1);
  if (!cur?.id) return;
  $('gdPick').close();
  driveLoad({ id: cur.id, name: cur.id === 'root' ? 'Meu Drive' : cur.name });
};
$('gdLinkGo').onclick = async () => {
  const v = $('gdLink').value.trim();
  const id = (v.match(/folders\/([\w-]{10,})/) || v.match(/[?&]id=([\w-]{10,})/) || v.match(/^([\w-]{20,})$/) || [])[1];
  if (!id) { $('gdPickErr').textContent = 'Não reconheci esse link. Ele deve ser algo como drive.google.com/drive/folders/…'; return; }
  try {
    await gToken();
    const f = await gApi('files/' + encodeURIComponent(id), { fields: 'id,name,mimeType', supportsAllDrives: true });
    if (f.mimeType !== FOLDER) { $('gdPickErr').textContent = 'Esse link é de um arquivo, não de uma pasta.'; return; }
    $('gdPick').close();
    driveLoad({ id: f.id, name: f.name });
  } catch (err) { $('gdPickErr').textContent = err.message; }
};
$('gdLast').onclick = () => { if (gFolder) { $('gdPick').close(); driveLoad(gFolder); } };
$('gdChangeId').onclick = () => { $('gdPick').close(); setupOpen(); };
function driveStart() {
  if (location.protocol === 'file:') return setupOpen();
  if (!gCid()) return setupOpen();
  pickerOpen();
}
$('pickDrive').onclick = () => driveStart();

/* ---------- Abas ---------- */
let curTab = 'link';
function tab(which) {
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
  rateUi();
}
$('tabLink').onclick = () => tab('link');
$('tabYt').onclick = () => tab('yt');
$('tabPrem').onclick = () => tab('prem');
$('tabFile').onclick = () => tab('file');

/* ---------- Modo 1: Embed (iFrame API) ---------- */
let eCtl = null, ePaused = true, ePos = 0, eDur = 0, eAt = 0, eMeta = { title: '', artist: '' };
$('ePlay').innerHTML = PLAY;
let eApi = null;
function makeCtl(uri) {
  eApi.createController($('embed'), { uri, width: '100%', height: 152 }, c => {
    eCtl = c;
    c.addListener('playback_update', e => {
      const d = e.data; ePaused = d.isPaused; ePos = d.position; eDur = d.duration; eAt = performance.now();
      $('ePlay').innerHTML = ePaused ? PLAY : PAUSE;
      $('ePlay').setAttribute('aria-label', ePaused ? 'Tocar' : 'Pausar');
      $('eCur').textContent = fmt(ePos); $('eDur').textContent = fmt(eDur);
      $('eFill').style.width = eDur ? (ePos / eDur * 100) + '%' : 0;
    });
  });
}
function loadLink(uri) {
  store.set('ce_link', uri);
  loadMeta(uri);
  if (eCtl) eCtl.loadUri(uri);
  else if (eApi) makeCtl(uri);
}
window.onSpotifyIframeApiReady = api => {
  eApi = api;
  const last = store.get('ce_link');
  if (last) { $('linkInput').value = 'https://open.spotify.com/track/' + last.split(':').pop(); loadLink(last); }
};
async function loadMeta(uri) {
  eMeta = { title: '', artist: '' };
  $('eTitle').textContent = 'Música carregada';
  $('eArtist').textContent = 'Use o botão de tocar abaixo';
  try {
    const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + uri.split(':').pop()));
    const j = await r.json();
    if (j.title) { $('eTitle').textContent = j.title; eMeta = { title: j.title, artist: '' }; }
  } catch {}
}
$('linkForm').onsubmit = e => {
  e.preventDefault();
  const id = trackId($('linkInput').value);
  if (!id) { $('eArtist').textContent = 'Link não reconhecido. Use um link de música (open.spotify.com/track/…).'; return; }
  loadLink('spotify:track:' + id);
};
$('ePlay').onclick = () => eCtl && eCtl.togglePlay();
$('eBack').onclick = () => eCtl && eCtl.seek(Math.max(0, ePos / 1000 - 10));
$('eFwd').onclick = () => eCtl && eCtl.seek(ePos / 1000 + 10);
$('eTrack').onclick = e => { if (!eCtl || !eDur) return; const r = e.currentTarget.getBoundingClientRect(); eCtl.seek((e.clientX - r.left) / r.width * eDur / 1000); };
const es = document.createElement('script');
es.src = 'https://open.spotify.com/embed/iframe-api/v1';
es.async = true;
document.body.append(es);

/* ---------- Modo 2: Premium (PKCE + Web Playback SDK) ---------- */
const REDIRECT = location.origin + location.pathname;
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative';
$('redir').textContent = REDIRECT;
if (location.protocol === 'file:') $('fileWarn').hidden = false;
$('cidInput').value = store.get('ce_cid') || '';

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function login(cid) {
  if (location.protocol === 'file:') { $('premMsg').textContent = 'Abra a página por http://127.0.0.1 (veja as instruções abaixo).'; return; }
  const ver = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const chal = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
  sessionStorage.setItem('ce_ver', ver);
  if (cid !== APP_SPOTIFY_CID) store.set('ce_cid', cid);
  $('premMsg').textContent = 'Abrindo o login do Spotify…';
  await treeSaveJump();
  location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: cid, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES,
    code_challenge_method: 'S256', code_challenge: chal
  });
}
async function tokenReq(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: spCid(), ...params })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.error || 'Falha no login');
  store.set('ce_tok', JSON.stringify({ a: j.access_token, r: j.refresh_token || JSON.parse(store.get('ce_tok') || '{}').r, x: Date.now() + (j.expires_in - 60) * 1000 }));
}
async function token() {
  const t = JSON.parse(store.get('ce_tok') || 'null');
  if (!t) throw new Error('Não conectado');
  if (Date.now() < t.x) return t.a;
  await tokenReq({ grant_type: 'refresh_token', refresh_token: t.r });
  return JSON.parse(store.get('ce_tok')).a;
}
async function api(path, opt = {}) {
  const r = await fetch('https://api.spotify.com/v1' + path, { ...opt, headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' } });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error?.message || ('Erro ' + r.status));
  return j;
}
if (APP_SPOTIFY_CID) {
  /* site com app próprio: um botão de entrar; o campo de Client ID fica escondido em "Usar meu próprio app" */
  $('appLogin').hidden = false; $('cidForm').hidden = true;
  $('setup').querySelector('.hint').textContent = 'Toca a música inteira aqui dentro, com busca e playlists. Precisa de conta Spotify Premium liberada no app.';
  const own = document.createElement('details'); own.innerHTML = '<summary>Usar meu próprio app do Spotify</summary>';
  $('cidForm').hidden = false; own.append($('cidForm')); $('appLogin').after(own);
  $('appLoginBtn').onclick = () => login(spCid());
}
$('cidForm').onsubmit = e => { e.preventDefault(); const v = $('cidInput').value.trim(); if (v) login(v); };
$('logout').onclick = async () => { store.set('ce_tok', null); sdk?.disconnect(); await treeSaveJump(); location.reload(); };

/* volume do player Premium (0–100), guardado no navegador */
const VOL_ON = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';
const VOL_OFF = '<svg viewBox="0 0 24 24"><path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zM19 12c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/></svg>';
let vol = Math.max(0, Math.min(100, +(store.get('ce_vol') ?? 80))), volMuted = store.get('ce_mute') === '1', volPrev = vol || 80;
if (!Number.isFinite(vol)) vol = 80;
const volNow = () => volMuted ? 0 : vol / 100;
function volUi() {
  $('pVol').value = volMuted ? 0 : vol;
  $('pVolOut').textContent = (volMuted ? 0 : vol) + '%';
  $('pMute').innerHTML = volMuted || !vol ? VOL_OFF : VOL_ON;
  $('pMute').setAttribute('aria-label', volMuted ? 'Ligar o som' : 'Tirar o som'); $('pMute').title = $('pMute').getAttribute('aria-label');
}
function volSet(v, muted) {
  vol = Math.round(Math.max(0, Math.min(100, v))); volMuted = !!muted;
  if (vol) volPrev = vol;
  store.set('ce_vol', String(vol)); store.set('ce_mute', volMuted ? '1' : '0');
  volUi(); if (!pendingPause) sdk?.setVolume(volNow());
}
$('pVol').oninput = () => volSet(+$('pVol').value, false);
$('pMute').onclick = () => { if (volMuted || !vol) volSet(vol || volPrev || 80, false); else volSet(vol, true); };
volUi();
let sdk = null, deviceId = null, pPlaying = false, pPos = 0, pDur = 0, pAt = 0, pMeta = { title: '', artist: '' };
$('pPlay').innerHTML = PLAY;
function showState(s) {
  if (!s) return;
  const t = s.track_window.current_track;
  if (pendingPause && t?.uri === pendingPause && !s.paused) {
    pendingPause = null;
    sdk.pause().then(() => sdk.setVolume(volNow()));
  }
  pPlaying = !s.paused; pPos = s.position; pDur = s.duration; pAt = performance.now();
  pMeta = { title: t?.name || '', artist: t?.artists?.[0]?.name || '' };
  plTrack(s, t);
  $('pTitle').textContent = t?.name || '—';
  $('pArtist').textContent = (t?.artists || []).map(a => a.name).join(', ');
  const img = t?.album?.images?.[0]?.url;
  $('pArt').style.backgroundImage = img ? `url("${img}")` : '';
  $('pArt').textContent = img ? '' : '♪';
  $('pPlay').innerHTML = pPlaying ? PAUSE : PLAY;
  $('pPlay').setAttribute('aria-label', pPlaying ? 'Pausar' : 'Tocar');
}
function tick() {
  const pos = pPlaying ? Math.min(pDur, pPos + performance.now() - pAt) : pPos;
  $('pCur').textContent = fmt(pos); $('pDur').textContent = fmt(pDur);
  $('pFill').style.width = pDur ? (pos / pDur * 100) + '%' : 0;
  requestAnimationFrame(tick);
}
let pendingPause = null, pendingAuto = null;
async function playUri(uri, paused) {
  sdk?.activateElement?.();
  plStop();
  if (!deviceId) { $('devState').textContent = 'O player ainda está conectando, tente de novo em instantes.'; return; }
  if (paused) { pendingPause = uri; await sdk.setVolume(0); setTimeout(() => { if (pendingPause === uri) { pendingPause = null; sdk.setVolume(volNow()); } }, 4000); }
  try { await api('/me/player/play?device_id=' + deviceId, { method: 'PUT', body: JSON.stringify({ uris: [uri] }) }); }
  catch (err) { pendingPause = null; sdk.setVolume(volNow()); $('devState').textContent = 'Não foi possível tocar: ' + err.message; }
}
function startSdk() {
  $('setup').hidden = true; $('player').hidden = false;
  requestAnimationFrame(tick);
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdk = new Spotify.Player({ name: 'Cifra Expert', getOAuthToken: cb => token().then(cb).catch(() => {}), volume: volNow() });
    sdk.addListener('ready', ({ device_id }) => { deviceId = device_id; $('devState').textContent = 'Player conectado à sua conta.'; if (pendingAuto) { const g = pendingAuto; pendingAuto = null; runAuto(g); } });
    sdk.addListener('not_ready', () => { deviceId = null; $('devState').textContent = 'Player desconectado.'; });
    sdk.addListener('player_state_changed', showState);
    sdk.addListener('authentication_error', ({ message }) => { $('devState').textContent = 'Erro de login: ' + message; });
    sdk.addListener('account_error', () => { $('devState').textContent = 'Esta conta não é Premium ou não está liberada no app (User Management).'; });
    sdk.addListener('initialization_error', ({ message }) => { $('devState').textContent = 'Seu navegador não suporta o player: ' + message; });
    sdk.connect();
  };
  const s = document.createElement('script');
  s.src = 'https://sdk.scdn.co/spotify-player.js';
  document.body.append(s);
}
$('pPlay').onclick = () => { sdk?.activateElement?.(); sdk?.togglePlay(); };
$('pBack').onclick = () => sdk?.seek(Math.max(0, pPos + (pPlaying ? performance.now() - pAt : 0) - 10000));
$('pFwd').onclick = () => sdk?.seek(pPos + (pPlaying ? performance.now() - pAt : 0) + 10000);
$('pTrack').onclick = e => { if (!sdk || !pDur) return; const r = e.currentTarget.getBoundingClientRect(); sdk.seek(Math.round((e.clientX - r.left) / r.width * pDur)); };

function render(items) {
  $('results').innerHTML = items.length ? items.map(t =>
    `<li><button data-uri="${esc(t.uri)}"><img alt="" src="${esc(t.album?.images?.at(-1)?.url || '')}"><span>${esc(t.name)}<em>${esc(t.artists.map(a => a.name).join(', '))}</em></span></button></li>`
  ).join('') : '<li><small>Nada encontrado. Ajuste o texto da busca acima.</small></li>';
}
const searchTracks = async q => (await api('/search?' + new URLSearchParams({ q, type: 'track', limit: 5 })))?.tracks?.items || [];
$('searchForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('searchInput').value.trim();
  if (!q) return;
  const id = trackId(q);
  if (id) { playUri('spotify:track:' + id); return; }
  try { render(await searchTracks(q)); }
  catch (err) { $('results').innerHTML = `<li><small>${esc(err.message)}</small></li>`; }
};

/* ---------- Playlist: toca uma playlist sua e abre a cifra de cada música ---------- */
let plCur = null, plLastUri = null, plCache = null;
/* música da playlist sem cifra: a coluna da cifra mostra um convite para enviar o PDF */
let plWant = null;
function plNeed(t) {
  plWant = { name: t.name, artist: (t.artists || []).map(a => a.name).join(', '), uri: t.uri };
  ++openTok; S = null; curPath = null; docP = null;
  if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null; }
  $('pdfName').textContent = 'Sem cifra: ' + t.name;
  $('thumbs').hidden = true; $('thumbs').dataset.tok = '';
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
  const saved = await upSave(file);
  upItems = upItems.filter(u => u.name !== file.name).concat({ name: file.name, file });
  const root = treeItems[0]?.path.split('/')[0] || 'Cifras';
  treeItems = treeItems.filter(i => !(i.up && i.file.name === file.name));
  const it = { path: root + '/' + UP_DIR + '/' + file.name, file, up: true };
  treeItems.push(it);
  if (treeItems.length === 1) $('dirName').textContent = root + ' · 1 cifra';
  else $('dirName').textContent = root + ' · ' + treeItems.length + ' cifras';
  side(true);
  curPath = it.path; $('treeFilter').value = ''; renderTree();
  plSay('“' + plWant.name + '”: cifra enviada e aberta.' + (saved ? '' : ' (Não deu para guardar no navegador; ela some ao recarregar a página.)'), true);
  plWant = null;
  if (aItems.length) aRender();
  if (plTracks?.length) { for (const t of plTracks) t.sheet = !!findSheet(t.name, plArtists(t)); if (plView === 'tracks') plRender(); }
  plSkipFind = file.name;
  openPdf(file);
};
/* procura na árvore o PDF da música: o nome do arquivo precisa ter todas as palavras do título; o artista desempata */
function findSheet(title, artist) { return findSheetIn(treeItems, title, artist) || bestMatch(title + (artist ? ' - ' + artist : ''), treeItems, it => it.path.split('/').pop())?.x || null; }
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
function plSay(msg, ok) { for (const id of ['plState', 'aState']) { $(id).textContent = msg; $(id).classList.toggle('ok', !!ok); } }
function plStop() { if (plCur) { plCur = null; plLastUri = null; plCtrls(); plSay('Playlist encerrada. Escolha outra para voltar a abrir as cifras sozinho.'); } }
function plTrack(s, t) {
  if (typeof s.shuffle === 'boolean' && s.shuffle !== plShuffle) { plShuffle = s.shuffle; plCtrls(); }
  if (!plCur || !t?.uri || t.uri === plLastUri) return;
  if (s.context?.uri && s.context.uri !== plCur.uri) return;
  plLastUri = t.uri;
  if (plView === 'tracks' && !$('plList').hidden) plRender();
  const artists = (t.artists || []).map(a => a.name).join(' ');
  if (!treeItems.length) { plSay('Tocando “' + t.name + '”. Abra a sua pasta de cifras (botão Abrir PDF ou pasta) para as cifras abrirem sozinhas.'); plNeed(t); return; }
  const it = findSheet(t.name, artists);
  if (!it) { plSay('“' + t.name + '” não tem cifra na sua pasta.'); plNeed(t); return; }
  plSay('“' + t.name + '”: cifra aberta (' + it.path.split('/').pop().replace(/\.pdf$/i, '') + ').', true);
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
      `<li><button data-pl="${i}"${plCur?.uri === p.uri ? ' class="on"' : ''}><img alt="" src="${esc(p.images?.at(-1)?.url || p.images?.[0]?.url || '')}"><span>${esc(p.name)}<em>${plTotal(p) !== '' ? plTotal(p) + ' músicas' : ''}${p.owner?.display_name ? ' · ' + esc(p.owner.display_name) : ''}</em></span></button></li>`).join('')
      : '<li><small>Você ainda não tem playlists na sua conta.</small></li>';
    return;
  }
  $('plName').textContent = plOpen?.name || '';
  if (plTracks === null) { L.innerHTML = '<li><small>Carregando as músicas…</small></li>'; return; }
  if (!plTracks.length) { L.innerHTML = '<li><small>Não foi possível ler as músicas desta playlist, mas ela continua tocando e as cifras abrem sozinhas.</small></li>'; return; }
  L.innerHTML = plTracks.map((t, i) =>
    `<li><button data-tr="${i}"${t.uri === plLastUri ? ' class="on"' : ''}><img alt="" src="${esc(t.album?.images?.at(-1)?.url || '')}"><span>${esc(t.name)}<em>${esc(plArtists(t))} · ${t.sheet ? '<b class="yes">tem cifra</b>' : 'sem cifra'}</em></span></button></li>`).join('');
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
  } catch (err) { plSay('Não foi possível tocar: ' + err.message); return false; }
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
  const name = tidyName(file.name.replace(/\.pdf$/i, '')).replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (/\p{L}{3}/u.test(name) && !GENERIC.test(name)) {
    const [title, artist = ''] = name.split(/\s+[-–|]\s+/).map(clean).filter(Boolean);
    if (title) return { title, artist };
  }
  try { const [title = '', artist = ''] = (await pdfLines()).map(clean); return { title, artist }; }
  catch { return { title: clean(name), artist: '' }; }
}
async function runAuto(g) {
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  $('searchInput').value = q;
  $('results').innerHTML = '<li><small>Buscando “' + esc(q) + '” no Spotify…</small></li>';
  try {
    let items = g.artist ? await searchTracks(`track:${g.title} artist:${g.artist}`) : [];
    /* nomes "Artista - Música" (ordem trocada): tenta ao contrário antes da busca livre */
    if (!items.length && g.artist) items = await searchTracks(`track:${g.artist} artist:${g.title}`);
    if (!items.length) items = await searchTracks(q);
    render(items);
    if (items[0]) playUri(items[0].uri, true);
  } catch (err) { $('results').innerHTML = `<li><small>${esc(err.message)}</small></li>`; }
}
let lastGuess = { title: '', artist: '' };
async function autoFind(file) {
  const g = await guess(file);
  lastGuess = g;
  if (!g.title) return;
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  /* a música é procurada na aba que está aberta: no YouTube, mesmo com o Spotify Premium conectado */
  if (curTab === 'yt') ytAuto(g);
  else if (store.get('ce_tok')) {
    tab('prem');
    if (deviceId) runAuto(g); else { pendingAuto = g; $('searchInput').value = q; }
  } else if (store.get('ce_premium') === 'nao' || curTab === 'file' && store.get('ce_premium') !== 'sim') {
    /* sem Spotify Premium: a música vem do YouTube */
    tab('yt'); ytAuto(g);
  } else {
    $('eTitle').textContent = q;
    $('eArtist').innerHTML = 'A busca automática usa o modo Spotify Premium. Aqui, <a style="color:var(--acc)" href="https://open.spotify.com/search/' + encodeURIComponent(q) + '">procure no Spotify</a> e cole o link acima.';
  }
}
$('results').onclick = e => { const b = e.target.closest('button[data-uri]'); if (b) playUri(b.dataset.uri); };

/* ---------- Arquivo de áudio (modo 3) ---------- */
const au = $('audio');
au.preservesPitch = true; au.webkitPreservesPitch = true;
let fUrl = null, fMeta = { title: '', artist: '' };
function loadAudio(file, quiet) {
  if (!file) return;
  setTimeout(() => analyzeTempo(file, fUrl), 300);
  if (fUrl) URL.revokeObjectURL(fUrl);
  fUrl = URL.createObjectURL(file);
  au.src = fUrl;
  au.defaultPlaybackRate = au.playbackRate = rate();
  const n = file.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();
  const [title = '', artist = ''] = n.split(/\s+[-–|]\s+/).map(clean);
  fMeta = { title, artist };
  $('fTitle').textContent = n;
  $('fInfo').textContent = quiet ? 'Encontrado na pasta da cifra. Toque aqui para treinar com velocidade ajustável.' : 'Pronto. Ajuste a velocidade em “Treino”, logo abaixo.';
  if (!quiet) tab('file');
  rateUi();
}
/* BPM do arquivo de áudio: envelope de ataques + autocorrelação (primeiros 2 minutos) */
let audioTempo = null;
async function analyzeTempo(file, url) {
  try {
    const buf = await file.arrayBuffer();
    const ctx = new OfflineAudioContext(1, 2, 22050);
    const ab = await ctx.decodeAudioData(buf);
    if (url !== fUrl) return;
    const sr = ab.sampleRate, n = Math.min(ab.length, sr * 120), ch = ab.numberOfChannels;
    const hop = Math.round(sr / 100), win = hop * 2, F = Math.floor((n - win) / hop);
    if (F < 1000) return;
    const x = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ch; }
    /* energia por quadro (10 ms), em 2 faixas: graves (batida) e o resto (ataques) */
    const eL = new Float32Array(F), eH = new Float32Array(F);
    let lp = 0; const a = Math.exp(-2 * Math.PI * 200 / sr);
    const low = new Float32Array(n); for (let i = 0; i < n; i++) { lp = a * lp + (1 - a) * x[i]; low[i] = lp; }
    for (let f = 0; f < F; f++) { let sl = 0, sh = 0; for (let i = f * hop, e = i + win; i < e; i++) { sl += low[i] * low[i]; const h = x[i] - low[i]; sh += h * h; } eL[f] = Math.log(1e-6 + sl); eH[f] = Math.log(1e-6 + sh); }
    const on = new Float32Array(F);
    for (let f = 1; f < F; f++) on[f] = Math.max(0, eL[f] - eL[f - 1]) + Math.max(0, eH[f] - eH[f - 1]);
    let m = 0; for (let f = 0; f < F; f++) m += on[f]; m /= F;
    for (let f = 0; f < F; f++) on[f] = Math.max(0, on[f] - m);
    /* início da música: primeiro quadro com som de verdade */
    const tot = new Float32Array(F); let mx = -1e9; for (let f = 0; f < F; f++) { tot[f] = Math.max(eL[f], eH[f]); if (tot[f] > mx) mx = tot[f]; }
    let t0f = 0; while (t0f < F && tot[t0f] < mx - 6) t0f++;
    let bestL = 0, bestV = -1;
    const acf = l => { let s = 0; for (let f = 0; f + l < F; f++) s += on[f] * on[f + l]; return s / (F - l); };
    const lo = Math.floor(6000 / 220), hi = Math.ceil(6000 / 50);
    const A = []; for (let l = lo; l <= hi; l++) A[l] = acf(l);
    for (let l = lo + 1; l < hi; l++) {
      const bpm = 6000 / l, w = Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2);
      const v = (A[l] + 0.5 * (A[2 * l] || 0) + 0.25 * (A[Math.round(l / 2)] || 0)) * w;
      if (v > bestV && A[l] >= A[l - 1] && A[l] >= A[l + 1]) { bestV = v; bestL = l; }
    }
    if (!bestL) return;
    /* refina com interpolação parabólica */
    const y0 = A[bestL - 1], y1 = A[bestL], y2 = A[bestL + 1], dl = (y0 - y2) / (2 * (y0 - 2 * y1 + y2) || 1);
    const bpm = Math.round(6000 / (bestL + (Math.abs(dl) < 1 ? dl : 0)) * 10) / 10;
    audioTempo = { url, bpm, t0: t0f * 10 };
    if (S) { S.ver++; tempoUi(); infoUi(); }
  } catch {}
}
/* BPM pela base pública do Deezer (para o Spotify, que não deixa analisar o áudio) */
const netTempo = new Map(), netAsk = new Set();
const metaKey = () => { const m = cur().meta?.() || {}; return norm((m.title || '') + ' ' + (m.artist || '')); };
function jsonp(url, ms = 8000) {
  return new Promise((ok, no) => {
    const cb = '__dz' + Math.random().toString(36).slice(2), s = document.createElement('script');
    const end = () => { delete window[cb]; s.remove(); clearTimeout(t); };
    const t = setTimeout(() => { end(); no(new Error('tempo esgotado')); }, ms);
    window[cb] = j => { end(); ok(j); };
    s.onerror = () => { end(); no(new Error('sem acesso')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb;
    document.head.append(s);
  });
}
async function netTempoCheck() {
  if (!S || curTab === 'file' || !isScore()) return;
  const m = cur().meta?.() || {}, key = metaKey();
  if (!m.title || netAsk.has(key)) return;
  netAsk.add(key);
  try {
    const q = m.artist ? `artist:"${m.artist}" track:"${m.title}"` : m.title;
    const r = await jsonp('https://api.deezer.com/search?q=' + encodeURIComponent(q) + '&limit=5');
    for (const it of (r?.data || []).slice(0, 3)) {
      const tr = await jsonp('https://api.deezer.com/track/' + it.id);
      if (tr?.bpm > 30) { netTempo.set(key, tr.bpm); if (S) { S.ver++; tempoUi(); } return; }
    }
  } catch {}
}
setInterval(netTempoCheck, 3000);
$('fPick').onclick = () => $('fInput').click();
$('fInput').onchange = e => { const fs = [...e.target.files].filter(isAudio); e.target.value = ''; if (fs.length > 1) aSetList(fs, 'Músicas escolhidas'); else loadAudio(fs[0]); };
$('fDirPick').onclick = () => $('fDir').click();
$('fDir').onchange = e => { const fs = [...e.target.files].filter(isAudio); const root = (e.target.files[0]?.webkitRelativePath || '').split('/')[0]; e.target.value = ''; if (fs.length) aSetList(fs, root || 'Suas músicas'); else { $('aBox').hidden = false; $('aList').innerHTML = '<li><small>Nenhum áudio nessa pasta (MP3, M4A, WAV, OGG, FLAC).</small></li>'; } };
/* ---------- Pasta de músicas (modo Áudio): lista tipo playlist, com cifra ↔ música nos dois sentidos ---------- */
let aItems = [], aCur = -1;
const aMeta = f => { const n = f.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/^\s*\d{1,3}\s*[-–.)]?\s+/, '').trim(); const [title = n, artist = ''] = n.split(/\s+[-–|]\s+/).map(x => x.trim()); return { title, artist, n }; };
function aSetList(files, name) {
  aItems = files.sort((x, y) => byName(x.webkitRelativePath || x.name, y.webkitRelativePath || y.name)).map(file => ({ file, ...aMeta(file) }));
  aCur = -1; $('aName').textContent = name; $('aBox').hidden = false; tab('file'); aRender();
}
function aRender() {
  const rep = segCounts(aItems.map(x => x.file.name));
  for (const it of aItems) { it.sh = treeItems.length ? bestMatch(it.file.name, treeItems, t => t.path.split('/').pop(), rep)?.x || null : null; it.sheet = !!it.sh; }
  const n = aItems.filter(x => x.sheet).length;
  $('aCount').textContent = aItems.length + ' música' + (aItems.length > 1 ? 's' : '') + (treeItems.length ? ' · ' + n + ' com cifra' : '');
  $('aList').innerHTML = aItems.map((it, i) => `<li><button data-a="${i}"${i === aCur ? ' class="on"' : ''}><i>${i + 1}</i><span>${esc(it.title)}<em>${it.artist ? esc(it.artist) + ' · ' : ''}${!treeItems.length ? 'abra a pasta de cifras' : it.sheet ? '<b class="yes">tem cifra</b>' : 'sem cifra'}</em></span></button></li>`).join('');
  $('aList').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
/* o áudio da lista que combina com a cifra aberta (título da música no nome do PDF) */
function audioForSheet(pdfName) {
  if (!aItems.length) return null;
  return bestMatch(pdfName, aItems, x => x.file.name, segCounts(treeItems.map(t => t.path.split('/').pop())))?.x || null;
}
/* toca a música da lista; com withSheet, abre a cifra dela (ou o convite para enviar) */
function aPlay(it, withSheet = true) {
  const i = aItems.indexOf(it); if (i < 0) return;
  aCur = i; loadAudio(it.file, true); $('fInfo').textContent = 'Da sua lista de músicas' + (it.artist ? ' · ' + it.artist : '') + '.'; if (withSheet) tab('file'); aRender();
  if (withSheet) {
    au.play().catch(() => {});
    const sh = treeItems.length && (bestMatch(it.file.name, treeItems, t => t.path.split('/').pop(), segCounts(aItems.map(x => x.file.name)))?.x || null);
    if (sh) {
      plSay('“' + it.title + '”: cifra aberta.', true);
      if (sh.path !== curPath) { curPath = sh.path; renderTree(); plSkipFind = sh.file.name; if (sh.drive && !(sh.file instanceof Blob)) driveOpen(sh); else openPdf(sh.file); }
    } else { plSay('“' + it.title + '” não tem cifra na sua pasta.'); plNeed({ name: it.title, artists: it.artist ? [{ name: it.artist }] : [], uri: 'file:' + it.n }); }
  }
}
$('aList').onclick = e => { const b = e.target.closest('button[data-a]'); if (b) aPlay(aItems[+b.dataset.a]); };
au.addEventListener('ended', () => { if (aCur >= 0 && aCur + 1 < aItems.length && !lpOn) aPlay(aItems[aCur + 1]); });

/* ---------- Modo YouTube (IFrame Player API): música inteira sem Spotify Premium ----------
   A busca usa a YouTube Data API (chave de API; 100 buscas por dia por projeto), por isso cada busca fica guardada no navegador.
   Sem chave, cole o link do vídeo ou abra a busca do YouTube. O vídeo fica sempre à vista (regra do YouTube). */
const APP_YT_KEY = 'AIzaSyDKuiZjFDEKGnToHFa2Wo4a_b9ySXvu17Q';
const ytKey = () => store.get('ce_ytkey') || APP_YT_KEY;
let yP = null, yReady = false, yApiP = null, yPending = null, yPlaying = false, yState = -1, yLastT = -1, yAt = 0;
let yMeta = { title: '', artist: '' }, yId = '', yWantSheet = false, yAuto = null;
let yVol = +(store.get('ce_yvol') ?? 100), yMuted = store.get('ce_ymute') === '1', yVolPrev = yVol || 100;
if (!Number.isFinite(yVol)) yVol = 100;
$('yPlay').innerHTML = PLAY;
const yRate = () => yP?.getPlaybackRate?.() || 1;
/* Anúncios: durante o anúncio o player diz "tocando" e getCurrentTime/getDuration passam a ser os do ANÚNCIO.
   A duração da música vem da Data API (videos.list) ou do vídeo carregado parado (cue não toca anúncio);
   se a duração informada não bate com a da música (ou o vídeo é outro), é anúncio: a cifra fica parada onde estava. */
let yMoved = false, yContentDur = 0, yHold = 0, yInAd = false, yAdInfo = '';
const yRawDur = () => yReady && yP.getDuration ? (yP.getDuration() || 0) * 1000 : 0;
function yAdNow() {
  if (!yReady || !yId) return false;
  const vd = yP.getVideoData?.();
  if (vd?.video_id && vd.video_id !== yId) return true;
  const d = yRawDur();
  return !!(yContentDur && d && Math.abs(d - yContentDur) > 2500);
}
function yAdUi(ad) {
  if (ad === yInAd) return;
  yInAd = ad;
  if (ad) { yAdInfo = $('yInfo').textContent; $('yInfo').textContent = 'Anúncio do YouTube: a cifra espera a música começar.'; }
  else if ($('yInfo').textContent.startsWith('Anúncio do YouTube')) $('yInfo').textContent = yAdInfo;
}
function yPosNow() {
  if (!yReady || !yP.getCurrentTime) return 0;
  if (yAdNow()) { yAdUi(true); yMoved = false; yLastT = -1; return yHold; }
  yAdUi(false);
  if (!yContentDur && yState !== 1 && yState !== 3) yContentDur = yRawDur();
  const t = (yP.getCurrentTime() || 0) * 1000;
  if (t !== yLastT) { if (yLastT >= 0) yMoved = true; yLastT = t; yAt = now(); }
  return yHold = yRolling() ? Math.min(yDurNow() || Infinity, t + (now() - yAt) * yRate()) : t;
}
/* carregando ou travado: o tempo do vídeo não anda. A cifra só rola quando o tempo da música avança de verdade. */
const yRolling = () => yPlaying && yMoved && !yInAd && now() - yAt < 700;
const yPlayingNow = () => { yPosNow(); return yRolling(); };
const yDurNow = () => yContentDur || yRawDur();
/* duração real da música pela Data API (1 unidade de cota, não gasta as 100 buscas do dia) */
async function ytDurs(ids) {
  if (!ytKey() || !ids.length) return {};
  try {
    const r = await fetch('https://www.googleapis.com/youtube/v3/videos?' + new URLSearchParams({ part: 'contentDetails', id: ids.join(','), key: ytKey() }));
    const j = await r.json();
    return Object.fromEntries((j.items || []).map(i => [i.id, isoMs(i.contentDetails?.duration)]));
  } catch { return {}; }
}
function yVolUi() {
  const v = yMuted ? 0 : yVol;
  $('yVol').value = v; $('yVolOut').textContent = v + '%';
  $('yMute').innerHTML = v ? VOL_ON : VOL_OFF;
  $('yMute').setAttribute('aria-label', v ? 'Tirar o som' : 'Ligar o som'); $('yMute').title = $('yMute').getAttribute('aria-label');
}
function yVolSet(v, muted) {
  yVol = Math.round(Math.max(0, Math.min(100, v))); yMuted = !!muted;
  if (yVol) yVolPrev = yVol;
  store.set('ce_yvol', String(yVol)); store.set('ce_ymute', yMuted ? '1' : '0');
  yVolUi();
  if (yReady) { yP.setVolume(yVol); yMuted ? yP.mute() : yP.unMute(); }
}
$('yVol').oninput = () => yVolSet(+$('yVol').value, false);
$('yMute').onclick = () => { if (yMuted || !yVol) yVolSet(yVol || yVolPrev || 100, false); else yVolSet(yVol, true); };
yVolUi();
function yUi() {
  const pos = yPosNow(), d = yDurNow();
  $('yPlay').innerHTML = yPlaying ? PAUSE : PLAY; $('yPlay').setAttribute('aria-label', yPlaying ? 'Pausar' : 'Tocar');
  $('yCur').textContent = fmt(pos); $('yDur').textContent = fmt(d);
  $('yFill').style.width = d ? Math.min(100, pos / d * 100) + '%' : '0';
}
setInterval(() => { if (curTab === 'yt' && yReady) yUi(); }, 250);
function ytApi() {
  return yApiP ||= new Promise((ok, no) => {
    if (window.YT?.Player) return ok(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); ok(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { yApiP = null; no(new Error('não foi possível carregar o player do YouTube')); };
    document.body.append(s);
  });
}
async function ytEnsure() {
  if (yP) return;
  try { await ytApi(); } catch (err) { $('yInfo').textContent = 'Erro: ' + err.message + '. Verifique a internet.'; return; }
  if (yP) return;
  yP = new YT.Player('yt', {
    width: '100%', height: '100%',
    playerVars: { playsinline: 1, rel: 0, origin: location.origin },
    events: {
      onReady: () => {
        yReady = true; yVolSet(yVol, yMuted);
        if (!yPending) { try { const l = JSON.parse(store.get('ce_ytlast') || 'null'); if (l?.id) yPending = { ...l, quiet: true }; } catch {} }
        if (yPending) { const p = yPending; yPending = null; ytLoad(p); }
      },
      onStateChange: e => {
        yState = e.data; yPlaying = e.data === 1 || e.data === 3;
        yLastT = -1; yMoved = false;
        if (e.data === 1) { yAuto = null; if (yP.getPlaybackRate() !== rate()) yP.setPlaybackRate(rate()); }
        if ((e.data === 1 || e.data === 5) && yWantSheet) {
          const d = yP.getVideoData?.() || {};
          if (d.title) { yWantSheet = false; const m = ytParse(d.title, d.author); yMeta = m; ytSheet(m, d.title); }
        }
        if (e.data === 1 || e.data === 5) { const d = yP.getVideoData?.() || {}; if (d.title && !yMeta.title) yMeta = ytParse(d.title, d.author); if (d.title) $('yTitle').textContent = d.title; }
        rateUi(); yUi();
      },
      onPlaybackRateChange: () => rateUi(),
      onAutoplayBlocked: () => { $('yInfo').textContent = 'O navegador não deixou tocar sozinho. Toque no play do vídeo.'; },
      onError: e => {
        /* 101/150: o dono do vídeo não deixa tocar fora do YouTube; 100: vídeo removido. Na busca automática, tenta o próximo. */
        if (yAuto && yAuto.i + 1 < yAuto.list.length) { yAuto.i++; ytLoad({ ...yAuto.list[yAuto.i], auto: true }); return; }
        $('yInfo').textContent = e.data === 101 || e.data === 150 ? 'Esse vídeo não deixa tocar fora do YouTube. Escolha outro da lista ou busque de novo.'
          : e.data === 100 ? 'Vídeo não encontrado (removido ou privado).' : 'O YouTube não conseguiu tocar esse vídeo (erro ' + e.data + ').';
      }
    }
  });
}
/* carrega um vídeo parado (como o Spotify Premium faz ao abrir a cifra); o play é seu */
function ytLoad(v) {
  yId = v.id; yContentDur = v.dur || 0; yHold = 0; yInAd = false;
  if (!v.dur) ytDurs([v.id]).then(m => { if (yId === v.id && m[v.id]) yContentDur = m[v.id]; });
  if (v.meta) yMeta = v.meta; else if (v.title) yMeta = ytParse(v.title, v.ch);
  else yMeta = { title: '', artist: '' };
  $('yTitle').textContent = v.title || 'Vídeo do YouTube';
  if (!v.quiet && !v.auto) $('yInfo').textContent = 'Pronto. Dê play aqui ou no vídeo.';
  store.set('ce_ytlast', JSON.stringify({ id: v.id, title: v.title || '', ch: v.ch || '', meta: v.meta || null }));
  $('ytResults').querySelectorAll('button[data-y]').forEach(b => b.classList.toggle('on', b.dataset.y === v.id));
  if (!yReady) { yPending = v; ytEnsure(); return; }
  $('ytBox').hidden = false;
  yLastT = -1; yMoved = false;
  yP.cueVideoById(v.id);
}
function ytRender(list) {
  yList = list;
  $('ytResults').innerHTML = list.length ? list.map(v =>
    `<li><button data-y="${esc(v.id)}"${v.id === yId ? ' class="on"' : ''}><img alt="" src="${esc(v.thumb || '')}"><span>${esc(v.title)}<em>${esc(v.ch || '')}${v.dur ? ' · ' + fmt(v.dur) : ''}</em></span></button></li>`
  ).join('') : '<li><small>Nada encontrado. Ajuste o texto da busca acima.</small></li>';
}
let yList = [];
const ytEsc = s => { const d = document.createElement('textarea'); d.innerHTML = s; return d.value; };
async function ytSearch(q) {
  const ck = 'ce_ytq:' + norm(q);
  try { const c = JSON.parse(store.get(ck) || 'null'); if (c?.length) return c; } catch {}
  const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: '6', q, key: ytKey() }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const why = j.error?.errors?.[0]?.reason || '';
    throw new Error(/quota/i.test(why) ? 'o limite de buscas do dia acabou (volta amanhã). Cole o link do vídeo acima' : /keyInvalid|badRequest/i.test(why) || r.status === 400 ? 'a chave de API do YouTube não foi aceita' : r.status === 403 ? 'a chave de API do YouTube não permite este site' : 'erro ' + r.status);
  }
  const list = (j.items || []).filter(i => i.id?.videoId).map(i => ({ id: i.id.videoId, title: ytEsc(i.snippet.title), ch: ytEsc(i.snippet.channelTitle), thumb: i.snippet.thumbnails?.default?.url || '' }));
  const durs = await ytDurs(list.map(v => v.id));
  for (const v of list) if (durs[v.id]) v.dur = durs[v.id];
  if (list.length) store.set(ck, JSON.stringify(list));
  return list;
}
const ytSearchLink = q => '<a style="color:var(--acc)" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '">procure no YouTube</a>';
function ytKeyUi() {
  /* com a chave do app já no código, o painel da chave não aparece */
  $('ytKeyBox').hidden = !!APP_YT_KEY;
  $('ytKeyState').textContent = ytKey() ? (store.get('ce_ytkey') ? 'Usando a sua chave de API.' : 'Busca automática ligada.') + ' A música da cifra é procurada sozinha.'
    : 'Sem chave de API, a música não é procurada sozinha: cole o link do vídeo acima. Com uma chave (grátis, 100 buscas por dia), a cifra encontra a música.';
  $('ytKeyInput').value = store.get('ce_ytkey') || '';
}
$('ytKeyForm').onsubmit = e => { e.preventDefault(); store.set('ce_ytkey', $('ytKeyInput').value.trim() || null); ytKeyUi(); };
ytKeyUi();
/* busca automática ao abrir a cifra (sem Spotify Premium) */
async function ytAuto(g) {
  const q = [g.title, g.artist].filter(Boolean).join(' ');
  $('ytInput').value = q;
  ytEnsure();
  if (!ytKey()) { $('yInfo').innerHTML = 'Para ouvir “' + esc(q) + '”, ' + ytSearchLink(q) + ', copie o link do vídeo e cole acima.'; return; }
  $('yInfo').textContent = 'Buscando “' + q + '” no YouTube…';
  try {
    const list = await ytSearch(q);
    ytRender(list);
    if (!list.length) { $('yInfo').textContent = 'Nada encontrado para “' + q + '”. Ajuste a busca acima.'; return; }
    yAuto = { list, i: 0 };
    yWantSheet = false;
    ytLoad({ ...list[0], meta: { title: g.title, artist: g.artist }, auto: true });
    $('yInfo').textContent = 'Encontrado. Dê play: a cifra acompanha. Não é a gravação certa? Escolha outra abaixo.';
  } catch (err) { $('yInfo').innerHTML = 'Busca no YouTube: ' + esc(err.message) + '. Ou ' + ytSearchLink(q) + ' e cole o link acima.'; }
}
/* tocou um vídeo escolhido por você: abre a cifra dele, se estiver na sua pasta */
function ytSheet(m, raw) {
  if (!treeItems.length) return;
  const it = findSheetIn(treeItems, m.title, m.artist) || findSheetIn(treeItems, m.artist, m.title) || findSheet(m.title, m.artist);
  if (!it) { $('yInfo').textContent = '“' + (m.title || raw) + '” não tem cifra na sua pasta.'; return; }
  $('yInfo').textContent = 'Cifra aberta: ' + it.path.split('/').pop().replace(/\.pdf$/i, '') + '.';
  if (it.path === curPath) return;
  curPath = it.path; renderTree();
  plSkipFind = it.file.name;
  if (it.drive && !(it.file instanceof Blob)) driveOpen(it); else openPdf(it.file);
}
$('ytForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('ytInput').value.trim();
  if (!q) return;
  const id = ytIdOf(q);
  if (id) { yAuto = null; yWantSheet = true; ytLoad({ id }); return; }
  if (!ytKey()) { $('yInfo').innerHTML = 'Para buscar aqui, coloque uma chave de API em “Busca automática pela cifra” (abaixo). Ou ' + ytSearchLink(q) + ' e cole o link acima.'; return; }
  $('ytResults').innerHTML = '<li><small>Buscando…</small></li>';
  try { ytRender(await ytSearch(q)); }
  catch (err) { $('ytResults').innerHTML = `<li><small>${esc(err.message)}</small></li>`; }
};
$('ytResults').onclick = e => {
  const b = e.target.closest('button[data-y]'); if (!b) return;
  const v = yList.find(x => x.id === b.dataset.y); if (!v) return;
  yAuto = null;
  ytLoad(v);
  const m = ytParse(v.title, v.ch); yMeta = m; yWantSheet = false; ytSheet(m, v.title);
};
const yToggle = () => { if (!yReady || !yId) { flash('Escolha um vídeo do YouTube primeiro.'); return; } yPlaying ? yP.pauseVideo() : yP.playVideo(); };
const ySeek = ms => { if (!yReady || !yId) return; yLastT = -1; yMoved = false; yP.seekTo(Math.max(0, ms) / 1000, true); };
$('yPlay').onclick = yToggle;
$('yBack').onclick = () => ySeek(yPosNow() - 10000);
$('yFwd').onclick = () => ySeek(yPosNow() + 10000);
$('yTrack').onclick = e => { const d = yDurNow(); if (!d) return; const r = e.currentTarget.getBoundingClientRect(); ySeek((e.clientX - r.left) / r.width * d); };

/* ---------- Fonte de música ativa (as três abas falam a mesma língua) ---------- */
const now = () => performance.now();
const SRC = {
  link: { pos: () => !eCtl ? 0 : ePaused ? ePos : Math.min(eDur || Infinity, ePos + now() - eAt), dur: () => eDur, playing: () => !!eCtl && !ePaused, seek: ms => eCtl?.seek(Math.max(0, ms) / 1000), meta: () => eMeta },
  yt: { pos: yPosNow, dur: yDurNow, playing: yPlayingNow, seek: ySeek, meta: () => yMeta },
  prem: { pos: () => pPlaying ? Math.min(pDur, pPos + now() - pAt) : pPos, dur: () => pDur, playing: () => pPlaying, seek: ms => sdk?.seek(Math.max(0, Math.round(ms))), meta: () => pMeta },
  file: { pos: () => au.currentTime * 1000, dur: () => isFinite(au.duration) ? au.duration * 1000 : 0, playing: () => !au.paused && !au.ended, seek: ms => { au.currentTime = Math.max(0, ms) / 1000; }, meta: () => fMeta }
};
const cur = () => SRC[curTab];

/* ---------- Velocidade ---------- */
const rate = () => +$('rate').value / 100;
$('rate').value = Math.round((+store.get('ce_rate') || 1) * 100);
function rateUi() {
  const file = curTab === 'file';
  if (curTab === 'yt') {
    const got = Math.round(yRate() * 100), want = +$('rate').value;
    $('rate').disabled = false;
    $('rateOut').textContent = (yReady && yId ? got : want) + '%';
    $('rateNote').textContent = yReady && yId && yPlaying && got !== want
      ? `Este vídeo só aceita algumas velocidades: tocando a ${got}%. Para qualquer velocidade, use a aba “Áudio (MP3)”.`
      : 'Mais devagar ou mais rápido, sem mudar o tom. A rolagem da cifra acompanha.';
    return;
  }
  $('rate').disabled = !file;
  $('rateOut').textContent = file ? $('rate').value + '%' : '100%';
  $('rateNote').textContent = file
    ? (au.src ? 'Mais devagar ou mais rápido, sem mudar o tom. A rolagem da cifra acompanha.' : 'Escolha um arquivo de áudio acima para usar a velocidade.')
    : 'O Spotify não permite mudar a velocidade da música. Para treinar mais devagar, use a aba “Áudio (MP3)” com o arquivo da música' + (au.src ? ' (já tem um carregado para esta cifra).' : '.');
}
$('rate').oninput = () => {
  au.defaultPlaybackRate = au.playbackRate = rate();
  if (yReady && yId) yP.setPlaybackRate(rate());
  store.set('ce_rate', String(rate()));
  rateUi();
};

/* ---------- Loop A-B ---------- */
let lpA = null, lpB = null, lpOn = false, lpGuard = 0;
function lpUi() {
  $('lpAt').textContent = lpA == null ? '—' : fmt(lpA);
  $('lpBt').textContent = lpB == null ? '—' : fmt(lpB);
  const ok = lpA != null && lpB != null && lpB > lpA;
  if (!ok) lpOn = false;
  $('lpOn').disabled = !ok;
  $('lpOn').setAttribute('aria-pressed', lpOn);
  $('lpOn').textContent = lpOn ? 'Repetindo trecho' : 'Repetir trecho';
  $('lpMsg').textContent = lpOn ? `Repetindo de ${fmt(lpA)} a ${fmt(lpB)}. Clique em “Repetindo trecho” para parar.`
    : ok ? 'Trecho marcado. Clique em “Repetir trecho”.'
    : lpA != null ? 'Agora clique em “Fim B” no final da parte difícil.'
    : 'Toque a música, clique em “Início A” no começo da parte difícil e em “Fim B” no final dela.';
}
function loopReset() { lpA = lpB = null; lpOn = false; lpUi(); }
$('lpA').onclick = () => { lpA = cur().pos(); if (lpB != null && lpB <= lpA + 500) lpB = null; lpUi(); };
$('lpB').onclick = () => {
  const p = cur().pos();
  if (lpA == null) lpA = 0;
  if (p > lpA + 500) { lpB = p; lpOn = true; lpGuard = 0; }
  lpUi();
};
$('lpOn').onclick = () => {
  lpOn = !lpOn; lpUi();
  if (lpOn) { const s = cur(), p = s.pos(); if (p < lpA - 300 || p >= lpB) { lpGuard = now() + 800; s.seek(lpA); } }
};
$('lpClr').onclick = loopReset;
document.querySelector('.study').addEventListener('click', e => {
  const b = e.target.closest('.nud'); if (!b) return;
  const d = +b.dataset.d, dur = cur().dur() || Infinity;
  if (b.dataset.n === 'A' && lpA != null) lpA = Math.max(0, Math.min(lpA + d, (lpB ?? dur) - 500));
  if (b.dataset.n === 'B' && lpB != null) lpB = Math.min(dur, Math.max(lpB + d, (lpA ?? 0) + 500));
  lpUi();
});
setInterval(() => {
  if (!lpOn) return;
  const s = cur();
  if (!s.playing() || now() < lpGuard) return;
  if (s.pos() >= lpB) { lpGuard = now() + 800; s.seek(lpA); }
}, 50);
lpUi();

/* ---------- Visualizador da cifra ---------- */
/* zoom: 'width' (ajustar à largura), 'page' (página inteira) ou um número = % do tamanho real */
let zoomMode = store.get('ce_zoom2') || 'width', rot = 0, scrollOn = store.get('ce_scroll') !== '0', marking = false;
if (zoomMode !== 'width' && zoomMode !== 'page') zoomMode = Math.max(25, Math.min(400, +zoomMode || 100));
const PT = 96 / 72, STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400];
async function showDoc(doc, name, tok) {
  const v = $('view');
  v.innerHTML = '';
  const el = document.createElement('div'); el.className = 'sheet'; el.tabIndex = 0;
  el.setAttribute('aria-label', 'Cifra: ' + name);
  const box = document.createElement('div'); box.className = 'pages';
  const cursor = document.createElement('div'); cursor.className = 'cursor'; cursor.hidden = true;
  const mbox = document.createElement('div'); mbox.className = 'mbox'; mbox.hidden = true;
  const mbar = document.createElement('i'); mbox.append(mbar);
  box.append(cursor, mbox); el.append(box); v.append(el);
  closePop(); editing = false; $('roteiro').setAttribute('aria-pressed', false);
  rot = 0;
  S = { doc, name, tok, el, box, cursor, mbox, mbar, pages: [], rows: [], items: [], lyric: [], marks: loadMarks(name), edits: loadEdits(name), lyr: null, lyrKey: '', lyrState: '', rendering: 0, ver: 0, scoreVer: -1, score: null, bpm: +store.get('ce_bpm:' + name) || 0, ledits: (() => { try { return JSON.parse(store.get('ce_lscore:' + name) || '{}'); } catch { return {}; } })(), lineVer: -1, line: null, sig: store.get('ce_sig:' + name) || '' };
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    if (S.tok !== tok) return;
    const vp = page.getViewport({ scale: 1 });
    const pe = document.createElement('div'); pe.className = 'pg';
    box.insertBefore(pe, cursor);
    S.pages.push({ page, el: pe, w: vp.width, h: vp.height, staves: null });
  }
  $('pdfbar').hidden = false; $('toggles').hidden = false; $('status').hidden = false;
  $('pdfTitle').textContent = name.replace(/\.pdf$/i, '');
  $('pgN').textContent = S.pages.length;
  $('pgIn').value = 1;
  el.scrollTop = 0; infoMsgUntil = 0; follow = 0; lastPos = 0;
  bindSheet(el);
  el.addEventListener('scroll', pageUi, { passive: true });
  setMarking(false);
  drawMarks();
  readRows(tok);
  thumbsBuild();
  await renderPages();
}

function scaleNow() {
  const r = rot % 180 !== 0, mw = Math.max(...S.pages.map(p => r ? p.h : p.w)), mh = Math.max(...S.pages.map(p => r ? p.w : p.h));
  const fitW = (S.el.clientWidth - 24) / mw;
  if (zoomMode === 'width') return fitW;
  if (zoomMode === 'page') return Math.min(fitW, (S.el.clientHeight - 24) / mh);
  return zoomMode / 100 * PT;
}
function sizePages() {
  const s = scaleNow();
  for (const p of S.pages) {
    const w = rot % 180 ? p.h : p.w, h = rot % 180 ? p.w : p.h;
    p.el.style.width = Math.round(w * s) + 'px';
    p.el.style.aspectRatio = w + ' / ' + h;
  }
  if (document.activeElement !== $('zoomPct')) $('zoomPct').value = Math.round(s / PT * 100) + '%';
  $('fitBtn').setAttribute('aria-label', zoomMode === 'page' ? 'Ajustar à largura' : 'Ajustar à página');
  $('fitBtn').title = $('fitBtn').getAttribute('aria-label');
  return s;
}
async function renderPages() {
  if (!S) return;
  const my = ++S.rendering, s = S, dpr = Math.min(3, devicePixelRatio || 1);
  const sc = sizePages();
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
function pxOf(pf) {
  const n = S.pages.length, i = Math.max(0, Math.min(n - 1, Math.floor(pf))), p = S.pages[i].el;
  return p.offsetTop + Math.max(0, Math.min(1, pf - i)) * p.offsetHeight;
}
function pfAtPx(y) {
  for (let i = 0; i < S.pages.length; i++) { const p = S.pages[i].el; if (y < p.offsetTop + p.offsetHeight + 6) return i + Math.max(0, (y - p.offsetTop) / p.offsetHeight); }
  return S.pages.length;
}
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
  keepPlace(() => { zoomMode = z === 'width' || z === 'page' ? z : Math.max(25, Math.min(400, Math.round(z))); store.set('ce_zoom2', String(zoomMode)); });
}
const pctNow = () => Math.round(scaleNow() / PT * 100);
$('zoomIn').onclick = () => { const c = pctNow(); setZoom(STEPS.find(x => x > c) ?? 400); };
$('zoomOut').onclick = () => { const c = pctNow(); setZoom([...STEPS].reverse().find(x => x < c) ?? 25); };
$('zoomPct').onchange = () => { const v = parseFloat($('zoomPct').value); $('zoomPct').blur(); if (v > 0) setZoom(v); else sizePages(); };
$('zoomPct').onfocus = () => $('zoomPct').select();
$('fitBtn').onclick = () => setZoom(zoomMode === 'page' ? 'width' : 'page');
$('rotBtn').onclick = () => keepPlace(() => { rot = (rot + 270) % 360; });
$('dlBtn').onclick = () => { if (!pdfUrl || !S) return; const a = document.createElement('a'); a.href = pdfUrl; a.download = S.name; document.body.append(a); a.click(); a.remove(); };
$('printBtn').onclick = () => {
  if (!pdfUrl) return;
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
  if (cur().playing()) holdUntil = now() + 4000;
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

/* ---------- OCR (cifras escaneadas, que são só imagem) ---------- */
const OCR_MIN = 120, TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/';
let ocrW = null;
function ocrWorker() {
  if (!ocrW) ocrW = (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = TESS + 'tesseract.min.js';
      s.onload = ok; s.onerror = () => no(new Error('OCR indisponível')); document.head.append(s);
    });
    const w = await Tesseract.createWorker('por', 1, {
      workerPath: TESS + 'worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int'
    });
    await w.setParameters({ preserve_interword_spaces: '1' });
    return w;
  })().catch(e => { ocrW = null; throw e; });
  return ocrW;
}
/* devolve as palavras da página no mesmo formato do texto do PDF ({x, y da base, h, w, s}, em pontos) */
async function ocrPage(page, vp, name, i, n, tok) {
  const key = 'ce_ocr:' + name + ':' + i;
  try { const c = JSON.parse(store.get(key) || 'null'); if (c) return c.map(([x, y, h, w, s]) => ({ x, y, h, w, s })); } catch {}
  try {
    flash('Lendo a cifra escaneada (OCR), página ' + (i + 1) + ' de ' + n + '…');
    const sc = Math.min(3, 2600 / Math.max(vp.width, vp.height)), v2 = page.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = Math.round(v2.width); c.height = Math.round(v2.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: v2 }).promise;
    const w = await ocrWorker();
    if (S?.tok !== tok) return null;
    const { data } = await w.recognize(c);
    /* acorde de uma letra lido em dobro ("Cc", "Gg") */
    const fix = t => t.trim().replace(/^([A-G])([a-g])$/, (m, a, b) => a.toLowerCase() === b ? a : m);
    /* em partitura escaneada o OCR "lê" pautas e notas como letras soltas: fica só o que ele leu com segurança */
    const out = (data.words || []).filter(x => { const t = fix(x.text); return /[\p{L}\p{N}]/u.test(t) && (x.confidence >= 80 || (x.confidence >= 70 && CHORD.test(t))); }).map(x => {
      const b = x.bbox, h = (b.y1 - b.y0) / sc;
      return { x: b.x0 / sc, y: b.y1 / sc, h: Math.max(4, h), w: (b.x1 - b.x0) / sc, s: fix(x.text) };
    });
    store.set(key, JSON.stringify(out.map(o => [Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10, Math.round(o.h * 10) / 10, Math.round(o.w * 10) / 10, o.s])));
    flash(out.length ? 'Cifra escaneada lida por OCR.' : 'Não encontrei texto na imagem da cifra.');
    return out;
  } catch (e) { flash('Não deu para ler a cifra escaneada (OCR).'); return null; }
}

/* linhas de texto do PDF (para casar com a letra) */
const CHORD = /^\(?[A-G][#b♯♭]?(m|M|maj|min|dim|aug|sus|add|°|º|ø|\+|-)?[0-9]*(\([^)]*\))?(M|maj|sus|add)?[0-9]*(\/[A-G][#b♯♭]?)?\)?$/;
async function readRows(tok) {
  const rows = [], items = [];
  for (let i = 0; i < S.pages.length; i++) {
    const p = S.pages[i];
    let tc; try { tc = await p.page.getTextContent(); } catch { continue; }
    if (S.tok !== tok) return;
    const vp = p.page.getViewport({ scale: 1 });
    let items0 = tc.items.filter(it => it.str && it.str.trim()).map(it => {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      const h = Math.hypot(it.transform[2], it.transform[3]) || 10;
      return { x, y, h, w: it.width * vp.scale, s: it.str };
    });
    /* página escaneada (sem texto, ou só um cabeçalho): lê a imagem com OCR */
    if (items0.reduce((n, it) => n + it.s.trim().length, 0) < OCR_MIN) {
      const o = await ocrPage(p.page, vp, S.name, i, S.pages.length, tok);
      if (S.tok !== tok) return;
      /* o texto que o PDF já tem (ex.: o rodapé "CD – … – MÚSICA") vale mais que o OCR da mesma linha */
      if (o) items0 = items0.concat(o.filter(w => !items0.some(it => Math.abs(it.y - w.y) < Math.max(it.h, w.h) * 0.8)));
    }
    items0.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const it of items0) items.push({ pi: i, fx: it.x / vp.width, fy: (it.y - it.h / 2) / vp.height, s: it.s });
    let row = null;
    for (const it of items0) {
      if (!row || Math.abs(it.y - row.y) > Math.max(2, it.h * 0.35)) { row = { y: it.y, h: it.h, parts: [] }; rows.push(row); row.pf = i; row.vh = vp.height; row.vw = vp.width; }
      row.parts.push(it);
    }
  }
  S.rows = rows.map(r => {
    r.parts.sort((a, b) => a.x - b.x);
    let t = '', end = -1e9;
    for (const it of r.parts) { t += (it.x - end > it.h * 0.2 ? ' ' : '') + it.s; end = it.x + it.w; }
    t = t.replace(/\s+/g, ' ').trim();
    return { pf: r.pf + Math.max(0, (r.y - r.h) / r.vh), fx: r.parts[0].x / r.vw, text: t };
  });
  S.items = items;
  S.lyric = S.rows.filter(r => {
    const w = r.text.split(' ').filter(x => !/^[|\-–.:x0-9]+$/i.test(x));
    if (!w.length || !/\p{L}{2}/u.test(r.text)) return false;
    return w.filter(x => CHORD.test(x)).length / w.length < 0.6 && toks(r.text).length > 0;
  });
  S.read = true; S.ver++;
}

/* linhas de pauta e compassos (partituras), lidos da imagem da página */
function findStaves(c) {
  const W = c.width, H = c.height;
  let d; try { d = c.getContext('2d').getImageData(0, 0, W, H).data; } catch { return { W, H, staves: [] }; }
  const dark = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const k = (y * W + x) * 4; return d[k + 3] > 100 && d[k] + d[k + 1] + d[k + 2] < 500; };
  /* traços finos podem sair cinza-claro (antialias): aqui vale um limite mais tolerante */
  const darkL = (x, y) => { const k = (y * W + x) * 4; return d[k + 3] > 60 && d[k] + d[k + 1] + d[k + 2] < 660; };
  const lines = [], tol = Math.max(3, Math.round(W / 300));
  for (let y = 0; y < H; y++) {
    /* trecho escuro mais longo da linha, tolerando pequenas falhas */
    let l = -1, last = -1e9, best = 0, bl = 0, br = 0;
    for (let x = 0; x < W; x++) {
      if (!darkL(x, y)) continue;
      if (x - last > tol) l = x;
      last = x;
      if (x - l > best) { best = x - l; bl = l; br = x; }
    }
    if (best > W * 0.2) {
      const last = lines.at(-1);
      if (last && y - last.y2 <= 1) { last.y2 = y; last.best = Math.max(last.best, best); } else lines.push({ y1: y, y2: y, l: bl, r: br, best });
    }
  }
  const weak = lines.filter(x => x.best <= W * 0.4);
  lines.splice(0, lines.length, ...lines.filter(x => x.best > W * 0.4));
  const staves = [];
  let g = [];
  const flush = () => {
    if (g.length >= 4) staves.push({ top: g[0].y1, bot: g.at(-1).y2, l: Math.min(...g.map(x => x.l)), r: Math.max(...g.map(x => x.r)), n: g.length, rows: g.map(x => [x.y1, x.y2]) });
    g = [];
  };
  for (const ln of lines) {
    const c0 = (ln.y1 + ln.y2) / 2, p = g.at(-1);
    if (p && c0 - (p.y1 + p.y2) / 2 > H * 0.02) flush();
    g.push(ln);
  }
  flush();
  for (const s of staves) {
    /* completa a pauta com traços mais curtos que faltaram (ex.: o 5º traço) */
    for (let sp0 = (s.bot - s.top) / (s.n - 1), k = 0; s.n < 5 && k < 2; k++) {
      const below = weak.find(x => Math.abs((x.y1 + x.y2) / 2 - s.bot - sp0) < sp0 * 0.3);
      if (below) { s.bot = below.y2; s.n++; s.rows.push([below.y1, below.y2]); continue; }
      const above = weak.find(x => Math.abs(s.top - sp0 - (x.y1 + x.y2) / 2) < sp0 * 0.3);
      if (above) { s.top = above.y1; s.n++; s.rows.unshift([above.y1, above.y2]); continue; }
    }
    const hgt = s.bot - s.top, sp = hgt / (s.n - 1), ext = Math.max(2, Math.round(sp * 0.6));
    s.sp = sp;
    const onLine = y => s.rows.some(([a, b]) => y >= a - 1 && y <= b + 1);
    /* barras de compasso: colunas escuras do 1º ao último traço da pauta, que não passam dela (a clave e as hastes passam) */
    const cols = [];
    for (let x = s.l - 2; x <= s.r + 2; x++) {
      let n = 0;
      for (let y = s.top; y <= s.bot; y++) if (dark(x, y)) n++;
      if (n < (hgt + 1) * 0.95) continue;
      if (dark(x, s.top - ext) || dark(x, s.bot + ext)) continue;
      cols.push(x);
    }
    const bars = [];
    for (const x of cols) { const b = bars.at(-1); if (b && x - b.x1 <= 1) b.x1 = x; else bars.push({ x0: x, x1: x }); }
    const cx = [];
    for (const b of bars) {
      b.thick = b.x1 - b.x0 + 1 >= Math.max(3, sp * 0.3);
      const p = cx.at(-1);
      if (p && b.x0 - p.x1 < sp * 0.9) { p.x1 = b.x1; p.thick ||= b.thick; p.parts++; } else cx.push({ ...b, parts: 1 });
    }
    /* pontinhos de ritornelo: dois pontos nos espaços do meio, ao lado da barra */
    const box = (xa, xb, yc, hh = 0.22) => {
      let n = 0, t = 0;
      for (let x = Math.round(xa); x <= Math.round(xb); x++) for (let y = Math.round(yc - sp * hh); y <= Math.round(yc + sp * hh); y++) { if (onLine(y)) continue; t++; if (dark(x, y)) n++; }
      return t ? n / t : 0;
    };
    const dots = (xa, xb) => {
      const a = box(xa, xb, s.top + sp * 1.5), b = box(xa, xb, s.top + sp * 2.5);
      /* o vão entre os dois pontos: basta um dos lados limpo (com a pauta pequena, a borda do ponto encosta numa das faixas) */
      const gap = Math.min(box(xa, xb, s.top + sp * 1.78, 0.06), box(xa, xb, s.top + sp * 2.22, 0.06));
      return a > 0.12 && b > 0.12 && gap < Math.min(a, b) * 0.6;
    };
    /* haste de nota não é barra: a cabeça da nota ou a barra de colcheias fica colada numa das pontas (barra de compasso tem espaço livre dos dois lados) */
    const glued = (xa, xb, ya, yb) => {
      let n = 0, t = 0;
      for (let x = Math.round(xa); x <= Math.round(xb); x++) for (let y = Math.round(ya); y <= Math.round(yb); y++) { if (onLine(y)) continue; t++; if (dark(x, y)) n++; }
      return t ? n / t : 0;
    };
    const stem = b => {
      const w = Math.max(2, sp * 0.45);
      return Math.max(glued(b.x1 + 1, b.x1 + w, s.top, s.top + sp * 0.9), glued(b.x0 - w, b.x0 - 1, s.top, s.top + sp * 0.9),
        glued(b.x1 + 1, b.x1 + w, s.bot - sp * 0.9, s.bot), glued(b.x0 - w, b.x0 - 1, s.bot - sp * 0.9, s.bot)) > 0.3;
    };
    for (let i = cx.length - 1; i >= 0; i--) if (!cx[i].thick && cx[i].parts === 1 && cx[i].x0 > s.l + sp && cx[i].x1 < s.r - sp && stem(cx[i])) cx.splice(i, 1);
    /* ritornelo = barra grossa com pontinhos colados nela */
    for (const b of cx) if (b.thick) { b.dl = dots(b.x0 - sp * 0.9, b.x0 - 1); b.dr = dots(b.x1 + 1, b.x1 + sp * 0.9); }
    s.bars = cx;
    /* colchetes de casa (1., 2.): linha horizontal acima da pauta com um tracinho descendo na ponta esquerda */
    s.brk = [];
    for (let y = Math.max(0, Math.round(s.top - sp * 5)); y < s.top - sp * 0.6; y++) {
      let run0 = -1, gap = 0;
      for (let x = Math.round(s.l - sp); x <= s.r + 6; x++) {
        if (dark(x, y)) { if (run0 < 0) run0 = x; gap = 0; continue; }
        if (run0 >= 0 && ++gap > 1) {
          const x1 = x - gap;
          if (x1 - run0 >= sp * 2) {
            let tick = 0; for (let yy = y + 1; yy < y + sp * 0.9; yy++) if (dark(run0, yy) || dark(run0 + 1, yy)) tick++;
            if (tick >= sp * 0.6 && !s.brk.some(b => Math.abs(b.y - y) < sp * 0.5 && Math.abs(b.x0 - run0) < sp)) s.brk.push({ x0: run0, x1, y });
          }
          run0 = -1; gap = 0;
        }
      }
    }
    s.ts = timeSigAt(s, dark, sp);
    delete s.rows;
  }
  /* símbolos desenhados: Segno e Coda (comparando com modelos 16×16) */
  const syms = [];
  if (staves.length) {
    const sp = staves.map(s => s.sp).sort((a, b) => a - b)[staves.length >> 1];
    const lab = new Int32Array(W * H), qx = new Int32Array(W * H);
    let id = 0;
    const boxes = [];
    for (let y0 = 0; y0 < H; y0++) for (let x0 = 0; x0 < W; x0++) {
      if (lab[y0 * W + x0] || !dark(x0, y0)) continue;
      id++; let h = 0, t = 0, bx0 = x0, bx1 = x0, by0 = y0, by1 = y0, n = 0;
      qx[t++] = y0 * W + x0; lab[y0 * W + x0] = id;
      while (h < t) {
        const p = qx[h++], x = p % W, y = (p - x) / W; n++;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const q = yy * W + xx;
          if (!lab[q] && dark(xx, yy)) { lab[q] = id; qx[t++] = q; }
        }
      }
      const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
      if (bh >= sp * 1.2 && bh <= sp * 5 && bw >= sp * 0.8 && bw <= sp * 4) boxes.push({ id, x0: bx0, x1: bx1, y0: by0, y1: by1, n });
    }
    const grid = b => {
      const g = new Float32Array(256), bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
        const xa = Math.floor(b.x0 + i * bw / 16), xb = Math.max(xa + 1, Math.floor(b.x0 + (i + 1) * bw / 16));
        const ya = Math.floor(b.y0 + j * bh / 16), yb = Math.max(ya + 1, Math.floor(b.y0 + (j + 1) * bh / 16));
        let n = 0, t = 0;
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { t++; if (dark(x, y)) n++; }
        g[j * 16 + i] = t ? n / t : 0;
      }
      return g;
    };
    const corr = (a, b) => {
      let ma = 0, mb = 0; for (let i = 0; i < 256; i++) { ma += a[i]; mb += b[i]; } ma /= 256; mb /= 256;
      let s = 0, da = 0, db = 0; for (let i = 0; i < 256; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; da += x * x; db += y * y; }
      return s / (Math.sqrt(da * db) + 1e-9);
    };
    for (const b of boxes) {
      const asp = (b.y1 - b.y0 + 1) / (b.x1 - b.x0 + 1), g = grid(b);
      for (const [type, tp, a0] of [['segno', TPL.segno, 1.36], ['coda', TPL.coda, 1]]) {
        if (asp < a0 * 0.7 || asp > a0 * 1.35) continue;
        const r = corr(g, tp);
        if (r > 0.72) syms.push({ type, r, x0: b.x0 / W, x1: b.x1 / W, y0: b.y0 / H, y1: b.y1 / H });
      }
    }
  }
  return { W, H, staves, syms };
}
/* fórmula de compasso desenhada no começo da pauta (quando o PDF não traz os números como texto) */
/* modelos 16×16 dos números de compasso nas fontes musicais mais usadas (Leland do MuseScore e Bravura), mais um genérico */
const DIGSRC = {"L0": "0000259999850000000599833599810000599900004998200299960000399980089996000039999239999600003999955999960000399996899996000039999959999600003999995999960000399998599996000039999609999600003999940399960000399991007998000039993000189950028993000000369999851000", "L1": "0000289999950000000089999995000000089999999500000069969999950000059925999995000039930599999500009930059999950000230005999995000000000599999500000000059999950000000005999995000000000599999500000000059999950000000005999995000003333699999633320999999999999998", "L2": "0004899999986200039962003899995039999500029999938999996000999996999999900099999669999960039999940566650039999980000000069999950000000389996400000003898420000058005982000000029606999964000028946996899996669991995003999999996099900039999998008980000389975000", "L3": "0025699999986200059984336999998139999300028999958999990000599997599999000059999806999300028999950000333669999950000399999999800000000233589999510000000000899995289994000069999959999900004999995999990000599999399993000089999503996333699999500005699999865200", "L4": "0000399999930000000049999997000000006999999100000000799999300000000099999300000000059999303930000009999605995000005999328999500001999303999950000599300399995000399633359999633369999999999999990333333599996332000000039999500000002335999963330000899999999999", "L5": "5996666666699990599999999999993059999999999982005993356653300000599000000000000059903566666520005999999999999820599952003899999259960000006999960363200000399999599998200009999999999950002999999999995000599996899998000299999208998333699998200025899999652000", "L6": "0000057999985000000399985358993000599960002899920399991000999994299999000099999469999900002899609999990356632000999999899999982099999982039999929999993000599996999999000009999859999900000999980899991000299995028999400069998100069995369996200000258999962000", "L7": "3300366650000087992899999810009899899999996006969999999999999996998334999999999399000002333369919900000000059950220000000049980000000000029993000000000029998000000000028999300000000008999900000000008999990000000005999996000000000999999900000000399878980000", "L8": "0002689999963000005998533369982008999000000089925999900000004995599998100000499639999995200079930699999998689950003999999999960005998689999999915997000358999997999300000038999999930000000089999994000000006998399950000005999402899976669999500002578998763000", "L9": "0002699999630000005999633899720028999600049998208999920000999981999990000099999499999200009999969999960003999998399999402899999902899999989999970002366531699996069993000059999459999900008999915999990001999950299983000699950002898535899930000004899997520000", "LC": "0000156899763000000599733359971000699600000599810499910000399995089990000089999959999000008999999999900000599995999990000005885099999000000000009999900000000000799990000000001159999000000000530899900000000072039994000000038000699820000049200002589777785200", "B0": "0000158999620000000599931899610000699930029998100399980000699960089996000039999239999400002999958999930000099997999993000009999999999300000999998999930000099998599995000029999609999600003999930599990000699980008999600299992000189994389993000000368999640000", "B1": "0000008999999800000029999999990000006999999999000003999999999900002999999999990000699399999999000399209999999900298100999999990033200099999999000000009999999900000000999999990000000099999999000000009999999900000000999999990000000399999999000017899999999987", "B2": "0005876689964000039820000599993029985000007999928999980000699996999999500069999759999930008999960699960006999994002330004999995000000003999842000000016973000000000269620000001300599999986300560499999999999993299999999999999069943389999999405710000257775200", "B3": "0002569996630000006994335899940028999300028999605999996000699992599999900069999305999930029999910013310038999820000026789996200000000034899997200003200005999993059996000079999869999950006999999999995000699998899998000099999528999700289999500046789999865200", "B4": "0000069999960000000007999992000000000999995000000000299996039000000059996029900000008998128990000006999229999000003998108999900001998100999990000698100099999000699333349999943366666667999996660000000099999000000000009999900000000004999993000000059999999960", "B5": "0599999899999950099999999999993009999999999983000994566666530000099000000000000009900335665200000997666899998500098100005999998003000000039999950266650000999998399999800059999999999992005999999999999100899998899999300399999428999201599999500036799999863100", "B6": "0000036886985100000289930069993000399950039999900289993006999990069999000399995039999900002551006999990003320000999999489999851099999982039999929999994000599997599999200009999929999900000999990699992000099998007999300039999400189970018999500000378878975200", "B7": "0001689962000026953899999951008999999999999835999999999999999996995004999999999495000026999789909200000023219930100000000038970000000000069992000000000189998000000000289999300000000189999900000000079999960000000039999995000000008999999300000000997778920000", "B8": "0002669998642000018994200158950008992000000189605999100000005990599983000000599059999985300399300899999999699600027999999999951000279999999999920399525799999996399300002699999889500000001899979950000000069995599100000007998106983000015998200025788787752000", "B9": "0003569998640000006999600699810008999910009998205999960000599980999995000059999499999600005999975999990000999999069999610599999900399999975999990000266320099999000232000029999600699960005999930399999000699980059999800099982000899930049981000015786687530000", "BC": "0000046996562000000399930000681000599820000369700499950000699992089992000399999359999000059999939999900000899980999990000013521099999000000000009999900000000005899992000000000939999300000000080799960000000044019999200000027000289993000268100000367998763000"};
let DIGTPL = null;
function digitTemplates() {
  if (DIGTPL) return DIGTPL;
  DIGTPL = {};
  for (const [k, v] of Object.entries(DIGSRC)) (DIGTPL[k.slice(1)] ||= []).push(Float32Array.from(v, c => +c / 9));
  const c = document.createElement('canvas'); c.width = c.height = 140;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (const ch of '0123456789C') {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 140, 140); g.fillStyle = '#000'; g.font = 'bold 110px "Times New Roman", Times, serif'; g.fillText(ch, 20, 115);
    const d = g.getImageData(0, 0, 140, 140).data, ink = (x, y) => d[(y * 140 + x) * 4] < 128;
    let x0 = 140, x1 = -1, y0 = 140, y1 = -1;
    for (let y = 0; y < 140; y++) for (let x = 0; x < 140; x++) if (ink(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) (DIGTPL[ch] ||= []).push(gridOf(ink, x0, x1, y0, y1));
  }
  return DIGTPL;
}
function gridOf(ink, x0, x1, y0, y1) {
  const g = new Float32Array(256), bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const xa = Math.floor(x0 + i * bw / 16), xb = Math.max(xa + 1, Math.floor(x0 + (i + 1) * bw / 16));
    const ya = Math.floor(y0 + j * bh / 16), yb = Math.max(ya + 1, Math.floor(y0 + (j + 1) * bh / 16));
    let n = 0, t = 0;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { t++; if (ink(x, y)) n++; }
    g[j * 16 + i] = t ? n / t : 0;
  }
  return g;
}
function corr256(a, b) {
  let ma = 0, mb = 0; for (let i = 0; i < 256; i++) { ma += a[i]; mb += b[i]; } ma /= 256; mb /= 256;
  let s = 0, da = 0, db = 0; for (let i = 0; i < 256; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; da += x * x; db += y * y; }
  return s / (Math.sqrt(da * db) + 1e-9);
}
function timeSigAt(s, dark, sp) {
  try {
    const T = digitTemplates(), rows = s.rows || [], mid = (s.top + s.bot) / 2;
    /* tinta sem as linhas da pauta: num traço da pauta só conta o que continua acima e abaixo dele */
    const ink = (x, y) => {
      if (!dark(x, y)) return false;
      const r = rows.find(([a, b]) => y >= a - 1 && y <= b + 1);
      return !r || dark(x, r[0] - 2) || dark(x, r[1] + 2);
    };
    const ya = Math.round(s.top - sp * 1.5), yb = Math.round(s.bot + sp * 1.5);
    const firstBar = (s.bars || []).find(b => b.x0 > s.l + sp * 3);
    const xEnd = Math.min(s.r, s.l + sp * 22, firstBar ? firstBar.x0 : 1e9);
    const runs = []; let r0 = -1, gap = 0;
    const gapMin = Math.max(2, Math.round(sp * 0.2));
    for (let x = Math.round(s.l) + 2; x <= xEnd; x++) {
      let any = false; for (let y = ya; y <= yb && !any; y++) any = ink(x, y);
      if (any) { if (r0 < 0) r0 = x; gap = 0; }
      else if (r0 >= 0 && ++gap >= gapMin) { runs.push([r0, x - gap]); r0 = -1; gap = 0; }
    }
    if (r0 >= 0) runs.push([r0, xEnd]);
    const bbox = (xa, xb, y0, y1) => {
      let bx0 = 1e9, bx1 = -1, by0 = 1e9, by1 = -1;
      for (let x = xa; x <= xb; x++) for (let y = y0; y <= y1; y++) if (ink(x, y)) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      return bx1 < 0 ? null : { x0: bx0, x1: bx1, y0: by0, y1: by1 };
    };
    const best = (g, keys) => { let k0 = null, v0 = -1, v1 = -1; for (const k of keys) { const v = Math.max(...T[k].map(t => corr256(g, t))); if (v > v0) { v1 = v0; v0 = v; k0 = k; } else if (v > v1) v1 = v; } return { k: k0, v: v0, m: v0 - v1 }; };
    /* um número (1 ou 2 algarismos) dentro de meia pauta */
    const num = (xa, xb, y0, y1) => {
      const b = bbox(xa, xb, y0, y1); if (!b || b.y1 - b.y0 < sp * 1.3) return null;
      /* um algarismo, ou dois (12) quando o número é largo: corta na coluna mais vazia do meio */
      let glyphs = [[b.x0, b.x1]];
      if (b.x1 - b.x0 + 1 > sp * 1.9) {
        let cx = -1, cv = 1e9;
        for (let x = Math.round(b.x0 + (b.x1 - b.x0) * 0.3); x <= b.x0 + (b.x1 - b.x0) * 0.7; x++) { let n = 0; for (let y = b.y0; y <= b.y1; y++) if (ink(x, y)) n++; if (n < cv) { cv = n; cx = x; } }
        glyphs = [[b.x0, cx - 1], [cx + 1, b.x1]];
      }
      let out = '';
      for (const [a, z] of glyphs) {
        const gb = bbox(a, z, y0, y1); if (!gb) return null;
        const r = best(gridOf(ink, gb.x0, gb.x1, gb.y0, gb.y1), '0123456789'.split(''));
        if (r.v < 0.45) return null;
        out += r.k;
      }
      return +out;
    };
    for (const [a, z] of runs) {
      const b = bbox(a, z, ya, yb); if (!b) continue;
      const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
      /* dois números empilhados ocupando a pauta inteira, sem passar dela (a clave passa) */
      if (b.y0 >= s.top - sp * 0.45 && b.y1 <= s.bot + sp * 0.45 && b.y0 <= s.top + sp * 0.5 && b.y1 >= s.bot - sp * 0.5 && w >= sp * 0.8 && w <= sp * 3.8) {
        const t = num(b.x0, b.x1, Math.round(s.top - sp * 0.3), Math.round(mid)), u = num(b.x0, b.x1, Math.round(mid), Math.round(s.bot + sp * 0.3));
        if (t >= 1 && t <= 16 && [2, 4, 8, 16].includes(u)) return t + '/' + u;
      }
      /* números colados na armadura (sustenidos/bemóis): tenta só a ponta direita do bloco, cortando na coluna mais vazia */
      if (w > sp * 2 && b.y0 >= s.top - sp * 1.6 && b.y1 <= s.bot + sp * 1.6) {
        let cx = -1, cv = 1e9;
        for (let x = Math.round(b.x1 - sp * 2); x <= b.x1 - sp * 0.8; x++) { let n = 0; for (let y = Math.round(s.top); y <= s.bot; y++) if (ink(x, y)) n++; if (n < cv) { cv = n; cx = x; } }
        if (cx > 0) {
          const t = num(cx + 1, b.x1, Math.round(s.top - sp * 0.3), Math.round(mid)), u = num(cx + 1, b.x1, Math.round(mid), Math.round(s.bot + sp * 0.3));
          if (t >= 1 && t <= 16 && [2, 4, 8, 16].includes(u)) return t + '/' + u;
        }
      }
      /* "C" de compasso comum (4/4) */
      if (h >= sp * 1.5 && h <= sp * 2.6 && Math.abs((b.y0 + b.y1) / 2 - mid) < sp * 0.45 && w >= sp * 0.9 && w <= sp * 2.4) {
        const r = best(gridOf(ink, b.x0, b.x1, b.y0, b.y1), ['C', '0', '6', '9']);
        if (r.k === 'C' && r.v > 0.6) return '4/4';
      }
    }
  } catch {}
  return '';
}
const TPL = Object.fromEntries(Object.entries({
  segno: '0000025999500000000059950079200000059900299950000005990059995029000599902595559700059997000599700000999975797000699306999993069859950299999505990000599799995000000797002999900007995552009990009952999900599500520099990029900000005950007950000000016686630000',
  coda: '0000000590000000000000059000000000000005990000000000079999955000000099059059950000099905900995000029970590099900005995059909999099999999999999995579975795599955005995059009990000099905900999000005995590799200000005999999000000000009995000000000000590000000'
}).map(([k, v]) => [k, Float32Array.from(v, c => +c / 9)]));

const musTxt = t => String(t).replace(/[-]/g, c => String(c.charCodeAt(0) - 0xE080));
/* andamento escrito na partitura: "♩ = 96", "q = 120", "♩. = 60", "96 bpm" (fica com o BPM em semínimas) */
function scoreTempo() {
  const its = (S.items || []).filter(it => it.pi === 0);
  const noteVal = s => {
    const c = [...s.replace(/\s+/g, '')].slice(-2).join('');
    const dot = /[.]$/.test(c), n = dot ? c.slice(-2, -1) : c.slice(-1);
    let v = /[h𝅗𝅥]/u.test(n) ? 2 : /[e♪]/u.test(n) ? 0.5 : /[q♩]/u.test(n) ? 1 : 0;
    return v ? v * (dot ? 1.5 : 1) : 0;
  };
  for (const it of its) {
    const t = it.s;
    let m = /(?:^|[^\d])=\s*(?:c\.?a?\.?\s*)?(\d{2,3})(?!\d)/.exec(t);
    if (m) {
      let v = noteVal(t.slice(0, m.index + 1).replace(/=$/, ''));
      if (!v) {
        const prev = its.filter(o => o !== it && Math.abs(o.fy - it.fy) < 0.012 && o.fx < it.fx).sort((a, b) => b.fx - a.fx)[0];
        v = prev ? noteVal(prev.s) : 0;
      }
      const bpm = Math.round(+m[1] * (v || 1));
      if (bpm >= 30 && bpm <= 300) return bpm;
    }
    m = /(\d{2,3})\s*bpm/i.exec(t);
    if (m && +m[1] >= 30 && +m[1] <= 300) return +m[1];
  }
  return 0;
}

/* ---------- Partitura: compassos, ritornelos, casas, D.C./D.S. ---------- */
const VOLTA = /^\s*\[?\s*(\d)\s*([.,]\s*\d\s*)*\.?\s*\]?\s*$/;
const TIMES = /^\s*(\d{1,2})\s*[xX×]\s*$|^\s*[xX×]\s*(\d{1,2})\s*$/;
function scoreModel() {
  if (S.scoreVer === S.ver) return S.score;
  S.scoreVer = S.ver;
  S.score = null;
  const sys = [];
  S.pages.forEach((p, pi) => (p.staves?.staves || []).forEach((st, si) => sys.push({ pi, si, st, W: p.staves.W, H: p.staves.H })));
  if (sys.length < 2) return null;
  let M = [];
  const sysBrk = sys.map(s => (s.st.brk || []).map(b => ({ x0: b.x0 / s.W, x1: b.x1 / s.W })));
  sys.forEach((s, k) => {
    const { st, W, H } = s, sp = st.sp, b = st.bars.slice();
    if (!b.length || b[0].x0 > st.l + sp * 2) b.unshift({ x0: st.l, x1: st.l, virt: true });
    if (b.at(-1).x1 < st.r - sp * 2) b.push({ x0: st.r, x1: st.r, virt: true });
    let n = 0, carry = false;
    for (let i = 0; i + 1 < b.length; i++) {
      const a = b[i], z = b[i + 1];
      if (z.x0 - a.x1 < sp * 1.5) { carry ||= !!a.dr; continue; }
      M.push({ id: s.pi + '.' + s.si + '.' + n++, pi: s.pi, sys: k, fx0: a.x1 / W, fx1: z.x0 / W, fy0: st.top / H, fy1: st.bot / H,
        auto: { repStart: !!a.dr || carry, repEnd: !!z.dl } });
      carry = false;
    }
  });
  if (M.length < 4) return null;
  const ed = S.edits || {};
  /* juntar / dividir, como você pediu */
  const M2 = [];
  for (let i = 0; i < M.length; i++) {
    let m = M[i];
    while (ed[m.id]?.merge && M[i + 1] && M[i + 1].sys === m.sys) { const z = M[++i]; m = { ...m, fx1: z.fx1, auto: { ...m.auto, repEnd: z.auto.repEnd } }; }
    if (ed[m.id]?.split) {
      const mid = (m.fx0 + m.fx1) / 2;
      M2.push({ ...m, fx1: mid, auto: { ...m.auto, repEnd: false } }, { ...m, id: m.id + 'b', fx0: mid, auto: { repStart: false, repEnd: m.auto.repEnd } });
    } else M2.push(m);
  }
  M = M2;
  /* compassos ignorados: o seu "Ignorar este compasso", ou um pedaço estreito no começo da linha só com clave e armadura */
  const medW = {};
  for (const m of M) (medW[m.sys] ||= []).push(m.fx1 - m.fx0);
  for (const [k, a] of Object.entries(medW)) { a.sort((x, y) => x - y); medW[k] = a[a.length >> 1]; }
  M.forEach((m, i) => {
    const first = !M[i - 1] || M[i - 1].sys !== m.sys, h = m.fy1 - m.fy0;
    if (!first || M.filter(x => x.sys === m.sys).length < 3) return;
    const chord = (S.items || []).some(it => it.pi === m.pi && it.fx >= m.fx0 && it.fx < m.fx1 && it.fy > m.fy0 - h * 1.6 && it.fy < m.fy1 + h * 0.6 && /^[A-G]/.test(it.s.trim()));
    if (!chord && m.fx1 - m.fx0 < medW[m.sys] * 0.55) m.auto.ignore = true;
  });
  const ignored = [];
  M = M.filter((m, i) => {
    if (!(ed[m.id]?.ignore ?? m.auto.ignore)) return true;
    ignored.push(m);
    /* o :| do compasso ignorado passa para o anterior; o |: para o seguinte */
    const prev = M[i - 1], next = M[i + 1];
    if (m.auto.repEnd && prev) prev.auto.repEnd = true;
    if (m.auto.repStart && next) next.auto.repStart = true;
    return false;
  });
  /* textos e símbolos da partitura: casas "1." "2." "1.2", "3x", Segno, Coda, D.S./D.C., Fine */
  const near = (pi, fx, fy, above) => {
    let best = null, bd = 1e9;
    for (const m of M) {
      if (m.pi !== pi) continue;
      const h = m.fy1 - m.fy0, dy = above ? m.fy0 - fy : Math.min(Math.abs(m.fy0 - fy), Math.abs(fy - m.fy1));
      if (above ? (dy < -h * 0.3 || dy > h * 3.2) : dy > h * 3.2) continue;
      const dx = fx < m.fx0 ? m.fx0 - fx : fx > m.fx1 ? fx - m.fx1 : 0;
      const score = dx * 4 + Math.max(0, dy);
      if (score < bd) { bd = score; best = m; }
    }
    return best;
  };
  for (const it of S.items || []) {
    let m;
    if (VOLTA.test(it.s) && /[.,]/.test(it.s) && (m = near(it.pi, it.fx + 0.005, it.fy, true))) { m.auto.volta = it.s.replace(/[^\d]+/g, ',').replace(/^,|,$/g, ''); m.voltaFx = it.fx; }
    const t = it.s.match(TIMES);
    if (t && (m = near(it.pi, it.fx, it.fy, true))) m.auto.hint = +(t[1] || t[2]);
  }
  /* junta palavras e símbolos da mesma altura em "frases" (ex.: Ao 𝄋 c/ Repet e 𝄌) */
  const toks = [];
  for (const it of S.items || []) if (/\p{L}/u.test(it.s)) toks.push({ pi: it.pi, x: it.fx, x1: it.fx + Math.max(0.01, it.s.length * 0.008), y: it.fy, s: it.s, h: 0.012 });
  S.pages.forEach((p, pi) => (p.staves?.syms || []).forEach(sy => toks.push({ pi, x: sy.x0, x1: sy.x1, y: (sy.y0 + sy.y1) / 2, s: sy.type === 'segno' ? ' § ' : ' ⊕ ', sym: sy.type, h: sy.y1 - sy.y0 })));
  toks.sort((a, b) => a.pi - b.pi || a.y - b.y || a.x - b.x);
  const lines = [];
  for (const t of toks) {
    const l = lines.find(l => l.pi === t.pi && Math.abs(l.y - t.y) < Math.max(l.h, t.h) * 0.7 && t.x - l.x1 < 0.06 && l.x - t.x1 < 0.06);
    if (l) { l.t.push(t); l.x = Math.min(l.x, t.x); l.x1 = Math.max(l.x1, t.x1); l.h = Math.max(l.h, t.h); }
    else lines.push({ pi: t.pi, y: t.y, x: t.x, x1: t.x1, h: t.h, t: [t] });
  }
  const loose = [];
  for (const l of lines) {
    l.t.sort((a, b) => a.x - b.x);
    const tx = l.t.map(t => t.s).join(' ').replace(/\s+/g, ' ').trim();
    const words = l.t.some(t => !t.sym);
    if (!words) { loose.push(...l.t); continue; }
    const m = near(l.pi, l.x1, l.y, false); if (!m) continue;
    const ds = /§/.test(tx) && /\b(ao|al|dal|d\.?\s?s\.?|volta|vai)\b/i.test(tx) || /\bD\.?\s?S\.?(\s|$)|dal\s+segno/i.test(tx);
    const dc = !ds && /\bD\.?\s?C\.?(\s|$)|da\s+capo|ao\s+in[ií]cio|do\s+in[ií]cio/i.test(tx);
    if (ds) m.auto.ds = true;
    if (dc) m.auto.dc = true;
    if ((ds || dc) && /c\/\s*rep|com\s+rep|con\s+rep|with\s+rep/i.test(tx)) m.auto.dsRep = true;
    if (!ds && !dc) {
      if (/^\s*(fine|fim)\s*$/i.test(tx)) m.auto.fine = true;
      else if (/⊕|coda/i.test(tx) && /\b(to|para|ao|vai|al)\b/i.test(tx)) m.auto.toCoda = true;
      else if (/⊕|^\s*coda\s*$/i.test(tx)) loose.push({ pi: l.pi, x: l.x, x1: l.x1, y: l.y, sym: 'coda', h: l.h, txt: true });
      else if (/§/.test(tx)) loose.push(...l.t.filter(t => t.sym === 'segno'));
    }
  }
  /* símbolos soltos acima da pauta: Segno marca onde a volta começa; Coda: o 1º é "pula daqui", o último é "a Coda começa aqui" */
  const inM = (sy) => {
    const m = near(sy.pi, (sy.x + sy.x1) / 2, sy.y, true) || near(sy.pi, (sy.x + sy.x1) / 2, sy.y, false);
    if (!m) return null;
    const cx = (sy.x + sy.x1) / 2, i = M.indexOf(m);
    const atStart = cx < m.fx0 + (m.fx1 - m.fx0) * 0.25;
    return { m, i, atStart, sysStart: !M[i - 1] || M[i - 1].sys !== m.sys };
  };
  for (const sy of loose.filter(t => t.sym === 'segno')) { const r = inM(sy); if (r) r.m.auto.segno = true; }
  const codas = loose.filter(t => t.sym === 'coda').map(inM).filter(Boolean).sort((a, b) => a.i - b.i);
  codas.forEach((c, k) => {
    const dest = codas.length > 1 ? k === codas.length - 1 : c.sysStart && c.atStart;
    if (dest) c.m.auto.coda = true;
    else if (c.atStart && c.i > 0) M[c.i - 1].auto.toCoda = true;
    else c.m.auto.toCoda = true;
  });
  const KEYS = ['repStart', 'repEnd', 'times', 'volta', 'segno', 'ds', 'dc', 'dsRep', 'fine', 'toCoda', 'coda'];
  for (const m of M) for (const k of KEYS) m[k] = ed[m.id]?.[k] ?? m.auto[k] ?? (k === 'volta' ? '' : k === 'times' ? 0 : false);
  /* área de cada casa: se há um ritornelo fechando depois, vai até ele; a última casa vai até o fim do colchete desenhado (ou da linha) */
  let cur = null, last = false, endFx = 1, vid = 0;
  for (let i = 0; i < M.length; i++) {
    const m = M[i], prev = M[i - 1];
    if (m.volta) {
      cur = m.volta.split(',').map(Number).filter(Boolean); vid++;
      last = true;
      /* casa que começa com |: abre um ritornelo novo: o :| seguinte é desse ritornelo, então a casa vai só até o fim do colchete */
      if (!m.repStart) for (let j = i; j < M.length && !(j > i && (M[j].repStart || M[j].volta)); j++) if (M[j].repEnd) { last = false; break; }
      m.lastVol = !M.slice(i + 1).some((x, j) => x.volta && !M.slice(i + 1, i + 1 + j).some(y => y.repStart));
      const bk = (sysBrk[m.sys] || []).filter(b => b.x0 < m.fx0 + (m.fx1 - m.fx0) * 0.5 && b.x1 > m.fx0).sort((a, b) => Math.abs(a.x0 - m.fx0) - Math.abs(b.x0 - m.fx0))[0];
      endFx = bk ? bk.x1 : 2;
      m.volStart = true;
    } else if (cur && (m.repStart || prev?.repEnd || (last && prev && m.sys !== prev.sys) || (last && m.fx0 >= endFx - 0.01))) cur = null;
    else if (cur) m.lastVol = prev.lastVol;
    m.vol = cur; m.vid = cur ? vid : 0;
  }
  /* seções de ritornelo e quantas vezes cada uma toca */
  let start = 0;
  for (let i = 0; i < M.length; i++) {
    if (M[i].repStart) start = i;
    if (!M[i].repEnd) continue;
    M[i].secStart = start;
    let times = M[i].times || Math.max(0, ...M.slice(start, i + 1).map(x => x.auto.hint || 0));
    if (!times) {
      let mx = 0;
      for (let j = start; j < M.length && !(j > i && M[j].repStart); j++) if (M[j].vol) mx = Math.max(mx, ...M[j].vol);
      times = Math.max(2, mx);
    }
    M[i].nTimes = times;
    start = i + 1;
  }
  /* ordem em que os compassos são tocados */
  const order = [], cnt = new Map(), segno = M.findIndex(m => m.segno), coda = M.findIndex(m => m.coda);
  let i = 0, pass = 1, jumped = false, withRep = false, back = false, steps = 0, ignoreVid = 0;
  while (i < M.length && steps++ < 20000) {
    const m = M[i];
    /* casa que começa junto com um novo ritornelo: vale só para a repetição anterior */
    if (back && m.repStart && m.volStart) ignoreVid = m.vid;
    if (m.vid !== ignoreVid) ignoreVid = 0;
    const volOk = !m.vol || ignoreVid || (jumped && !withRep ? m.lastVol : m.vol.includes(pass));
    if (m.repStart && !back) pass = 1;
    back = false;
    if (!volOk) { i++; continue; }
    order.push(i);
    if (jumped && m.fine) break;
    if (jumped && m.toCoda && coda > i) { i = coda; jumped = 'coda'; withRep = true; continue; }
    if (m.repEnd && (!jumped || withRep)) {
      const c = cnt.get(i) || 1;
      if (c < m.nTimes) { cnt.set(i, c + 1); pass = c + 1; i = m.secStart; back = true; continue; }
    }
    if ((m.dc || m.ds) && !jumped) {
      jumped = true; withRep = !!m.dsRep; if (withRep) cnt.clear();
      i = m.ds && segno >= 0 ? segno : 0; pass = 1; continue;
    }
    i++;
  }
  /* fórmula de compasso escrita no começo da 1ª pauta (ex.: 2 sobre 4) */
  let sigAuto = '', sigSrc = '';
  const m0 = M[0];
  if (m0) {
    const h = m0.fy1 - m0.fy0;
    /* fontes musicais (Bravura, Leland…) guardam os números da fórmula em códigos especiais: U+E080…E089, e U+E08A = C (4/4), U+E08B = C cortado (2/2) */
    const near = (S.items || []).filter(it => it.pi === m0.pi && it.fx < m0.fx1 && it.fy > m0.fy0 - h * 0.4 && it.fy < m0.fy1 + h * 0.4)
      .map(it => ({ fy: it.fy, fx: it.fx, s: musTxt(it.s) }));
    /* só números soltos (o "= 96" do andamento fica de fora) */
    const nums = near.map(it => ({ fy: it.fy, fx: it.fx, n: !it.s.includes('=') && (it.s.match(/(?:^|[^\d])(\d{1,2})\s*$/) || [])[1] })).filter(x => x.n).sort((a, b) => a.fy - b.fy);
    for (let i = 0; i < nums.length && !sigAuto; i++) for (let j = i + 1; j < nums.length && !sigAuto; j++)
      if ([2, 4, 8, 16].includes(+nums[j].n) && +nums[i].n >= 1 && +nums[i].n <= 16 && nums[j].fy - nums[i].fy > h * 0.2 && nums[j].fy - nums[i].fy < h * 0.8 && Math.abs(nums[j].fx - nums[i].fx) < 0.05) sigAuto = nums[i].n + '/' + nums[j].n;
    if (!sigAuto && near.some(it => it.s.includes('\uE08B'))) sigAuto = '2/2';
    if (!sigAuto && near.some(it => it.s.includes('\uE08A'))) sigAuto = '4/4';
    if (sigAuto) sigSrc = 'texto';
    /* sem texto: lê o desenho no começo da 1ª pauta */
    if (!sigAuto) { const ts = sys[m0.sys]?.st.ts || sys.find(x => x.pi === m0.pi)?.st.ts; if (ts) { sigAuto = ts; sigSrc = 'desenho'; } }
  }
  S.score = { M, order, sigAuto, sigSrc, ignored, tempoTxt: scoreTempo() };
  return S.score;
}
function orderText(sc) {
  const out = [];
  let a = null, b = null;
  for (const i of sc.order) {
    if (a !== null && i === b + 1) { b = i; continue; }
    if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1));
    a = b = i;
  }
  if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1));
  return out.join(', ');
}

/* ---------- Letra sincronizada (LRCLIB, gratuito) ---------- */
const lyrCache = new Map();
async function fetchLyrics(title, artist, dur) {
  const k = norm(title) + '|' + norm(artist);
  if (lyrCache.has(k)) return lyrCache.get(k);
  const get = async (path, params) => {
    try { const r = await fetch('https://lrclib.net/api/' + path + '?' + new URLSearchParams(params)); return r.ok ? await r.json() : null; }
    catch { return null; }
  };
  let list = [];
  if (artist) { const j = await get('get', { track_name: title, artist_name: artist }); if (j) list.push(j); }
  if (!list.some(x => x.syncedLyrics)) list = list.concat(await get('search', artist ? { track_name: title, artist_name: artist } : { q: title }) || []);
  if (!list.some(x => x.syncedLyrics) && artist) list = list.concat(await get('search', { q: title + ' ' + artist }) || []);
  list = list.filter(x => x.syncedLyrics && !x.instrumental);
  if (dur) list.sort((a, b) => Math.abs(a.duration * 1000 - dur) - Math.abs(b.duration * 1000 - dur));
  const lines = [];
  for (const ln of (list[0]?.syncedLyrics || '').split('\n')) {
    const tags = [...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], text = ln.replace(/\[[^\]]*\]/g, '').trim();
    if (text) for (const m of tags) lines.push({ t: (+m[1] * 60 + +m[2]) * 1000, text });
  }
  lines.sort((a, b) => a.t - b.t);
  const res = lines.length ? lines : null;
  lyrCache.set(k, res);
  return res;
}
/* casa as linhas da letra com as linhas do PDF, na ordem (alinhamento de sequências) */
function alignLyrics(lines, rows) {
  const A = lines.map(l => new Set(toks(l.text))), B = rows.map(r => new Set(toks(r.text)));
  const sim = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const w of a) if (b.has(w)) n++; return 2 * n / (a.size + b.size); };
  const n = A.length, m = B.length, dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = sim(A[i - 1], B[j - 1]);
    dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1], s >= 0.5 ? dp[i - 1][j - 1] + s : -1);
  }
  const pts = [];
  for (let i = n, j = m; i > 0 && j > 0;) {
    const s = sim(A[i - 1], B[j - 1]);
    if (s >= 0.5 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + s)) < 1e-4) { pts.push({ t: lines[i - 1].t, pf: rows[j - 1].pf }); i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) i--; else j--;
  }
  return pts.reverse();
}
function songMeta() {
  const m = cur().meta() || {};
  const title = (m.title || lastGuess.title || '').replace(/\s+-\s+.*$/, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim();
  return { title, artist: m.artist || lastGuess.artist || '' };
}
function lyrCheck() {
  if (!S || !S.lyric.length) return;
  const { title, artist } = songMeta();
  if (!title) return;
  const key = S.tok + '|' + norm(title) + '|' + norm(artist), s = S;
  if (key === s.lyrKey) return;
  s.lyrKey = key; s.lyrState = 'busca';
  fetchLyrics(title, artist, cur().dur()).then(lines => {
    if (s.lyrKey !== key) return;
    s.lyrLines = lines;
    s.lyr = lines ? alignLyrics(lines, s.lyric) : null;
    s.lyrState = lines ? (s.lyr.length >= 3 ? 'ok' : 'nao-casou') : 'sem-letra';
    s.ver++;
  });
}

/* ---------- Mapa tempo → posição na cifra ---------- */
function basePts(dur) {
  const end = S.pages.length;
  if (S.lyr && S.lyr.length >= 3) return { kind: 'letra', pts: [{ t: 0, pf: 0 }, ...S.lyr.filter(p => p.t < dur), { t: dur, pf: end }] };
  return { kind: 'linear', pts: [{ t: 0, pf: 0 }, { t: dur, pf: end }] };
}
const mono = pts => { const out = []; for (const p of pts) { const l = out.at(-1); if (!l || (p.t > l.t && p.pf >= l.pf)) out.push(p); } return out; };
const lerp = (pts, x, kx, ky) => {
  if (!pts.length) return 0;
  if (x <= pts[0][kx]) return pts[0][ky];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][kx]) { const a = pts[i - 1], b = pts[i], f = b[kx] === a[kx] ? 1 : (x - a[kx]) / (b[kx] - a[kx]); return a[ky] + f * (b[ky] - a[ky]); }
  return pts.at(-1)[ky];
};
let mapCache = { key: '', pts: [], kind: '' };
function timeMap(dur) {
  const key = S.tok + '|' + S.ver + '|' + Math.round(dur);
  if (mapCache.key === key) return mapCache;
  const b = basePts(dur), base = mono(b.pts), marks = S.marks.filter(m => m.pf != null);
  /* as suas marcas "entortam" o tempo do mapa automático para bater com a gravação */
  const W = [{ x: 0, y: 0 }];
  for (const m of [...marks].sort((a, c) => a.t - c.t)) {
    const x = lerp(base, m.pf, 'pf', 't'), l = W.at(-1);
    if (x > l.x && m.t > l.y && m.t < dur) W.push({ x, y: m.t });
  }
  if (dur > W.at(-1).x && dur > W.at(-1).y) W.push({ x: dur, y: dur });
  const warp = x => lerp(W, x, 'x', 'y');
  const pts = mono([...base.map(p => ({ t: warp(p.t), pf: p.pf })), ...marks.map(m => ({ t: m.t, pf: m.pf, u: 1 }))]
    .sort((a, c) => a.t - c.t || (c.u || 0) - (a.u || 0)));
  mapCache = { key, pts, kind: b.kind };
  return mapCache;
}
/* partitura: tempo → posição na ordem de execução (k = compasso tocado nº k, com fração) */
const isScore = () => { const sc = S && scoreModel(); return sc && sc.order.length >= 4 ? sc : null; };
let scCache = { key: '' };
/* andamento: BPM (batidas de semínima por minuto) e fórmula de compasso, guardados por partitura */
const sigBeats = sig => { const m = /^(\d{1,2})\/(\d{1,2})$/.exec(sig || ''); return m ? +m[1] * 4 / +m[2] : 0; };
/* BPM automático, nesta ordem: o seu (digitado ou tocado), o escrito na partitura, o medido no áudio (MP3), o da base pública do Deezer */
function autoBpm(sc, dur) {
  if (sc?.tempoTxt) return { bpm: sc.tempoTxt, src: 'partitura' };
  let b = 0, src = '';
  if (curTab === 'file' && audioTempo?.url === fUrl && audioTempo.bpm) { b = audioTempo.bpm; src = 'áudio'; }
  else if (curTab !== 'file') { const n = netTempo.get(metaKey()); if (n) { b = n; src = 'Deezer'; } }
  if (!b) return null;
  /* metade ou dobro? fica com o que bate com a duração da música e o número de compassos tocados */
  const beats = sigBeats(S.sig || sc?.sigAuto || '') || 4, K = sc?.order.length;
  if (dur > 30000 && K) {
    /* só corrige quando a diferença é claramente de 2× (partitura sem todas as repetições escritas daria outra proporção) */
    const r = Math.log2(b / (K * beats * 60000 / dur));
    if (Math.abs(r - 1) < 0.2) b /= 2; else if (Math.abs(r + 1) < 0.2) b *= 2;
  }
  return { bpm: Math.round(b), src };
}
function tempoNow(sc, dur = cur().dur()) {
  const a = +S.bpm ? null : autoBpm(sc, dur), bpm = +S.bpm || a?.bpm || 0;
  let sig = S.sig || sc?.sigAuto || '', sigSrc = S.sig ? 'sua' : sc?.sigSrc || '';
  /* sem fórmula escrita: com um andamento confiável (o seu ou o da partitura), a duração da música mostra se são 2, 3 ou 4 tempos */
  if (!sig && bpm && dur > 30000 && sc?.order.length && (+S.bpm || a?.src === 'partitura')) {
    const est = bpm * dur / 60000 / sc.order.length;
    const c = [2, 3, 4].reduce((x, y) => Math.abs(Math.log(y / est)) < Math.abs(Math.log(x / est)) ? y : x);
    if (Math.abs(Math.log(c / est)) < 0.22) { sig = c + '/4'; sigSrc = 'duração'; }
  }
  sig ||= '4/4';
  const beats = sigBeats(sig);
  if (!(bpm >= 20 && bpm <= 400) || !beats) return null;
  return { bpm, sig, sigSrc, beats, D: beats * 60000 / bpm, auto: a?.src || '', t0: curTab === 'file' && audioTempo?.url === fUrl ? audioTempo.t0 || 0 : 0 };
}
function tempoUi() {
  const sc = S && isScore();
  $('tempo').hidden = !sc;
  if (!sc) return;
  if (document.activeElement !== $('bpmIn')) $('bpmIn').value = S.bpm || '';
  const tp = tempoNow(sc), a = !S.bpm && tp?.auto;
  $('bpmIn').placeholder = a ? String(tp.bpm) : 'BPM';
  $('bpmIn').title = a ? `BPM automático (${tp.auto}): ${tp.bpm}. Digite outro valor para trocar.` : 'Andamento da música em batidas por minuto. Define a velocidade do quadro verde.';
  $('bpmUnit').textContent = a ? 'BPM auto' : 'BPM';
  const sa = sc.sigAuto || (tp?.sigSrc === 'duração' ? tp.sig : '');
  $('sigIn').options[0].textContent = 'Auto' + (sa ? ' (' + sa + ')' : ' (4/4)');
  $('sigIn').value = S.sig || '';
}
function setBpm(v) {
  if (!S) return;
  v = Math.round(+v * 10) / 10;
  S.bpm = v >= 20 && v <= 400 ? v : 0;
  store.set('ce_bpm:' + S.name, S.bpm ? String(S.bpm) : null);
  follow = now() + 1500; tempoUi(); infoUi();
}
$('bpmIn').onchange = () => setBpm($('bpmIn').value);
$('bpmIn').onkeydown = e => { if (e.key === 'Enter') $('bpmIn').blur(); };
$('bpmDown').onclick = () => setBpm((S?.bpm || +$('bpmIn').placeholder || 100) - 1);
$('bpmUp').onclick = () => setBpm((S?.bpm || +$('bpmIn').placeholder || 100) + 1);
$('sigIn').onchange = () => { if (!S) return; S.sig = $('sigIn').value; store.set('ce_sig:' + S.name, S.sig || null); tempoUi(); infoUi(); };
/* "toque o tempo": 4 toques ou mais dão o BPM */
let taps = [];
$('tapBtn').onclick = () => {
  const t = now();
  taps = taps.filter(x => t - x < 2500).concat(t);
  if (taps.length >= 3) { const d = (taps.at(-1) - taps[0]) / (taps.length - 1); setBpm(Math.round(60000 / d)); }
  $('tapBtn').textContent = 'Toque ' + taps.length;
  clearTimeout($('tapBtn')._t); $('tapBtn')._t = setTimeout(() => { $('tapBtn').textContent = 'Toque'; }, 2500);
};
function scoreMap(dur) {
  const sc = scoreModel(), tempo = tempoNow(sc, dur), key = S.tok + '|' + S.ver + '|' + Math.round(dur) + '|' + (tempo?.D || 0) + '|' + (tempo?.t0 || 0);
  if (scCache.key === key) return scCache;
  const K = sc.order.length, W = [], D = tempo?.D, t0 = tempo?.t0 || 0;
  const guess = t => {
    if (D) { const l = W.filter(w => w.t <= t).at(-1); return l ? l.k + (t - l.t) / D : Math.max(0, t - t0) / D; }
    if (!W.length) return t / dur * K;
    const l = W.at(-1);
    return l.k + (t - l.t) * slope();
  };
  const slope = () => {
    if (W.length >= 2) { const a = W[0], b = W.at(-1); if (b.t > a.t && b.k > a.k) return (b.k - a.k) / (b.t - a.t); }
    const l = W.at(-1);
    return dur > l.t && K > l.k ? (K - l.k) / (dur - l.t) : K / dur;
  };
  for (const mk of S.marks.filter(m => m.mi != null).sort((a, b) => a.t - b.t)) {
    const occ = []; sc.order.forEach((mi, k) => { if (sc.M[mi].id === mk.mi) occ.push(k); });
    if (!occ.length) continue;
    const kb = guess(mk.t), k = occ.reduce((a, b) => Math.abs(b - kb) < Math.abs(a - kb) ? b : a), l = W.at(-1);
    if (!l || (mk.t > l.t && k > l.k)) W.push({ t: mk.t, k });
  }
  const sl = W.length ? slope() : K / dur;
  /* com BPM: o quadro anda um compasso a cada D ms, a partir da sua marca mais recente */
  const kAt = D ? t => {
    let k;
    const l = W.filter(w => w.t <= t).at(-1);
    if (l) k = l.k + (t - l.t) / D;
    else if (W.length) k = W[0].k - (W[0].t - t) / D;
    else k = Math.max(0, t - t0) / D;
    return Math.max(0, Math.min(K - 0.001, k));
  } : t => {
    if (!W.length) return Math.min(K - 0.001, t / dur * K);
    if (t <= W[0].t) return W[0].k === 0 ? 0 : Math.max(0, W[0].k - (W[0].t - t) * sl);
    if (t >= W.at(-1).t) return Math.min(K - 0.001, W.at(-1).k + (t - W.at(-1).t) * sl);
    return lerp(W, t, 't', 'k');
  };
  scCache = { key, sc, K, W, kAt, tempo };
  return scCache;
}
/* posição de um compasso na tela, em px dentro da área das páginas */
function mRect(m) {
  const p = S.pages[m.pi].el, h = (m.fy1 - m.fy0) * p.offsetHeight;
  return { x: p.offsetLeft + m.fx0 * p.offsetWidth, w: (m.fx1 - m.fx0) * p.offsetWidth, y: p.offsetTop + m.fy0 * p.offsetHeight, h };
}

/* ---------- Roteiro das cifras com letra (sem compassos) ---------- */
function lineModel() {
  if (!S || !S.rows?.length) return null;
  if (S.lineVer === S.ver) return S.line;
  S.lineVer = S.ver; S.line = null;
  const lyr = new Set(S.lyric);
  const rows = S.rows.filter(r => r.text && r.text.trim());
  const U = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], nx = rows[i + 1];
    const isLyr = lyr.has(r);
    /* tablatura (E|---, B|---…): o bloco inteiro vira uma linha só do roteiro */
    const TAB = /^\s*[A-Ga-g][#b]?\s*\|.*-{3,}/;
    if (TAB.test(r.text)) {
      let j = i;
      while (rows[j + 1] && TAB.test(rows[j + 1].text) && Math.floor(rows[j + 1].pf) === Math.floor(r.pf)) j++;
      U.push({ pf0: r.pf, lyric: '', text: 'Tablatura (' + (j - i + 1) + ' cordas)' }); i = j; continue;
    }
    /* linha de acordes logo acima de uma linha de letra: as duas viram uma linha só do roteiro */
    if (!isLyr && nx && lyr.has(nx) && Math.floor(nx.pf) === Math.floor(r.pf) && nx.pf - r.pf < 0.035) {
      U.push({ pf0: r.pf, lyric: nx.text, text: nx.text, chords: r.text }); i++;
    } else U.push({ pf0: r.pf, lyric: isLyr ? r.text : '', text: r.text });
  }
  if (U.length < 3) return null;
  U.forEach((u, i) => {
    const nx = U[i + 1], pg = Math.floor(u.pf0);
    u.id = 'L' + i; u.pi = pg;
    u.pf1 = nx && Math.floor(nx.pf0) === pg ? Math.min(nx.pf0, u.pf0 + (u.text.startsWith('Tablatura') ? 0.2 : 0.08)) : Math.min(pg + 1, u.pf0 + 0.04);
  });
  const ed = S.ledits || {};
  for (const u of U) { const e = ed[u.id] || {}; Object.assign(u, { ignore: !!e.ignore, repStart: !!e.repStart, repEnd: !!e.repEnd, times: e.times || 2, jump: e.jump || 0, fine: !!e.fine }); }
  let start = 0;
  U.forEach((u, i) => { if (u.repStart) start = i; if (u.repEnd) { u.secStart = start; start = i + 1; } });
  const order = [], cnt = new Map(), done = new Set(), hasJump = U.some(u => u.jump && !u.ignore);
  let i = 0, steps = 0;
  while (i < U.length && steps++ < 20000) {
    const u = U[i];
    if (u.ignore) { i++; continue; }
    order.push(i);
    /* "Fim" vale depois de um pulo (como o Fine da partitura); sem nenhum pulo no roteiro, vale direto */
    if (u.fine && (done.size || !hasJump)) break;
    if (u.repEnd) {
      const c = cnt.get(i) || 1;
      if (c < u.times) { cnt.set(i, c + 1); i = u.secStart; continue; }
      cnt.delete(i);
    }
    if (u.jump && !done.has(i) && U[u.jump - 1]) { done.add(i); i = u.jump - 1; continue; }
    i++;
  }
  S.line = { U, order };
  return S.line;
}
const lineOn = () => S && !isScore() && Object.keys(S.ledits || {}).length > 0 && lineModel();
let lnCache = { key: '' };
function lineMap(dur) {
  const lm = lineModel(), key = S.tok + '|' + S.ver + '|' + Math.round(dur);
  if (lnCache.key === key) return lnCache;
  const K = lm.order.length;
  let lyr = [];
  if (S.lyrLines) {
    const rows = []; lm.order.forEach((ui, k) => { if (lm.U[ui].lyric) rows.push({ text: lm.U[ui].lyric, pf: k }); });
    lyr = alignLyrics(S.lyrLines, rows);
    if (lyr.length < 3) lyr = [];
  }
  /* suas marcas mandam; a letra sincronizada preenche o resto */
  const occ = id => { const o = []; lm.order.forEach((ui, k) => { if (lm.U[ui].id === id) o.push(k); }); return o; };
  const marks = [];
  for (const mk of S.marks.filter(m => m.li != null).sort((a, b) => a.t - b.t)) {
    const o = occ(mk.li); if (!o.length) continue;
    const base = [{ t: 0, k: 0 }, ...marks, ...lyr.map(p => ({ t: p.t, k: p.pf })), { t: dur, k: K }].sort((a, b) => a.t - b.t);
    const kb = lerp(base, mk.t, 't', 'k');
    marks.push({ t: mk.t, k: o.reduce((a, b) => Math.abs(b - kb) < Math.abs(a - kb) ? b : a), u: 1 });
  }
  const all = [...marks, ...lyr.map(p => ({ t: p.t, k: p.pf }))].sort((a, b) => a.t - b.t || (b.u || 0) - (a.u || 0));
  const pts = [{ t: 0, k: 0 }];
  for (const p of all) {
    const l = pts.at(-1);
    if (p.t > l.t && p.k >= l.k && p.t < dur) pts.push(p);
    else if (p.u && !l.u) { pts.pop(); const l2 = pts.at(-1); if (p.t > l2.t && p.k >= l2.k) pts.push(p); }
  }
  if (dur > pts.at(-1).t && K > pts.at(-1).k) pts.push({ t: dur, k: K });
  lnCache = { key, lm, K, pts, lyr: lyr.length, kAt: t => Math.max(0, Math.min(K - 0.001, lerp(pts, t, 't', 'k'))) };
  return lnCache;
}
function uRect(u) {
  const p = S.pages[u.pi].el;
  return { x: p.offsetLeft + p.offsetWidth * 0.03, w: p.offsetWidth * 0.94, y: pxOf(u.pf0), h: Math.max(14, pxOf(u.pf1) - pxOf(u.pf0)) };
}
function lineOrderText(lm) {
  const out = []; let a = null, b = null;
  for (const i of lm.order) { if (a !== null && i === b + 1) { b = i; continue; } if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1)); a = b = i; }
  if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1));
  return out.join(', ');
}
function drawLineEditor(lm) {
  const played = new Set(lm.order);
  lm.U.forEach((u, i) => {
    const r = uRect(u), b = document.createElement('button');
    b.className = 'mnum lnum' + (u.ignore ? ' off ign' : played.has(i) ? '' : ' off') + (popId === u.id ? ' sel' : '');
    b.dataset.id = u.id;
    b.style.cssText = `left:${r.x}px;top:${r.y - 2}px;width:${r.w}px;height:${r.h}px`;
    const tags = [];
    if (u.ignore) tags.push('ignorada');
    if (u.repStart) tags.push('𝄆 início');
    if (u.repEnd) tags.push('𝄇 fim ' + u.times + 'x');
    if (u.jump) tags.push('→ linha ' + u.jump);
    if (u.fine) tags.push('Fim');
    b.innerHTML = `${tags.length ? '<em>' + esc(tags.join(' · ')) + '</em>' : ''}<span>linha ${i + 1}</span>`;
    b.title = 'Linha ' + (i + 1) + ': ' + u.text + '. Clique para ajustar.';
    S.box.append(b);
  });
}
function openLinePop(id) {
  const lm = lineModel(); if (!lm) return;
  const i = lm.U.findIndex(u => u.id === id); if (i < 0) return;
  const u = lm.U[i], r = uRect(u), e = S.ledits[id] || {};
  popId = id;
  const pop = document.createElement('div');
  pop.className = 'pop';
  const ck = (k, label) => `<label><input type="checkbox" data-k="${k}"${u[k] ? ' checked' : ''}> ${label}</label>`;
  pop.innerHTML = `<b>Linha ${i + 1}</b><small>${esc(u.text.slice(0, 80))}</small>
    ${ck('ignore', 'Ignorar esta linha')}
    ${ck('repStart', 'Começa a repetição aqui 𝄆')}
    ${ck('repEnd', 'Termina a repetição aqui 𝄇')}
    ${u.repEnd ? `<label class="in">Tocar o trecho <input type="number" data-k="times" min="2" max="12" value="${u.times}"> vezes</label>` : ''}
    <label class="in">Depois desta linha, pular para a linha <input type="number" data-k="jump" min="1" max="${lm.U.length}" value="${u.jump || ''}" placeholder="—"></label>
    ${ck('fine', 'Fim da música aqui (depois do pulo)')}
    <div class="acts"><button type="button" data-a="reset">Voltar ao normal</button><button type="button" data-a="close">Fechar</button></div>`;
  const w = 300, x = Math.min(Math.max(8, r.x + 30), S.box.clientWidth - w - 8);
  pop.style.cssText = `left:${x}px;top:${r.y + r.h + 4}px;width:${w}px`;
  S.box.append(pop);
  drawMarks();
  const save = () => { for (const k of Object.keys(S.ledits)) if (!Object.keys(S.ledits[k]).length) delete S.ledits[k]; store.set('ce_lscore:' + S.name, Object.keys(S.ledits).length ? JSON.stringify(S.ledits) : null); S.ver++; setTimeout(infoUi); };
  /* cada quadro trata uma mudança só (ao ser refeito, o campo perde o foco e dispararia de novo) */
  const set = (k, v) => { if (pop._done) return; pop._done = true; const o = (S.ledits[id] ||= {}); if (v === false || v === 0 || v === '') delete o[k]; else o[k] = v; save(); openPop(id); };
  pop.addEventListener('change', ev => {
    const k = ev.target.dataset.k; if (!k) return;
    if (k === 'times') set(k, Math.max(2, Math.min(12, +ev.target.value || 2)));
    else if (k === 'jump') { const n = parseInt(ev.target.value) || 0; set(k, n >= 1 && n <= lm.U.length && n !== i + 1 ? n : 0); }
    else set(k, ev.target.checked);
  });
  pop.addEventListener('click', ev => {
    const a = ev.target.closest('button[data-a]')?.dataset.a; if (!a) return;
    if (a === 'close') { closePop(); drawMarks(); return; }
    if (a === 'reset') { delete S.ledits[id]; save(); openPop(id); }
  });
}

/* ---------- Marcas de correção ---------- */
function loadMarks(name) { try { return JSON.parse(store.get('ce_marks:' + name) || '[]'); } catch { return []; } }
function saveMarks() { store.set('ce_marks:' + S.name, S.marks.length ? JSON.stringify(S.marks) : null); S.ver++; drawMarks(); }
function loadEdits(name) { try { return JSON.parse(store.get('ce_score:' + name) || '{}'); } catch { return {}; } }
function saveEdits() {
  for (const k of Object.keys(S.edits)) if (!Object.keys(S.edits[k]).length) delete S.edits[k];
  store.set('ce_score:' + S.name, Object.keys(S.edits).length ? JSON.stringify(S.edits) : null);
  S.ver++; drawMarks();
}
function drawMarks() {
  if (!S) return;
  S.box.querySelectorAll('.mk,.mnum').forEach(x => x.remove());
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
      top = r.y + r.h / 2; left = r.x - 40 + (n - 1) * 46;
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
function setMarking(v) {
  marking = v;
  if (v && editing) setEditing(false);
  $('markBtn').setAttribute('aria-pressed', v);
  S?.el.classList.toggle('marking', v);
  infoUi();
}
let editing = false, popId = null;
function setEditing(v) {
  if (v && rot) { flash('Desgire a página para ver o roteiro.'); return; }
  editing = v;
  if (v && marking) setMarking(false);
  $('roteiro').setAttribute('aria-pressed', v);
  if (!v) closePop();
  drawMarks(); infoUi();
}
function closePop() { popId = null; const el = S?.box.querySelector('.pop'); if (el) try { el.remove(); } catch {} }
function openPop(id) {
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
    <div class="acts"><button type="button" data-a="close">Fechar</button></div>` : `<b>Compasso ${i + 1}</b>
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
    <div class="acts"><button type="button" data-a="merge">Juntar com o próximo</button><button type="button" data-a="split">Dividir em dois</button><button type="button" data-a="reset">Voltar ao automático</button><button type="button" data-a="close">Fechar</button></div>`;
  const w = 290, x = Math.min(Math.max(8, r.x), S.box.clientWidth - w - 8);
  pop.style.cssText = `left:${x}px;top:${r.y + r.h * 1.5}px;width:${w}px`;
  S.box.append(pop);
  drawMarks();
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
$('roteiro').onclick = () => setEditing(!editing);
$('markBtn').onclick = () => setMarking(!marking);
$('marksClr').onclick = () => { if (S) { S.marks = []; saveMarks(); } };
$('scrollOn').setAttribute('aria-pressed', scrollOn);
$('scrollOn').onclick = () => { scrollOn = !scrollOn; store.set('ce_scroll', scrollOn ? '1' : '0'); $('scrollOn').setAttribute('aria-pressed', scrollOn); holdUntil = 0; follow = now() + 1500; infoUi(); };
/* atalhos do player (YouTube, Spotify Premium e Áudio MP3): valem depois de clicar na coluna da música.
   Espaço = tocar/pausar, ← → = 10 s, ↑ ↓ = volume 5%. Clicou na cifra ou em outra aba? Espaço e setas voltam a rolar a cifra.
   Em campo de texto as teclas são do campo; num controle deslizante (velocidade) as setas continuam movendo o controle. */
let keyArea = '';
document.addEventListener('pointerdown', e => { keyArea = e.target.closest?.('.music, .zbar') ? 'music' : 'other'; }, true);
const keyTyping = t => !!t.closest?.('textarea,select,[contenteditable]:not([contenteditable="false"]),input:not([type=range],[type=checkbox],[type=radio],[type=button],[type=submit],[type=file])');
const keyOn = e => keyArea === 'music' && (curTab === 'prem' || curTab === 'file' || curTab === 'yt') && !e.metaKey && !e.ctrlKey && !e.altKey && !keyTyping(e.target);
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
$('fPlay').onclick = () => { if (!au.src) { flash('Escolha um arquivo de áudio primeiro.'); return; } au.paused || au.ended ? au.play().catch(() => {}) : au.pause(); };
$('fTrack').onclick = e => { const d = au.duration; if (!isFinite(d) || !d) return; const r = e.currentTarget.getBoundingClientRect(); au.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d; };
fBarUi();
document.addEventListener('keydown', e => {
  if (!keyOn(e)) return;
  const k = e.key, vert = k === 'ArrowUp' || k === 'ArrowDown';
  if (k !== ' ' && k !== 'ArrowRight' && k !== 'ArrowLeft' && !vert) return;
  if (k !== ' ' && e.target.matches?.('input[type=range]') && e.target.id !== 'pVol') return;
  e.preventDefault(); e.stopPropagation();
  if (k === ' ' && e.repeat) return;
  if (curTab === 'yt') {
    if (vert) {
      /* parte do volume atual do vídeo (pode ter sido mudado no controle do próprio YouTube) */
      const base = yReady ? (yP.isMuted() ? 0 : yP.getVolume()) : yMuted ? 0 : yVol;
      yVolSet(base + (k === 'ArrowUp' ? 5 : -5), false);
      flash('Volume do YouTube: ' + yVol + '%');
    }
    else if (k === ' ') yToggle();
    else ySeek(yPosNow() + (k === 'ArrowRight' ? 10000 : -10000));
  } else if (curTab === 'prem') {
    if (vert) volSet((volMuted ? 0 : vol) + (k === 'ArrowUp' ? 5 : -5), false);
    else $(k === ' ' ? 'pPlay' : k === 'ArrowRight' ? 'pFwd' : 'pBack').click();
  } else {
    if (vert) auVol(k === 'ArrowUp' ? 0.05 : -0.05);
    else if (!au.src) flash('Escolha um arquivo de áudio primeiro.');
    else if (k === ' ') au.paused || au.ended ? au.play().catch(() => {}) : au.pause();
    else au.currentTime = Math.max(0, Math.min(isFinite(au.duration) ? au.duration : Infinity, au.currentTime + (k === 'ArrowRight' ? 10 : -10)));
  }
}, true);
document.addEventListener('keyup', e => { if (e.key === ' ' && keyOn(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
/* ---------- Modo estudo: só a cifra na tela, com um menu flutuante ---------- */
/* entra sozinho quando a música começa a tocar (qualquer aba); "Sair" ou Esc volta. Depois de sair, não volta sozinho na mesma cifra. */
let zOn = false, zSkip = '', zWas = false, zHome = null, zIdle = 0;
function zSet(on, byUser) {
  on = !!on && !!S;
  if (on === zOn) return;
  zOn = on;
  const tg = $('toggles');
  if (on) { zHome = [tg.parentNode, tg.nextSibling]; $('zTg').append(tg); }
  else if (zHome) { zHome[0].insertBefore(tg, zHome[1]); zHome = null; }
  document.documentElement.classList.toggle('estudo', on);
  $('zbar').hidden = !on;
  $('zBtn').setAttribute('aria-pressed', on);
  if (!on && byUser && S) zSkip = S.name;
  if (on) { zMin(matchMedia('(max-width:820px)').matches); zSize(); zWake(); if (matchMedia('(max-width:820px)').matches) document.querySelector('.score').scrollIntoView({ block: 'start' }); }
}
function zMin(v) { $('zbar').classList.toggle('min', v); $('zMore').setAttribute('aria-expanded', !v); zSize(); }
$('zMore').onclick = () => zMin(!$('zbar').classList.contains('min'));
function zSize() { if (zOn) document.documentElement.style.setProperty('--zh', $('zbar').offsetHeight + 20 + 'px'); }
function zWake() { $('zbar').classList.remove('idle'); clearTimeout(zIdle); zIdle = setTimeout(() => $('zbar').classList.add('idle'), 3000); }
new ResizeObserver(zSize).observe($('zbar'));
$('zbar').addEventListener('pointermove', zWake);
$('zBtn').onclick = () => { zSkip = ''; zSet(!zOn, true); };
$('zHead').onclick = () => { zSkip = ''; zSet(true, true); };
$('zExit').onclick = () => zSet(false, true);
$('zIn').onclick = () => $('zoomIn').click();
$('zOut').onclick = () => $('zoomOut').click();
$('zPlay').onclick = () => {
  if (curTab === 'yt') yToggle();
  else if (curTab === 'prem') $('pPlay').click();
  else if (curTab === 'link') { if (eCtl) eCtl.togglePlay(); else flash('Cole o link da música no Spotify primeiro.'); }
  else if (!au.src) flash('Escolha um arquivo de áudio primeiro.');
  else au.paused || au.ended ? au.play().catch(() => {}) : au.pause();
};
let zPlayIc = '';
setInterval(() => {
  const ready = !!S && S.pages.length > 0, p = ready && cur().playing();
  if (p && !zWas && !zOn && zSkip !== S.name) zSet(true);
  zWas = p;
  if (zOn && !S) zSet(false);
  const ic = p ? 'pause' : 'play';
  if (ic !== zPlayIc) { zPlayIc = ic; $('zPlay').innerHTML = p ? PAUSE : PLAY; $('zPlay').setAttribute('aria-label', p ? 'Pausar' : 'Tocar'); }
}, 250);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (popId) { closePop(); drawMarks(); } else if (marking) setMarking(false); else if (editing) setEditing(false); else if (zOn && !keyTyping(e.target)) zSet(false, true); } });

let holdUntil = 0, follow = 0, lastPos = 0, infoMsg = '', infoMsgUntil = 0;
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
function bindSheet(el) {
  const hold = () => { if (cur().playing()) holdUntil = now() + 3000; };
  el.addEventListener('wheel', hold, { passive: true });
  el.addEventListener('touchmove', hold, { passive: true });
  el.addEventListener('keydown', e => { if (/^(Arrow|Page|Home|End| )/.test(e.key)) hold(); });
  el.addEventListener('pointerdown', e => { if (e.target === el) hold(); });
  el.addEventListener('click', e => {
    if (e.target.closest('.pop')) return;
    const mk = e.target.closest('.mk');
    if (mk) { S.marks.splice(+mk.dataset.i, 1); saveMarks(); return; }
    const mn = e.target.closest('.mnum');
    if (mn) { if (popId === mn.dataset.id) { closePop(); drawMarks(); } else openPop(mn.dataset.id); return; }
    if (!marking) return;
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
      S.marks = S.marks.filter(x => x.mi == null || (Math.abs(x.t - t) > 1500 && !kOf(x).every(j => (x.t < t && j >= k) || (x.t > t && j <= k))));
      S.marks.push({ t: Math.round(t), mi: m.id });
      S.marks.sort((a, b) => a.t - b.t);
      saveMarks();
      holdUntil = 0; follow = now() + 1500;
      flash('Marca salva: compasso ' + (sc.M.indexOf(m) + 1) + ' em ' + fmt(t) + '. Marque outro mais adiante para acertar o andamento.');
      return;
    }
    const pg = e.target.closest('.pg'); if (!pg) return;
    const i = S.pages.findIndex(p => p.el === pg), r = pg.getBoundingClientRect();
    const pf = i + Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    if (lineOn()) {
      const lm = lineModel();
      const u = lm.U.filter(x => !x.ignore && x.pf0 <= pf + 0.004).at(-1) || lm.U.find(x => !x.ignore);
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
function flash(t) { infoMsg = t; infoMsgUntil = now() + 5000; infoUi(); }
/* ajuda no canto: o × fecha. A ajuda fixa fica fechada (lembrado) até o "?"; as instruções de Roteiro/Marcar
   fecham até sair do modo; avisos curtos (flash) aparecem sempre. */
let helpOff = store.get('ce_help') === 'off', modeX = '', infoKind = '';
function infoUi() {
  if (!S) return;
  let t, k = 'help';
  const sc = isScore();
  if (editing && (sc || lineModel())) k = 'edit'; else if (marking) k = 'mark';
  if (modeX && modeX !== k) modeX = '';
  infoKind = k;
  if (now() < infoMsgUntil) t = infoMsg;
  else if (editing && !sc && lineModel()) { const lm = lineModel(); t = `Roteiro da letra: clique numa linha para marcar início e fim de repetição, quantas vezes repete, ou um pulo para outra linha. Ordem tocada (${lm.order.length} linhas): ${lineOrderText(lm)}`; }
  else if (editing && sc) t = `Roteiro: clique num compasso para ajustar ritornelo, casa, D.S., Coda… Ordem tocada (${sc.order.length} compassos): ${orderText(sc)}`;
  else if (marking) t = sc ? 'Com a música tocando, clique no compasso que está tocando agora. Melhor: marque o 1º compasso quando a música entrar e outro perto do fim.' : 'Com a música tocando, clique na linha da cifra que está tocando agora.';
  else if (rot) t = 'Página girada: a rolagem automática fica pausada até voltar a posição normal.';
  else if (!scrollOn) t = 'Rolagem automática desligada.';
  else if (!cur().dur()) t = 'Toque a música para a cifra rolar junto.';
  else if (sc) {
    const nm = S.marks.filter(m => m.mi != null).length, reps = sc.order.length - new Set(sc.order).size;
    const tp = tempoNow(sc);
    t = `Partitura: ${sc.M.length} compassos, ${sc.order.length} tocados${reps ? ' com as repetições' : ''}. ` +
      (tp ? `Andamento ${tp.bpm} BPM${tp.auto ? ' (automático, ' + tp.auto + ')' : ''} em ${tp.sig}${tp.sigSrc && tp.sigSrc !== 'sua' ? ' (lido ' + (tp.sigSrc === 'duração' ? 'pela duração' : 'na partitura') + ')' : ''}: cada compasso dura ${(tp.D / 1000).toFixed(2).replace('.', ',')} s. ` : 'Digite o BPM da música para o quadro andar no tempo certo. ') +
      (nm ? `${nm} marca${nm > 1 ? 's' : ''} sua${nm > 1 ? 's' : ''}.` : 'Para acertar o andamento, ligue “Marcar” e clique no 1º compasso quando a música entrar.') +
      ' Confira a ordem em “Roteiro”.';
  } else if (lineOn()) {
    const ln = lineMap(cur().dur()), nm = S.marks.filter(m => m.li != null).length;
    t = `Seguindo o seu roteiro (${ln.K} linhas na ordem)` + (ln.lyr ? `, com a letra sincronizada (${ln.lyr} linhas).` : '. Sem letra sincronizada: use “Marcar” para acertar o tempo.');
    if (nm) t += ` ${nm} marca${nm > 1 ? 's' : ''} sua${nm > 1 ? 's' : ''}.`;
  } else {
    const mp = timeMap(cur().dur()), nm = S.marks.filter(m => m.pf != null).length;
    t = mp.kind === 'letra' ? `Seguindo a letra (${S.lyr.length} linhas sincronizadas).` : 'Rolando no ritmo da duração da música. Se adiantar ou atrasar, use “Marcar”.';
    if (mp.kind !== 'letra' && S.lyrState === 'busca') t = 'Procurando a letra sincronizada… ' + t;
    if (mp.kind !== 'letra' && S.lyrState === 'nao-casou') t = 'A letra encontrada não bateu com esta cifra. ' + t;
    if (nm) t += ` ${nm} marca${nm > 1 ? 's' : ''} sua${nm > 1 ? 's' : ''}.`;
  }
  if (!editing && !marking && now() >= infoMsgUntil && now() < holdUntil) t = 'Você rolou a cifra. A rolagem automática volta em instantes.';
  const vis = now() < infoMsgUntil || (k === 'help' ? !helpOff : modeX !== k);
  if (!vis) t = '';
  $('helpBtn').hidden = vis;
  if ($('syncInfo').textContent !== t) $('syncInfo').textContent = t;
}
$('statusX').onclick = () => {
  infoMsgUntil = 0;
  if (infoKind === 'help') { helpOff = true; store.set('ce_help', 'off'); } else modeX = infoKind;
  infoUi();
};
$('helpBtn').onclick = () => { helpOff = false; modeX = ''; store.set('ce_help', null); infoUi(); };
setInterval(() => { lyrCheck(); infoUi(); }, 1000);

let lastScoreSig = '';
function frame() {
  requestAnimationFrame(frame);
  if (!S || !S.pages.length) return;
  const s = cur(), dur = s.dur(), sc = isScore();
  if (sc && sc !== S.lastSc) { S.lastSc = sc; drawMarks(); }
  /* cifra com letra: o botão Roteiro aparece assim que as linhas do PDF são lidas */
  if (!sc) { const lm = lineModel(); if (!!lm !== !$('roteiro').hidden || (lm && editing && lm !== S.lastLm)) { S.lastLm = lm; drawMarks(); } }
  if (!dur || rot) { S.cursor.hidden = true; S.mbox.hidden = true; return; }
  const pos = s.pos(), playing = s.playing(), t = now();
  let y;
  if (sc) {
    const sm = scoreMap(dur), k = sm.kAt(pos), n = Math.max(0, Math.min(sm.K - 1, Math.floor(k))), m = sc.M[sc.order[n]], r = mRect(m);
    S.cursor.hidden = true;
    S.mbox.hidden = !scrollOn;
    const sig = m.id + '|' + Math.round(r.x) + '|' + Math.round(r.y) + '|' + Math.round(r.w);
    if (sig !== lastScoreSig) { lastScoreSig = sig; S.mbox.style.cssText = `left:${r.x}px;top:${r.y - r.h * 0.6}px;width:${r.w}px;height:${r.h * 1.9}px`; }
    S.mbar.style.left = Math.max(0, Math.min(1, k - n)) * 100 + '%';
    y = r.y - r.h * 1.2;
  } else {
    let pf;
    if (lineOn()) {
      const ln = lineMap(dur), k = ln.kAt(pos), n = Math.floor(k), u = ln.lm.U[ln.lm.order[n]];
      pf = u.pf0 + (k - n) * (u.pf1 - u.pf0);
    } else pf = lerp(timeMap(dur).pts, pos, 't', 'pf');
    y = pxOf(pf);
    S.mbox.hidden = true;
    S.cursor.hidden = !scrollOn;
    S.cursor.style.top = y + 'px';
  }
  if (Math.abs(pos - lastPos) > 1500) follow = t + 1500;
  lastPos = pos;
  if (!scrollOn || editing || t < holdUntil || (!playing && t > follow)) return;
  const el = S.el, target = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, S.box.offsetTop + y - el.clientHeight * 0.3));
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
  $('wsPrem').classList.toggle('on', v === 'sim');
  $('wsYt').classList.toggle('on', v === 'nao'); $('wsFile').classList.toggle('on', v === 'nao');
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
$('welcome').addEventListener('close', () => store.set('ce_welcome', '1'));
$('wDemo').onclick = demoOpen;
$('dropDemo').onclick = $('pickDemo').onclick = () => { $('wDemo').click(); };
$('pickHelp').onclick = welcomeOpen;
$('wFile').onclick = () => { welcomeClose(); $('pdfInput').click(); };
$('wDir').onclick = () => { welcomeClose(); $('dirInput').click(); };
$('wDrive').onclick = () => { welcomeClose(); driveStart(); };

/* volta do login do Spotify */
(async () => {
  const q = new URLSearchParams(location.search);
  if (q.get('error')) { tab('prem'); $('premMsg').textContent = 'Login cancelado: ' + q.get('error'); history.replaceState(null, '', REDIRECT); return; }
  if (q.get('code')) {
    tab('prem');
    try { await tokenReq({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT, code_verifier: sessionStorage.getItem('ce_ver') || '' }); }
    catch (err) { $('premMsg').textContent = err.message; }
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
})();
