// Tablaturas e partituras digitais (Guitar Pro 3 a 8 e MusicXML): o alphaTab desenha a tab e a partitura
// no lugar do PDF, com o cursor andando nas notas e a escolha da faixa. O som pode ser o do próprio arquivo
// (com velocidade, metrônomo e trecho repetido) ou a música da coluna da direita (YouTube, Spotify, MP3),
// com marcas de sincronia para o cursor seguir a gravação.
// Quem decide abrir é o openPdf() do app.js (pelo nome do arquivo, ver isTab em nomes.js).
import { $, esc, fmt, store, PLAY, PAUSE } from './util.js';
import { contar } from './metricas.js';
import { avisarErro } from './erros.js';
import { semExt } from './nomes.js';
import { lembrar, guardar } from './memoria.js';
import { cur, curTab, rate, isTocavel, musicaTocar, musicaDaTab, teclasNaMusica, flash } from './app.js';
import { yRate } from './youtube.js';
import { sdk } from './spotify-premium.js';
import { cliquesDe } from './batidas.js';
import { contando, contarEntrada, pararContagem } from './contagem.js';

/* Versão fixa no endereço: o conteúdo nunca muda, então o service worker guarda esses arquivos para usar
   sem internet (ver sw.js). Os testes trocam este endereço pelo pacote npm de mesma versão (fixtures.mjs). */
export const AT_URL = 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.9.0/dist/';
/* o hash garante que o arquivo do CDN é o esperado; muda junto com a versão */
const AT_HASH = 'sha384-6xxxZBQ25tRZmoEn3kquC5YX6UFZab3KX1ITou+AMN3K5fdaREO8CSsgm1AcUlm+';
let carregando = null;
function alphaTab() {
  return carregando ||= new Promise((ok, no) => {
    if (window.alphaTab) { ok(window.alphaTab); return; }
    const s = document.createElement('script');
    s.src = AT_URL + 'alphaTab.min.js'; s.integrity = AT_HASH; s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.alphaTab);
    s.onerror = () => { carregando = null; s.remove(); no(new Error('Não foi possível carregar o leitor de tablaturas. Verifique a internet.')); };
    document.head.append(s);
  });
}

/* T = a tab aberta, ou null. Fica separada do S (o PDF aberto) porque nada do que lê o PDF (páginas, pautas,
   Roteiro) vale aqui: o próprio arquivo já diz notas, compassos e tempo.
   { name, file, api, score, el, faixa, som: 'arquivo' | 'musica', sinc: [marcas de sincronia], marcando,
     mudas: Set dos índices das trilhas silenciadas no som do arquivo,
     vols: { índice da trilha: volume em % }, só as que não estão em 100% } */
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
    avisarErro('abrir-tab', err);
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
  /* trilhas silenciadas: as guardadas desta tab ou, na primeira vez, as que o próprio arquivo já traz mudas */
  const mudas = new Set(Array.isArray(mem.mudas) ? mem.mudas.filter(i => i < score.tracks.length)
    : score.tracks.filter(tr => tr.playbackInfo?.isMute).map(tr => tr.index));
  const vols = {};
  if (mem.vols && typeof mem.vols === 'object') for (const [i, v] of Object.entries(mem.vols)) if (score.tracks[i] && v >= 0 && v < 100) vols[i] = v;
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
  T = { name: file.name, file, api, score, el, faixa, som: 'arquivo', sinc, marcando: false, at, mudas, vols };
  const t = T;
  contar('cifra', 'tab');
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
    aplicarMudas();
    /* logo depois deste aviso o alphaTab põe o volume da faixa mostrada por conta própria: o nosso vem em seguida */
    queueMicrotask(() => { if (T === t) aplicarVolumes(); });
  });
  api.playerStateChanged.on(e => { if (T === t && t.som === 'arquivo') playUi(e.state === 1); });
  api.playerPositionChanged.on(e => {
    if (T !== t) return;
    /* quanto a gravação é mais rápida que o andamento escrito, pelas marcas de sincronia (para a contagem) */
    t.ritmo = t.som === 'musica' && e.originalTempo > 0 && e.modifiedTempo > 0 ? e.modifiedTempo / e.originalTempo : 1;
    if (t.som !== 'arquivo') return;
    medirEntrada(t, e);
    $('tabTime').textContent = fmt(e.currentTime) + ' / ' + fmt(e.endTime);
  });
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
  playUi(false); zoomUi(); somUi(); loopUi(); mixUi();
  $('tabbar').hidden = false;
  api.renderScore(score, [faixa]);
  /* a tab que da última vez tocou com a música volta tocando com ela */
  if (mem.som === 'musica') setSom('musica');
}

