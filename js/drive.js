// Google Drive: login (Google Identity Services), escolher pasta, listar cifras (PDF e tabs) e baixar o arquivo.
import { $, store, esc } from './util.js';
import { avisarErro } from './erros.js';
import { isCifra, tipoDe } from './nomes.js';
import { openPdf, curPath, setCurPath, side, treeSave, buildTree } from './app.js';

/* ---------- Google Drive ---------- */
/* ID público do app no Google (não é segredo): quem abre o site só faz login; quem quiser usa o seu em "Usar meu próprio…" */
const APP_GOOGLE_CID = '834111918121-289bhonos52r3socd4h1t5ai22utk6o1.apps.googleusercontent.com';
const gCid = () => store.get('ce_gcid') || APP_GOOGLE_CID;
const GD_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const FOLDER = 'application/vnd.google-apps.folder', SHORTCUT = 'application/vnd.google-apps.shortcut';
export let gTok = null, gExp = 0, gClient = null, gWait = null;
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
  /* sem filtro de tipo na busca: o Drive não conhece o tipo das tabs (.gp, .gp5, .musicxml…), então elas são
     separadas aqui pelo nome, junto com os PDFs (os Documentos do Google e outros arquivos ficam de fora) */
  const files = await gList(`'${qs(id)}' in parents and trashed = false`);
  for (const f of files) {
    if (f.mimeType === FOLDER) continue;
    const pdf = f.mimeType === 'application/pdf', name = pdf && !/\.pdf$/i.test(f.name) ? f.name + '.pdf' : f.name;
    /* a barra no nome ("AC/DC") viraria uma pasta na árvore */
    if (pdf || isCifra({ name })) out.push({ path: path + '/' + f.name.replace(/\//g, '-'), file: { name, type: tipoDe(name) }, drive: f.id });
  }
  for (const f of files) if (f.mimeType === FOLDER) await driveWalk(f.id, path + '/' + f.name.replace(/\//g, '-'), out, seen);
}
export let gFolder = null;
export const setGFolder = v => { gFolder = v; };
export function driveSrc(f) { $('driveSrc').hidden = !f; }
async function driveLoad(folder) {
  side(true);
  $('tree').innerHTML = '<p class="empty">Lendo a pasta no Google Drive…</p>';
  try {
    const out = [];
    await driveWalk(folder.id, folder.name.replace(/\//g, '-'), out);
    gFolder = folder; store.set('ce_gdir', JSON.stringify(folder));
    driveSrc(folder);
    setCurPath(null);
    buildTree(out);
    treeSave();
    if (!out.length) $('dirName').textContent = folder.name + ' · nenhuma cifra';
  } catch (err) {
    avisarErro('drive-listar', err);
    $('dirName').textContent = 'Google Drive';
    $('tree').innerHTML = '<p class="empty">' + esc(err.message) + '</p>';
    driveSrc(gFolder);
  }
}
export async function driveOpen(it) {
  $('pdfName').textContent = 'Baixando ' + it.file.name + '…';
  try {
    await gToken();
    const blob = await gApi('files/' + encodeURIComponent(it.drive), { alt: 'media', supportsAllDrives: true }, true);
    it.file = new File([blob], it.file.name, { type: tipoDe(it.file.name) });
    if (it.path === curPath) openPdf(it.file);
  } catch (err) { avisarErro('drive-baixar', err); $('pdfName').textContent = err.message; }
}

/* janela de configuração */
function setupOpen(msg) {
  $('gdCid').value = store.get('ce_gcid') || '';
  $('gdSetupErr').textContent = msg || (location.protocol === 'file:' ? 'Atenção: abra o app pelo endereço http://127.0.0.1:8888/, não pelo arquivo direto.' : '');
  $('gdSetup').showModal();
}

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
    $('gdUse').disabled = false; /* "Compartilhados comigo" deixa o botão desligado */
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
  } catch (err) { avisarErro('drive-pastas', err); $('gdList').innerHTML = ''; $('gdPickErr').textContent = err.message; }
}
export function driveStart() {
  if (location.protocol === 'file:') return setupOpen();
  if (!gCid()) return setupOpen();
  pickerOpen();
}


/* comandos que rodavam ao carregar a página: o app.js chama no mesmo ponto de antes */
export function iniciarDrive() {
  try { const t = JSON.parse(sessionStorage.getItem('ce_gtok') || 'null'); if (t && t.exp > Date.now() + 60e3) { gTok = t.tok; gExp = t.exp; } } catch {}
  $('gdOrigin').textContent = location.origin;
  if (gCid()) gisLoad().then(gisInit).catch(() => {});
  try { gFolder = JSON.parse(store.get('ce_gdir') || 'null'); } catch {}
  $('driveReload').onclick = () => { if (gFolder) gToken().then(() => driveLoad(gFolder), err => { $('dirName').textContent = err.message; }); };
  $('driveOther').onclick = () => driveStart();
  $('gdSave').onclick = e => {
    const v = $('gdCid').value.trim();
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) { e.preventDefault(); $('gdSetupErr').textContent = 'Isso não parece um ID do cliente do Google. Ele termina em .apps.googleusercontent.com'; return; }
    if (v !== gCid()) { gForget(); gClient = null; }
    store.set('ce_gcid', v);
    gisLoad().then(gisInit).then(() => { $('gdSetupErr').textContent = ''; }).catch(err => { $('gdSetupErr').textContent = err.message; });
  };
  /* o login precisa de um clique: depois de salvar, a janela de pasta mostra o botão Conectar */
  $('gdSetup').onclose = () => { if ($('gdSetup').returnValue === 'ok' && gCid()) pickerOpen(); };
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
  $('pickDrive').onclick = () => driveStart();
}
