// Tablaturas e partituras digitais (Guitar Pro 3 a 8 e MusicXML): o alphaTab desenha a tab e a partitura
// no lugar do PDF, com o cursor andando nas notas, a escolha da faixa e o som do próprio arquivo.
// Quem decide abrir é o openPdf() do app.js (pelo nome do arquivo, ver isTab em nomes.js).
import { $, esc, fmt, PLAY, PAUSE } from './util.js';
import { semExt } from './nomes.js';
import { lembrar, guardar } from './memoria.js';

/* Versão fixa no endereço: o conteúdo nunca muda, então o service worker guarda esses arquivos para usar
   sem internet (ver sw.js). Os testes trocam este endereço pelo pacote npm de mesma versão (fixtures.mjs). */
export const AT_URL = 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.9.0/dist/';
let carregando = null;
function alphaTab() {
  return carregando ||= new Promise((ok, no) => {
    if (window.alphaTab) { ok(window.alphaTab); return; }
    const s = document.createElement('script');
    s.src = AT_URL + 'alphaTab.min.js';
    s.onload = () => ok(window.alphaTab);
    s.onerror = () => { carregando = null; s.remove(); no(new Error('Não foi possível carregar o leitor de tablaturas. Verifique a internet.')); };
    document.head.append(s);
  });
}

/* T = a tab aberta ({ name, file, api, score, el }), ou null. Fica separada do S (o PDF aberto) porque nada do
   que lê o PDF (páginas, pautas, marcas, Roteiro) vale aqui: o próprio arquivo já diz notas, compassos e tempo. */
export let T = null;
const ZOOMS = [50, 60, 75, 90, 100, 110, 125, 150, 175, 200];
let zoom = 100;

/* tok/atual: o mesmo openTok do app.js; se outra cifra for aberta no meio do carregamento, esta desiste */
export async function abrirTab(file, tok, atual) {
  fecharTab();
  const v = $('view');
  v.innerHTML = '<div class="drop"><b>Abrindo a tablatura…</b><span>' + esc(file.name) + '</span></div>';
  let at, score;
  try {
    const [lib, buf] = await Promise.all([alphaTab(), file.arrayBuffer()]);
    at = lib;
    if (!atual(tok)) return;
    /* lê o arquivo antes de criar o desenho: assim um arquivo estragado vira uma mensagem clara */
    score = at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buf), new at.Settings());
  } catch (err) {
    if (atual(tok)) v.innerHTML = '<div class="drop"><b>Não deu para abrir a tablatura</b><span>' + esc(lerErro(err)) + '</span></div>';
    return;
  }
  if (!atual(tok)) return;

  /* ajustes guardados desta tab (memória por cifra): faixa e zoom */
  const mem = lembrar(file.name);
  zoom = ZOOMS.includes(+mem.zoom) ? +mem.zoom : 100;
  let faixa = score.tracks.findIndex(t => t.name === mem.faixa?.nome);
  if (faixa < 0) faixa = mem.faixa?.i < score.tracks.length ? mem.faixa.i : 0;

  const el = document.createElement('div'); el.className = 'tabsheet'; el.tabIndex = 0;
  el.setAttribute('aria-label', 'Tablatura: ' + file.name);
  const box = document.createElement('div'); box.className = 'at';
  el.append(box); v.innerHTML = ''; v.append(el);

  const api = new at.AlphaTabApi(box, {
    core: { scriptFile: AT_URL + 'alphaTab.min.js', fontDirectory: AT_URL + 'font/' },
    display: { scale: zoom / 100 },
    player: {
      playerMode: at.PlayerMode.EnabledSynthesizer,
      soundFont: AT_URL + 'soundfont/sonivox.sf2',
      scrollElement: el,
      enableCursor: true, enableAnimatedBeatCursor: true, enableElementHighlighting: true, enableSeekToClick: true
    }
  });
  T = { name: file.name, file, api, score, el, faixa };
  const t = T;
  api.error.on(err => { if (T === t) $('tabTime').textContent = lerErro(err); });
  api.renderFinished.on(() => { if (T === t) el.dataset.pronto = '1'; });
  api.playerReady.on(() => { if (T === t) $('tabPlay').disabled = $('tabStop').disabled = false; });
  api.playerStateChanged.on(e => { if (T === t) playUi(e.state === 1); });
  api.playerPositionChanged.on(e => { if (T === t) $('tabTime').textContent = fmt(e.currentTime) + ' / ' + fmt(e.endTime); });

  $('tabTitle').textContent = [score.title, score.artist].filter(Boolean).join(' · ') || semExt(file.name);
  $('tabTrack').innerHTML = score.tracks.map((tr, i) => `<option value="${i}">${esc(tr.name || 'Faixa ' + (i + 1))}</option>`).join('');
  $('tabTrack').value = String(faixa);
  $('tabTrack').disabled = score.tracks.length < 2;
  $('tabPlay').disabled = $('tabStop').disabled = true;
  $('tabTime').textContent = 'Carregando o som…';
  playUi(false); zoomUi();
  $('tabbar').hidden = false;
  api.renderScore(score, [faixa]);
}

/* fecha a tab aberta (outra cifra foi aberta, ou esta foi excluída): para o som e solta o alphaTab */
export function fecharTab() {
  if (T) { try { T.api.destroy(); } catch {} T = null; }
  $('tabbar').hidden = true;
}

function lerErro(err) {
  const m = String(err?.message || err || '');
  /* o alphaTab diz "No compatible importer found" quando não reconhece o arquivo */
  return /importer|unsupported|format/i.test(m) ? 'O arquivo não parece ser do Guitar Pro (3 a 8) nem MusicXML, ou está estragado.' : m;
}
function playUi(tocando) {
  $('tabPlay').innerHTML = tocando ? PAUSE : PLAY;
  $('tabPlay').setAttribute('aria-label', tocando ? 'Pausar' : 'Tocar');
  $('tabPlay').title = tocando ? 'Pausar' : 'Tocar';
  $('tabPlay').setAttribute('aria-pressed', tocando);
}
function zoomUi() { $('tabZoomPct').textContent = zoom + '%'; }
function setZoom(z) {
  if (!T) return;
  zoom = z;
  T.api.settings.display.scale = z / 100;
  T.api.updateSettings(); T.api.render();
  guardar(T.name, { zoom: z === 100 ? null : z });
  zoomUi();
}

export function iniciarTab() {
  $('tabPlay').onclick = () => T?.api.playPause();
  $('tabStop').onclick = () => T?.api.stop();
  $('tabTrack').onchange = () => {
    if (!T) return;
    const i = +$('tabTrack').value, tr = T.score.tracks[i];
    if (!tr) return;
    T.faixa = i;
    T.api.renderTracks([tr]);
    guardar(T.name, { faixa: i ? { i, nome: tr.name } : null });
  };
  $('tabZoomIn').onclick = () => setZoom(ZOOMS.find(z => z > zoom) ?? zoom);
  $('tabZoomOut').onclick = () => setZoom([...ZOOMS].reverse().find(z => z < zoom) ?? zoom);
  $('tabDl').onclick = () => {
    if (!T) return;
    const a = document.createElement('a'), u = URL.createObjectURL(T.file);
    a.href = u; a.download = T.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  };
  /* Espaço toca/pausa com o foco na tab (depois de um clique nela), como nos players da coluna da música */
  document.addEventListener('keydown', e => {
    if (!T || e.key !== ' ' || !e.target.closest?.('.tabsheet')) return;
    e.preventDefault(); T.api.playPause();
  });
}