/* fecha a tab aberta (outra cifra foi aberta, ou esta foi excluída): para o som e solta o alphaTab */
export function fecharTab() {
  pararContagem();
  if (T) { const t = T; T = null; try { t.api.destroy(); } catch {} }
  cancelAnimationFrame(segue);
  mixOpen(false);
  $('tabbar').hidden = true;
}
/* tocando agora? (o som do arquivo, a música que a tab está seguindo, ou a contagem antes deles) */
export const tabTocando = () => !!T && (contando() || T.som === 'musica' ? cur().playing() : T.api.playerState === 1);
export function tabPlayPause() {
  if (!T) return;
  if (contando()) { pararContagem(); playUi(false); return; } /* tocar de novo durante a contagem desiste */
  if (contagemOn && !tabTocando() && tocarContando()) return;
  if (T.som === 'musica') musicaTocar(!cur().playing());
  else T.api.playPause();
}

/* ---------- Contagem de entrada ----------
   Conta um compasso e toca do começo do compasso em que a tab está. É o app que conta, e não o alphaTab
   (countInVolume): o dele só existe no som do arquivo, leva o cursor para o começo da tab enquanto conta e não
   desiste direito no meio. Vale para o botão de tocar da tab, o do modo estudo e o espaço; os botões da coluna da
   música tocam na hora. Devolve false quando não dá para contar (aí a tab toca como sempre). */
let contagemOn = store.get('ce_entrada') === '1';
/* o sintetizador do alphaTab demora perto de 0,1 s entre o play e a primeira nota, e o "1" sairia atrasado. O app manda
   tocar esse tanto antes; o valor muda com o aparelho, então cada entrada mede o erro e acerta a seguinte (medirEntrada) */
let demora = 90;
function medirEntrada(t, e) {
  if (e.isSeek) { t.msParada = e.currentTime; return; }
  if (!t.entraEm) return;
  const erro = performance.now() - (e.currentTime - t.msParada) - t.entraEm;
  t.entraEm = 0;
  if (Math.abs(erro) < 400) demora = Math.max(0, Math.min(300, demora + erro / 2));
}
function tocarContando() {
  const t = T, lk = t.api.tickCache?.masterBars, musica = t.som === 'musica';
  if (!lk?.length || (musica ? !isTocavel() : !t.api.isReadyForPlayback)) return false;
  const tick = t.api.tickPosition + 20; /* folga de 20 ticks: ver tabCompasso */
  const k = Math.max(0, lk.findLastIndex(m => m.start <= tick)), m = lk[k], mb = m.masterBar;
  const sig = mb.timeSignatureNumerator + '/' + mb.timeSignatureDenominator, barra = cliquesDe(sig).barra, dura = (m.end - m.start) / 960;
  /* anacruse (primeiro compasso incompleto): a conta segue até o tempo em que ela entra */
  let extra = k === 0 && dura < barra ? barra - dura : 0, bpm = m.tempoChanges[0].tempo;
  if (!musica) {
    /* trecho marcado que começa no meio do compasso: toca dele, e a conta também segue até lá */
    const ini = t.api.playbackRange?.startTick;
    const de = ini > m.start && ini < m.end ? ini : m.start;
    extra += (de - m.start) / 960;
    t.api.tickPosition = de;
    bpm *= t.rate;
  } else {
    /* onde o compasso começa na gravação, pelas marcas de sincronia: o alphaTab responde pelo seekTo (ver setSom) */
    let ms = null;
    t.aoPular = x => { ms = x; };
    t.api.tickPosition = m.start;
    t.aoPular = null;
    /* andamento da gravação neste compasso, também pelas marcas (a velocidade do Treino entra depois) */
    bpm *= t.ritmo || 1;
    /* fora da tab (antes da primeira marca, ou no final só da gravação) a música sai de onde está */
    const atraso = cur().pos() - ms;
    if (ms != null && atraso > 60 && atraso < dura * 60000 / bpm + 60) cur().seek(ms);
    bpm *= curTab === 'file' ? rate() : curTab === 'yt' ? yRate() : 1;
    /* tocar fora do clique: o Safari só deixa se o som já foi liberado dentro de um */
    if (curTab === 'file') { const a = $('audio'), q = a.play(); a.pause(); q?.catch(() => {}); }
    else if (curTab === 'prem') sdk?.activateElement?.();
  }
  const aba = curTab, parada = cur().pos();
  playUi(true);
  contarEntrada({
    sig, bpm, extra, antes: musica ? 0 : demora,
    /* outra tab ou outra música, ou a pessoa apertou o play do próprio player: desiste */
    vale: () => T === t && (!musica || (curTab === aba && !cur().playing())),
    tocar: () => {
      if (!musica) { t.entraEm = performance.now() + demora; t.api.play(); return; }
      musicaTocar(true);
      setTimeout(() => { if (T === t && curTab === aba && t.som === 'musica' && !contando() && !cur().playing() && Math.abs(cur().pos() - parada) < 60) flash('A música não começou sozinha. Toque no play do player.'); }, 4000);
    }
  });
  return true;
}
export function tabZoom(d) {
  if (!T) return;
  setZoom(d > 0 ? ZOOMS.find(z => z > zoom) ?? zoom : [...ZOOMS].reverse().find(z => z < zoom) ?? zoom);
}

