// Tablaturas e partituras digitais (Guitar Pro 3 a 8 e MusicXML): o alphaTab desenha a tab e a partitura
// no lugar do PDF, com o cursor andando nas notas e a escolha da faixa. O som pode ser o do próprio arquivo
// (com velocidade, metrônomo e trecho repetido) ou a música da coluna da direita (YouTube, Spotify, MP3),
// com marcas de sincronia para o cursor seguir a gravação.
// Quem decide abrir é o openPdf() do app.js (pelo nome do arquivo, ver isTab em nomes.js).
import { $, esc, fmt, PLAY, PAUSE } from './util.js';
import { semExt } from './nomes.js';
import { lembrar, guardar } from './memoria.js';
import { cur, musicaTocar, musicaDaTab } from './app.js';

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

/* T = a tab aberta, ou null. Fica separada do S (o PDF aberto) porque nada do que lê o PDF (páginas, pautas,
   Roteiro) vale aqui: o próprio arquivo já diz notas, compassos e tempo.
   { name, file, api, score, el, faixa, som: 'arquivo' | 'musica', sinc: [marcas de sincronia], marcando } */
export let T = null;
const ZOOMS = [50, 60, 75, 90, 100, 110, 125, 150, 175, 200];
const RATES = [0.5, 0.6, 0.75, 0.9, 1, 1.1, 1.2];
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

  /* ajustes guardados desta tab (memória por cifra) */
  const mem = lembrar(file.name);
  zoom = ZOOMS.includes(+mem.zoom) ? +mem.zoom : 100;
  let faixa = score.tracks.findIndex(t => t.name === mem.faixa?.nome);
  if (faixa < 0) faixa = mem.faixa?.i < score.tracks.length ? mem.faixa.i : 0;
  const sinc = Array.isArray(mem.sinc) ? mem.sinc.filter(p => p.barIndex < score.masterBars.length) : [];
  if (sinc.length) score.applyFlatSyncPoints(sinc);

  const el = document.createElement('div'); el.className = 'tabsheet'; el.tabIndex = 0;
  el.setAttribute('aria-label', 'Tablatura: ' + file.name);
  const box = document.createElement('div'); box.className = 'tabarea'; /* não usar "at": o alphaTab já usa essa classe nos desenhos dele */
  el.append(box); v.innerHTML = ''; v.append(el);

  const api = new at.AlphaTabApi(box, {
    core: { scriptFile: AT_URL + 'alphaTab.min.js', fontDirectory: AT_URL + 'font/' },
    display: { scale: zoom / 100 },
    player: {
      playerMode: at.PlayerMode.EnabledSynthesizer,
      soundFont: AT_URL + 'soundfont/sonivox.sf2',
      scrollElement: el,
      enableCursor: true, enableAnimatedBeatCursor: true, enableElementHighlighting: true, enableSeekToClick: true,
      /* arrastar sobre as notas marca o trecho que o botão "Repetir" toca em volta */
      enablePlaybackRangeSelection: true
    }
  });
  T = { name: file.name, file, api, score, el, faixa, som: 'arquivo', sinc, marcando: false, at };
  const t = T;
  api.error.on(err => { if (T === t) aviso(lerErro(err)); });
  api.renderFinished.on(() => {
    if (T !== t) return;
    el.dataset.pronto = '1';
    if (!t.trechoVolta) { t.trechoVolta = true; trechoVolta(mem.trecho); }
  });
  api.playerReady.on(() => {
    if (T !== t || t.som !== 'arquivo') return;
    $('tabPlay').disabled = $('tabStop').disabled = false;
    api.playbackSpeed = t.rate; api.metronomeVolume = t.metro ? 1 : 0;
  });
  api.playerStateChanged.on(e => { if (T === t && t.som === 'arquivo') playUi(e.state === 1); });
  api.playerPositionChanged.on(e => { if (T === t && t.som === 'arquivo') $('tabTime').textContent = fmt(e.currentTime) + ' / ' + fmt(e.endTime); });
  api.playbackRangeChanged.on(e => {
    if (T !== t) return;
    const r = e.playbackRange;
    guardar(t.name, { trecho: r ? [r.startTick, r.endTick] : null });
    loopUi();
  });
  /* marcar a sincronia: com a música tocando, clicar na nota que está soando agora */
  api.beatMouseDown.on(beat => { if (T === t && t.marcando) marcar(beat); });

  t.rate = RATES.includes(+mem.rate) ? +mem.rate : 1;
  t.metro = !!mem.metro;
  $('tabTitle').textContent = [score.title, score.artist].filter(Boolean).join(' · ') || semExt(file.name);
  $('tabTrack').innerHTML = score.tracks.map((tr, i) => `<option value="${i}">${esc(tr.name || 'Faixa ' + (i + 1))}</option>`).join('');
  $('tabTrack').value = String(faixa);
  $('tabTrack').disabled = score.tracks.length < 2;
  $('tabRate').value = String(t.rate);
  $('tabSom').value = 'arquivo';
  $('tabPlay').disabled = $('tabStop').disabled = true;
  $('tabTime').textContent = 'Carregando o som…';
  aviso('');
  playUi(false); zoomUi(); somUi(); loopUi();
  $('tabbar').hidden = false;
  api.renderScore(score, [faixa]);
  /* a tab que da última vez tocou com a música volta tocando com ela */
  if (mem.som === 'musica') setSom('musica');
}

/* fecha a tab aberta (outra cifra foi aberta, ou esta foi excluída): para o som e solta o alphaTab */
export function fecharTab() {
  if (T) { const t = T; T = null; try { t.api.destroy(); } catch {} }
  cancelAnimationFrame(segue);
  $('tabbar').hidden = true;
}
/* tocando agora? (o som do arquivo, ou a música que a tab está seguindo) */
export const tabTocando = () => !!T && (T.som === 'musica' ? cur().playing() : T.api.playerState === 1);
export function tabPlayPause() {
  if (!T) return;
  if (T.som === 'musica') musicaTocar(!cur().playing());
  else T.api.playPause();
}
export function tabZoom(d) {
  if (!T) return;
  setZoom(d > 0 ? ZOOMS.find(z => z > zoom) ?? zoom : [...ZOOMS].reverse().find(z => z < zoom) ?? zoom);
}

function lerErro(err) {
  const m = String(err?.message || err || '');
  /* o alphaTab diz "No compatible importer found" quando não reconhece o arquivo */
  return /importer|unsupported|format/i.test(m) ? 'O arquivo não parece ser do Guitar Pro (3 a 8) nem MusicXML, ou está estragado.' : m;
}
const aviso = txt => { $('tabMsg').textContent = txt; $('tabMsg').hidden = !txt; };
function playUi(tocando) {
  if ($('tabPlay').getAttribute('aria-pressed') === String(tocando) && $('tabPlay').innerHTML) return;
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

/* ---------- Trecho repetido ----------
   O trecho é o que a pessoa marcou arrastando sobre as notas (o alphaTab guarda em ticks, a unidade de tempo
   da partitura). Sem trecho marcado, "Repetir" repete a música inteira. */
function loopUi() {
  if (!T) return;
  const on = T.api.isLooping, r = T.api.playbackRange;
  $('tabLoop').setAttribute('aria-pressed', on);
  $('tabLoop').textContent = on ? (r ? 'Repetindo o trecho' : 'Repetindo tudo') : 'Repetir';
}
/* põe de volta o trecho guardado: procura as notas da faixa mostrada que começam dentro dele */
function trechoVolta(tr) {
  if (!T || !Array.isArray(tr) || !(tr[1] > tr[0])) return;
  const bs = [];
  for (const bar of T.score.tracks[T.faixa].staves[0].bars) for (const b of bar.voices[0].beats) {
    const at = bar.masterBar.start + b.playbackStart;
    if (at >= tr[0] && at < tr[1]) bs.push(b);
  }
  if (!bs.length) return;
  T.api.highlightPlaybackRange(bs[0], bs[bs.length - 1]);
  T.api.applyPlaybackRangeFromHighlight();
  loopUi();
}

/* ---------- Som da música (YouTube, Spotify, MP3) ----------
   No modo "música", o alphaTab não toca nada: ele segue o tempo da música da coluna da direita
   (PlayerMode.EnabledExternalMedia). A cada quadro o app passa a posição da música; as marcas de sincronia
   (ponto da partitura ↔ segundo da gravação) dizem onde cada compasso cai na gravação, e o alphaTab
   estica ou encolhe o andamento entre uma marca e outra. Sem marca, a tab anda no próprio andamento,
   começando junto com a música. */
let segue = 0;
function setSom(som) {
  if (!T || T.som === som) return;
  const t = T, at = t.at;
  if (t.som === 'musica') musicaTocar(false); else t.api.pause();
  t.som = som;
  setMarcando(false);
  t.api.settings.player.playerMode = som === 'musica' ? at.PlayerMode.EnabledExternalMedia : at.PlayerMode.EnabledSynthesizer;
  t.api.updateSettings();
  guardar(t.name, { som: som === 'musica' ? 'musica' : null });
  $('tabSom').value = som;
  somUi(); playUi(false);
  if (som === 'musica') {
    const out = t.api.player?.output;
    if (out) out.handler = {
      get backingTrackDuration() { return cur().dur(); },
      playbackRate: 1, masterVolume: 1,
      /* marcando, o clique na nota não pode levar a música para outro lugar */
      seekTo: ms => { if (!t.marcando) cur().seek(ms); },
      play: () => musicaTocar(true), pause: () => musicaTocar(false)
    };
    $('tabPlay').disabled = $('tabStop').disabled = false;
    /* a música desta tab: a guardada para a aba aberta, o MP3 de mesmo nome ou uma busca pelo título */
    musicaDaTab(t.file, { title: t.score.title || '', artist: t.score.artist || '' });
    cancelAnimationFrame(segue);
    const passo = () => {
      if (T !== t || t.som !== 'musica') return;
      const s = cur(), p = s.playing();
      t.api.player?.output?.updatePosition(s.pos());
      playUi(p);
      $('tabTime').textContent = s.dur() ? fmt(s.pos()) + ' / ' + fmt(s.dur()) : 'Escolha a música na coluna da direita';
      segue = requestAnimationFrame(passo);
    };
    passo();
  } else {
    $('tabTime').textContent = 'Carregando o som…';
    $('tabPlay').disabled = $('tabStop').disabled = !t.api.isReadyForPlayback;
    if (t.api.isReadyForPlayback) { t.api.playbackSpeed = t.rate; t.api.metronomeVolume = t.metro ? 1 : 0; $('tabTime').textContent = fmt(0) + ' / ' + fmt(t.api.endTime || 0); }
  }
}
function somUi() {
  if (!T) return;
  const m = T.som === 'musica';
  $('tabRate').hidden = $('tabMetro').hidden = $('tabLoop').hidden = m;
  $('tabMark').hidden = !m;
  $('tabMarkClr').hidden = !m || !T.sinc.length;
  $('tabMetro').setAttribute('aria-pressed', T.metro);
  if (m) aviso(T.sinc.length ? '' : 'A tab segue a música da coluna da direita. Se ela ficar adiantada ou atrasada, use “Marcar”.');
  else aviso('');
}
function setMarcando(on) {
  if (!T) return;
  T.marcando = on;
  $('tabMark').setAttribute('aria-pressed', on);
  T.el.classList.toggle('marcando', on);
  if (on) aviso('Com a música tocando, clique na nota que está soando agora. Clique em “Marcar” de novo para terminar.');
  else somUi();
}
/* marca de sincronia: a nota clicada acontece agora na música. Uma marca no mesmo ponto substitui a antiga.
   barOccurence fica 0: num trecho com repetição, a marca vale para a primeira vez que ele é tocado. */
function marcar(beat) {
  const t = T, mb = beat.voice.bar.masterBar, ms = Math.round(cur().pos());
  if (!cur().dur()) { aviso('Escolha a música na coluna da direita primeiro.'); return; }
  const p = { barIndex: mb.index, barPosition: Math.min(0.999, beat.playbackStart / mb.calculateDuration()), barOccurence: 0, millisecondOffset: ms };
  t.sinc = t.sinc.filter(x => !(x.barIndex === p.barIndex && Math.abs(x.barPosition - p.barPosition) < 0.01))
    .concat(p).sort((a, b) => a.barIndex - b.barIndex || a.barPosition - b.barPosition);
  aplicarSinc();
  /* o clique também começa uma seleção de trecho no alphaTab: marcando, ela não vale */
  addEventListener('pointerup', () => { if (T === t) { t.api.clearPlaybackRangeHighlight(); t.api.playbackRange = null; } }, { once: true });
  aviso('Marca salva: compasso ' + (mb.index + 1) + ' em ' + fmt(ms) + '.');
}
function aplicarSinc() {
  const t = T;
  t.score.applyFlatSyncPoints(t.sinc);
  t.api.updateSyncPoints();
  guardar(t.name, { sinc: t.sinc.length ? t.sinc : null });
  $('tabMarkClr').hidden = t.som !== 'musica' || !t.sinc.length;
}

export function iniciarTab() {
  $('tabPlay').onclick = tabPlayPause;
  $('tabStop').onclick = () => { if (!T) return; if (T.som === 'musica') { musicaTocar(false); cur().seek(0); } else T.api.stop(); };
  $('tabTrack').onchange = () => {
    if (!T) return;
    const i = +$('tabTrack').value, tr = T.score.tracks[i];
    if (!tr) return;
    T.faixa = i;
    T.api.renderTracks([tr]);
    guardar(T.name, { faixa: i ? { i, nome: tr.name } : null });
  };
  $('tabZoomIn').onclick = () => tabZoom(1);
  $('tabZoomOut').onclick = () => tabZoom(-1);
  $('tabRate').onchange = () => {
    if (!T) return;
    T.rate = +$('tabRate').value;
    T.api.playbackSpeed = T.rate;
    guardar(T.name, { rate: T.rate === 1 ? null : T.rate });
  };
  $('tabMetro').onclick = () => {
    if (!T) return;
    T.metro = !T.metro;
    T.api.metronomeVolume = T.metro ? 1 : 0;
    $('tabMetro').setAttribute('aria-pressed', T.metro);
    guardar(T.name, { metro: T.metro || null });
  };
  $('tabLoop').onclick = () => { if (!T) return; T.api.isLooping = !T.api.isLooping; loopUi(); };
  $('tabSom').onchange = () => setSom($('tabSom').value);
  $('tabMark').onclick = () => setMarcando(!T?.marcando);
  $('tabMarkClr').onclick = () => { if (!T) return; T.sinc = []; aplicarSinc(); somUi(); };
  $('tabDl').onclick = () => {
    if (!T) return;
    const a = document.createElement('a'), u = URL.createObjectURL(T.file);
    a.href = u; a.download = T.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  };
  /* Espaço toca/pausa com o foco na tab (depois de um clique nela), como nos players da coluna da música */
  document.addEventListener('keydown', e => {
    if (!T || e.key !== ' ' || !e.target.closest?.('.tabsheet')) return;
    e.preventDefault(); tabPlayPause();
  });
}