/* vai para o começo do compasso seguinte (d = 1) ou do anterior (d = -1). Usa os compassos na ordem em
   que tocam (com as repetições), então "seguinte" segue a música mesmo num ritornelo. Com o som "Com a
   música", o alphaTab leva a música junto (seekTo do handler, em setSom). */
export function tabCompasso(d) {
  const lk = T?.api.tickCache?.masterBars;
  if (!lk?.length) return;
  /* a posição vai e volta por milissegundos, então pode cair 1 ou 2 ticks antes do começo do compasso: a folga
     de 20 ticks evita que → fique preso no mesmo compasso */
  const tick = T.api.tickPosition + 20;
  const i = Math.max(0, lk.findLastIndex(m => m.start <= tick));
  const j = Math.max(0, Math.min(lk.length - 1, i + d));
  T.api.tickPosition = lk[j].start;
}

/* ---------- Trilhas silenciadas ----------
   Cada trilha toca ou fica muda no som do arquivo (ex.: tirar a guitarra que você vai tocar, ou a bateria).
   É independente da faixa mostrada (#tabTrack). O sintetizador guarda o mudo por canal, mas só depois de
   pronto: por isso aplicarMudas() roda de novo no playerReady e ao voltar para o som do arquivo. */
function aplicarMudas() {
  const t = T;
  if (!t || !t.api.isReadyForPlayback) return;
  for (const tr of t.score.tracks) t.api.changeTrackMute([tr], t.mudas.has(tr.index));
}
/* ---------- Volumes ----------
   100% é o volume que o arquivo pede: ele já vai nas notas (evento de volume do MIDI), e o changeTrackVolume
   multiplica por cima. O geral vale para todas as trilhas e para qualquer tab, como o volume dos players;
   o de cada trilha é guardado com a tab. Só mexem no som do arquivo. */
const VOL_K = 'ce_tabvol';
let volGeral = (v => Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 100)(+(store.get(VOL_K) ?? 100));
const volDe = i => T.vols[i] ?? 100;
function aplicarVolumes() {
  const t = T;
  if (!t || t.som !== 'arquivo' || !t.api.isReadyForPlayback) return;
  t.api.masterVolume = volGeral / 100;
  t.score.tracks.forEach((tr, i) => t.api.changeTrackVolume([tr], volDe(i) / 100));
}
function volGeralSet(v) {
  volGeral = Math.max(0, Math.min(100, v));
  store.set(VOL_K, String(volGeral));
  aplicarVolumes(); volGeralUi();
}
function volGeralUi() { $('tabVol').value = String(volGeral); $('tabVolPct').textContent = volGeral + '%'; }

function mixUi() {
  if (!T) return;
  const n = T.mudas.size;
  $('tabMixList').innerHTML = T.score.tracks.map((tr, i) => {
    const nome = esc(tr.name || 'Faixa ' + (i + 1)), muda = T.mudas.has(i), v = volDe(i);
    return `<li><label><input type="checkbox" data-i="${i}"${muda ? '' : ' checked'}> <span>${nome}</span></label>` +
      `<input type="range" min="0" max="100" step="5" value="${v}" data-vol="${i}" aria-label="Volume: ${nome}"${muda ? ' disabled' : ''}><output>${v}%</output></li>`;
  }).join('');
  volGeralUi();
  $('tabMix').classList.toggle('has', n > 0);
  const dica = n ? (n === 1 ? '1 trilha silenciada' : n + ' trilhas silenciadas') : 'Volume das trilhas';
  $('tabMix').title = dica + ' (volume de cada trilha e geral; silencie, por exemplo, a guitarra que você vai tocar)';
  $('tabMix').setAttribute('aria-label', dica);
}
function mixOpen(v) { $('tabMixPop').hidden = !v; $('tabMix').setAttribute('aria-expanded', v); }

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
/* Rolagem no modo "Com a música": o alphaTab só rola a tela quando é ele que está tocando, e aqui quem toca é a
   música (para ele, a tab está sempre parada). Não dá para só mandá-lo "tocar" junto: ao pausar, ele leva a
   posição para a primeira vez em que o compasso toca, e a música pularia para trás num ritornelo. Então o app
   rola: quando a linha que está tocando muda (para a frente ou de volta, na repetição), ela vai para o topo,
   igual ao som do arquivo. Rolar à mão vale até a próxima troca de linha ou até tocar de novo. */
function rolarComMusica(t, comecou) {
  const lk = t.api.tickCache?.masterBars;
  if (!lk?.length) return;
  const tick = t.api.tickPosition + 20; /* folga de 20 ticks: ver tabCompasso */
  const m = lk[Math.max(0, lk.findLastIndex(x => x.start <= tick))];
  const y = t.api.boundsLookup?.findMasterBarByIndex(m.masterBar.index)?.realBounds.y;
  if (y == null || (y === t.linhaY && !comecou)) return;
  const primeira = t.linhaY == null;
  t.linhaY = y;
  /* ao abrir, parada no começo, a tela fica como está (com o título à vista) */
  if (primeira && !comecou) return;
  t.el.scrollTo({ top: t.el.firstElementChild.offsetTop + y, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function setSom(som) {
  if (!T || T.som === som) return;
  const t = T, at = t.at;
  pararContagem();
  if (t.som === 'musica') musicaTocar(false); else t.api.pause();
  t.som = som;
  setMarcando(false);
  t.api.settings.player.playerMode = som === 'musica' ? at.PlayerMode.EnabledExternalMedia : at.PlayerMode.EnabledSynthesizer;
  t.api.updateSettings();
  guardar(t.name, { som: som === 'musica' ? 'musica' : null });
  $('tabSom').value = som;
  somUi(); playUi(false);
  if (som === 'musica') {
    /* a gravação costuma ser mais longa que a tab (final, improviso): no fim da tab, ou do trecho marcado, o alphaTab
       pararia a música e a levaria ao começo. Quem decide quando acaba é a música, então esse aviso de fim não vale
       aqui. Não há opção para isso no alphaTab: é um método interno dele, da versão fixa em AT_URL. */
    const inst = t.api.player?.instance;
    if (inst) inst.checkForFinish = () => {};
    const out = t.api.player?.output;
    if (out) out.handler = {
      get backingTrackDuration() { return cur().dur(); },
      playbackRate: 1, masterVolume: 1,
      /* marcando, o clique na nota não pode levar a música para outro lugar */
      seekTo: ms => { if (t.aoPular) t.aoPular(ms); else if (!t.marcando) cur().seek(ms); },
      play: () => musicaTocar(true), pause: () => musicaTocar(false)
    };
    $('tabPlay').disabled = $('tabStop').disabled = false;
    /* a música desta tab: a guardada para a aba aberta, o MP3 de mesmo nome ou uma busca pelo título */
    musicaDaTab(t.file, { title: t.score.title || '', artist: t.score.artist || '' });
    cancelAnimationFrame(segue);
    t.linhaY = null;
    let tocava = false;
    const passo = () => {
      if (T !== t || t.som !== 'musica') return;
      const s = cur(), p = s.playing();
      t.api.player?.output?.updatePosition(s.pos());
      playUi(p || contando());
      rolarComMusica(t, p && !tocava);
      tocava = p;
      $('tabTime').textContent = s.dur() ? fmt(s.pos()) + ' / ' + fmt(s.dur()) : 'Escolha a música na coluna da direita';
      segue = requestAnimationFrame(passo);
    };
    passo();
  } else {
    $('tabTime').textContent = 'Carregando o som…';
    $('tabPlay').disabled = $('tabStop').disabled = !t.api.isReadyForPlayback;
    if (t.api.isReadyForPlayback) { t.api.playbackSpeed = t.rate; t.api.metronomeVolume = t.metro ? 1 : 0; aplicarMudas(); aplicarVolumes(); $('tabTime').textContent = fmt(0) + ' / ' + fmt(t.api.endTime || 0); }
  }
}
function somUi() {
  if (!T) return;
  const m = T.som === 'musica';
  $('tabRate').hidden = $('tabMetro').hidden = $('tabLoop').hidden = m;
  /* com a música da coluna da direita o arquivo não toca, então não há trilha para silenciar nem volume para mudar */
  $('tabMix').parentNode.hidden = m;
  if (m) mixOpen(false);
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
  $('tabStop').onclick = () => { if (!T) return; pararContagem(); playUi(false); if (T.som === 'musica') { musicaTocar(false); cur().seek(0); } else T.api.stop(); };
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
  $('tabConta').setAttribute('aria-pressed', contagemOn);
  $('tabConta').onclick = () => {
    contagemOn = !contagemOn;
    store.set('ce_entrada', contagemOn ? '1' : null);
    $('tabConta').setAttribute('aria-pressed', contagemOn);
    if (!contagemOn && contando()) { pararContagem(); playUi(false); }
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
  $('tabMix').onclick = e => { e.stopPropagation(); mixOpen($('tabMixPop').hidden); };
  $('tabMixPop').onclick = e => e.stopPropagation();
  document.addEventListener('click', () => { if (!$('tabMixPop').hidden) mixOpen(false); });
  $('tabMixList').onchange = e => {
    if (!T) return;
    if (e.target.dataset.vol) { guardar(T.name, { vols: Object.keys(T.vols).length ? T.vols : null }); return; }
    const i = +e.target.dataset.i;
    if (!T.score.tracks[i]) return;
    if (e.target.checked) T.mudas.delete(i); else T.mudas.add(i);
    aplicarMudas(); mixUi();
    /* guarda só o que difere do próprio arquivo (que pode já vir com trilhas mudas); [] = todas tocando */
    const lista = [...T.mudas].sort((a, b) => a - b);
    const doArquivo = T.score.tracks.filter(tr => tr.playbackInfo?.isMute).map(tr => tr.index).join();
    guardar(T.name, { mudas: lista.join() === doArquivo ? null : lista });
  };
  /* o som muda enquanto arrasta; guarda só ao soltar (o change, acima) */
  $('tabMixList').oninput = e => {
    const i = e.target.dataset.vol;
    if (!T || i == null) return;
    const v = +e.target.value;
    if (v === 100) delete T.vols[i]; else T.vols[i] = v;
    e.target.nextElementSibling.textContent = v + '%';
    aplicarVolumes();
  };
  $('tabVol').oninput = () => volGeralSet(+$('tabVol').value);
  /* Atalhos com a tab aberta: espaço toca/para, → compasso seguinte, ← compasso anterior, ↑ ↓ volume geral.
     Não valem depois de um clique na coluna da música (lá as mesmas teclas são do player, ver app.js),
     nem escrevendo, na lista de cifras ou num campo de escolha (lá as setas e o espaço já têm uso). */
  const teclaDaTab = e => !!T && !document.querySelector('dialog[open]') && !teclasNaMusica() && !e.metaKey && !e.ctrlKey && !e.altKey &&
    !e.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), #tree, #tabMixPop');
  document.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      /* com a música, o volume é o do player dela: aqui as setas continuam rolando a tab */
      if (T?.som !== 'arquivo') return;
      /* valem também com a lista de trilhas aberta, menos com o foco num volume (as setas são dele) */
      if (!teclaDaTab(e) && !(e.target.matches?.('#tabMixPop :not([type=range])') && !e.metaKey && !e.ctrlKey && !e.altKey)) return;
      e.preventDefault();
      volGeralSet(volGeral + (k === 'ArrowUp' ? 5 : -5));
      flash('Volume da tab: ' + volGeral + '%');
      return;
    }
    if ((k !== ' ' && k !== 'ArrowRight' && k !== 'ArrowLeft') || !teclaDaTab(e)) return;
    e.preventDefault();
    if (k === ' ') { if (!e.repeat) tabPlayPause(); }
    else tabCompasso(k === 'ArrowRight' ? 1 : -1);
  });
  /* sem isto, o espaço solto em cima de um botão com foco (o tocar, por exemplo) clicaria nele de novo */
  document.addEventListener('keyup', e => { if (e.key === ' ' && teclaDaTab(e)) e.preventDefault(); });
}
