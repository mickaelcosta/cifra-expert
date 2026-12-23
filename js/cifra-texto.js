// Cifra em texto: junta o que foi lido do PDF, converte (conversor.js) e mostra num painel por cima da cifra, onde dá
// para corrigir e mudar o tom (transpor.js). O texto corrigido (ce_texto:) e o tom (ce_tom:) ficam guardados por cifra e
// nunca mudam o PDF.
import { $, store, observarStore } from './util.js';
import { avisarErro } from './erros.js';
import { tomDaPasta, semExt } from './nomes.js';
import { lembrar, guardar } from './memoria.js';
import { grauDoAcorde } from './campo.js';
import { pararAnotar } from './anotacoes.js';
import { S, curPath, flash, memUi, now, setFollow, rolagemAMao, setMarking, setEditing } from './app.js';
import { findStaves, scoreModel } from './partitura.js';
import { converter } from './conversor.js';
import { escreverChordPro, lerChordPro, htmlDaCifra, acordesDoModelo } from './chordpro.js';
import { transpor, tomDaCifra, tomMudado } from './transpor.js';
import { montarGuia, lugarDoPf } from './guia-texto.js';
import { lerAcordesDaImagem } from './leitor.js';
import { figurinhas, sinaisDesenhados, sinaisDaFonte, temSinalNomeado, trocarSinais } from './desenhos.js';

const CHAVE = 'ce_texto:', CHAVE_TOM = 'ce_tom:';
const espera = ms => new Promise(r => setTimeout(r, ms));

/* a página em tons de cinza (0 = papel, 255 = tinta), do mesmo tamanho que a leitura das pautas usa */
async function desenhar(p) {
  const vp = p.page.getViewport({ scale: 1400 / p.page.getViewport({ scale: 1 }).width }), c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  await p.page.render({ canvasContext: g, viewport: vp }).promise;
  return c;
}
function tinta(c) {
  const a = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, d = new Uint8Array(c.width * c.height);
  for (let i = 0; i < d.length; i++) d[i] = 255 - (a[i * 4] * 77 + a[i * 4 + 1] * 150 + a[i * 4 + 2] * 29 >> 8);
  return { W: c.width, H: c.height, d };
}
const dentro = (t, M) => M.some(m => t.fy > m.fy0 - 0.004 && t.fy < m.fy1 + 0.004 && t.fx > m.fx0 - 0.01 && t.fx < m.fx1 + 0.01);

/* tudo o que o conversor precisa da cifra aberta. null = outra cifra foi aberta no meio */
export async function lerCifra(s, andamento = () => {}) {
  while (!s.read) { if (S !== s) return null; await espera(100); }
  /* as pautas são achadas quando a página é desenhada; com a cifra girada isso não acontece, e é feito aqui */
  for (const p of s.pages) {
    for (let i = 0; !p.staves && i < 30; i++) await espera(100);
    if (S !== s) return null;
    if (!p.staves) { const st = findStaves(await desenhar(p)); if (S !== s) return null; p.staves ||= st; s.ver++; }
  }
  const sc = scoreModel(), M = sc?.M || null;
  let itens = s.items, ult = performance.now(), imagem = false;
  const pausa = async () => { if (performance.now() - ult > 40) { await espera(0); ult = performance.now(); } };
  if (M) for (let pi = 0; pi < s.pages.length; pi++) {
    const p = s.pages[pi], meus = M.filter(m => m.pi === pi); if (!meus.length) continue;
    /* os textos do PDF têm fonte; os do OCR, não. Pautas sem texto do PDF dentro = página escaneada */
    if (itens.filter(t => t.pi === pi && t.f && dentro(t, meus)).length < 3) {
      andamento('Lendo os acordes da imagem, página ' + (pi + 1) + ' de ' + s.pages.length + '…');
      const img = tinta(await desenhar(p)), k = p.w / img.W;
      /* a mesma página é lida duas vezes (diagramas na página e cifra em texto): a segunda aproveita a primeira */
      const chave = meus.map(m => m.fx0 + ',' + m.fy0 + ',' + m.fx1).join(' ');
      if (p.lidos?.chave !== chave) p.lidos = { chave, r: await lerAcordesDaImagem(img, meus.map(m => ({ sys: m.sys, x0: m.fx0 * img.W + 3, x1: m.fx1 * img.W - 3, y0: m.fy0 * img.H, y1: (m.fyp || m.fy1) * img.H })), pausa) };
      const r = p.lidos.r;
      if (S !== s) return null;
      /* quando os modelos explicam mal a tinta (uma melodia, por exemplo), não há acordes para ler ali */
      const lidos = r.jeito && r.jeito.v < 0.25 ? r : [];
      if (lidos.length) imagem = true;
      itens = itens.flatMap(t => t.pi !== pi ? [t] : t.f ? [{ ...t, texto: true }] : dentro(t, meus) ? [] : [{ ...t, texto: true }])
        .concat(lidos.map(g => ({ pi, x: g.x * k, y: g.y * k, h: g.h * k, w: (g.x1 - g.x) * k, s: g.igual ? '%' : g.s, f: 'lido', igual: g.igual })));
    } else {
      const ops = await p.page.getOperatorList(), base = p.page.getViewport({ scale: 1 }).transform, fontes = p.page.commonObjs;
      const fonteDe = f => fontes.has(f) ? fontes.get(f) : null;
      if (itens.some(t => t.pi === pi && t.f && temSinalNomeado(fonteDe(t.f)))) {
        const sinais = sinaisDaFonte(ops, pdfjsLib.OPS, base, fonteDe).map(t => ({ pi, ...t }));
        itens = itens.filter(t => t.pi !== pi).concat(trocarSinais(itens.filter(t => t.pi === pi), sinais));
      }
      const figs = figurinhas(ops, pdfjsLib.OPS, base);
      if (figs.length) itens = itens.concat(sinaisDesenhados(figs, itens.filter(t => t.pi === pi), tinta(await desenhar(p)), p.w).map(t => ({ pi, ...t })));
    }
    if (S !== s) return null;
  }
  return { imagem, entrada: { imagem, paginas: s.pages.map(p => ({ w: p.w, h: p.h })), itens, simbolos: s.pages.flatMap((p, pi) => (p.staves?.syms || []).map(d => ({ pi, ...d }))),
    compassos: M, compasso: s.sig || sc?.sigAuto || '', bpm: s.bpm || sc?.tempoTxt || '', tom: tomDaPasta((curPath || '').split('/').slice(0, -1)), nome: semExt(s.name) } };
}

/* ---------- Painel ---------- */
let P = null; /* { s, el, base: texto convertido, avisos, editando } enquanto o painel está aberto */
export const textoAberto = () => !!P;
export function fecharTexto() { if (!P) return; guardarJa(); P.el.remove(); P = null; botao(); }
/* o botão diz para onde vai, não onde está: por isso não tem aria-pressed nem cor de ligado ("PDF" aceso pareceria o contrário) */
const botao = () => {
  $('txtBtn').querySelector('span').textContent = P ? 'PDF' : 'TEXTO';
  $('txtBtn').setAttribute('aria-label', P ? 'Ver o PDF' : 'Ver em texto');
  $('txtBtn').title = P ? 'Volta para o PDF da cifra' : 'Mostra a cifra convertida em texto, que dá para corrigir e mudar de tom';
};

const MODELO = n => '{title: ' + n + '}\n\n{comment: Intro}\n[C]Escreva a letra com os [G7]acordes entre colchetes\n';
let tGuarda = 0, gravando = false; /* gravando = a mudança no store é deste painel, e não da conta */
const gravar = (chave, v) => { gravando = true; try { store.set(chave, v); } finally { gravando = false; } return store.get(chave) === v; };
/* guarda só o que foi mudado: texto igual ao convertido não ocupa espaço nem vai para a nuvem */
function guardarJa() {
  if (!tGuarda || !P) return;
  clearTimeout(tGuarda); tGuarda = 0;
  const t = P.area.value, cabia = !P.cheio;
  /* store.set não reclama quando falta espaço, e aqui a pessoa perderia o que escreveu sem saber */
  P.cheio = !gravar(CHAVE + P.s.name, t.trim() && t !== P.base ? t : null);
  if (P.cheio && cabia) flash('Este navegador está sem espaço: as mudanças no texto somem ao fechar a cifra.');
  memUi(); estado();
}
/* ---------- Tom ----------
   Guarda só quantos semitons a cifra subiu ou desceu; o texto fica sempre no tom original, então ir e voltar não estraga
   nada. Enquanto a pessoa edita, a cifra aparece no tom original: o que está na tela é o que ela está escrevendo. */
const semitons = () => P.editando ? 0 : +store.get(CHAVE_TOM + P.s.name) || 0;
/* o tom escolhido no Campo harmônico vale mais que o escrito e o calculado: o app erra, por exemplo, entre G e Em */
const tomDe = (nome, txt) => { const t = lembrar(nome).tom; return t ? { tom: t, escolhido: true } : tomDaCifra(txt); };
const noTom = () => transpor(P.area.value, semitons(), lembrar(P.s.name).tom);
const tomNaTela = () => tomMudado(tomDe(P.s.name, P.area.value).tom, semitons());
/* sem acordes no PDF e sem nada escrito, o painel tem só o modelo de exemplo, que não é a cifra */
const soModelo = () => P.vazia && P.area.value === P.base;
const contar = n => (n = Math.abs(n)) + (n === 1 ? ' semitom' : ' semitons');
function mudarTom(d) {
  /* 12 semitons dão os mesmos acordes: volta ao original */
  const n = d ? (semitons() + d) % 12 : 0;
  gravar(CHAVE_TOM + P.s.name, n ? String(n) : null);
  memUi(); pintar(); estado();
}
function tomUi() {
  const { tom, calculado, escolhido } = tomDe(P.s.name, P.area.value), n = semitons(), novo = tomMudado(tom, n);
  P.tom.hidden = !tom;
  for (const b of P.tom.querySelectorAll('button')) b.disabled = P.editando || b === P.tomNome && !n;
  P.tomNome.innerHTML = '<span>Tom </span><b></b>' + (n ? ' <i></i>' : '');
  P.tomNome.querySelector('b').textContent = novo;
  if (n) P.tomNome.querySelector('i').textContent = (n > 0 ? '+' : '−') + Math.abs(n);
  P.tomNome.setAttribute('aria-label', 'Tom ' + novo + (n ? ', ' + contar(n) + (n > 0 ? ' acima' : ' abaixo') + ' do original. Voltar ao tom original, ' + tom : ', original'));
  P.tomNome.title = n ? 'Voltar ao tom original (' + tom + ')' : escolhido ? 'Tom escolhido por você no Campo harmônico' : calculado ? 'Tom calculado pelos acordes' : 'Tom original';
}
/* ---------- Graus ----------
   A cifra em graus (I, IIm7, V7) no lugar dos acordes. Vale até fechar o app, para todas as cifras; o data-ac continua
   sendo o acorde, então o diagrama abre em cima do grau. */
let graus = false;
function mudarGraus(v) {
  graus = v;
  if (!P) return;
  P.graus.setAttribute('aria-pressed', graus);
  if (P.pronto && !soModelo()) pintar();
}
export async function verEmGraus() { graus = true; if (P) mudarGraus(true); else await abrirTexto(); }

/* ---------- Para o Campo harmônico ----------
   { tom, calculado, escolhido, acordes } da cifra aberta, como ela está na tela; `lendo` = o PDF ainda está sendo lido.
   Com o painel aberto vale o tom em que ele está; senão, o do PDF. */
export function cifraNoTom() {
  if (!S) return null;
  const nome = S.name, painel = P?.pronto, pasta = tomDaPasta((curPath || '').split('/').slice(0, -1));
  const txt = painel ? (soModelo() ? '' : P.area.value) : store.get(CHAVE + nome) ?? S.texto, t = tomDe(nome, txt || ''), n = painel ? semitons() : 0;
  return { ...t, tom: tomMudado(t.tom || pasta, n), lendo: txt == null, acordes: txt ? acordesDoModelo(lerChordPro(n ? noTom() : txt)) : [] };
}
/* '' = volta ao tom escrito ou calculado. O painel pode estar em outro tom: o que se guarda é sempre o original */
export function escolherTom(tom) {
  if (!S) return;
  guardar(S.name, { tom: tom ? tomMudado(tom, P?.pronto ? -semitons() : 0) : null });
  memUi();
  if (P?.pronto && !soModelo()) { pintar(); estado(); }
}
function estado() {
  if (!P) return;
  const meu = store.get(CHAVE + P.s.name) != null;
  P.volta.hidden = !meu;
  P.info.textContent = P.cheio ? 'Navegador sem espaço: as suas mudanças somem ao fechar.' : P.editando ? (tGuarda ? 'Guardando…' : +store.get(CHAVE_TOM + P.s.name) ? 'Você edita no tom original. “Pronto” volta ao tom escolhido.' : meu ? 'Suas mudanças estão guardadas.' : 'O que você mudar fica guardado nesta cifra.')
    : meu ? 'Com as suas correções.' : P.vazia ? '' : P.imagem ? 'Acordes lidos da imagem. Confira com o PDF.' : 'Convertida do PDF. Confira com o original.';
}
function pintar() {
  P.guia = P.on = null; /* os elementos são outros: a rolagem refaz a ligação com o PDF */
  if (soModelo() && !P.editando) {
    tomUi(); P.tom.hidden = P.av.hidden = true;
    P.folha.innerHTML = '<p class="cxEsp">Não encontrei acordes escritos neste PDF. Toque em “Editar” para escrever a cifra.</p>';
    return;
  }
  const m = lerChordPro(noTom()), av = [...m.avisos.map(a => 'Linha ' + a.linha + ': ' + a.texto), ...(P.area.value === P.base ? P.avisos : [])];
  if (semitons() && m.blocos.some(b => b.tipo === 'tab')) av.unshift('A tablatura continua no tom original');
  tomUi();
  const tom = tomNaTela();
  if (m.tom) m.tom = tom;
  P.folha.innerHTML = htmlDaCifra(m, graus && tom ? a => grauDoAcorde(a, tom) : undefined);
  P.av.hidden = !av.length;
  P.av.textContent = av.slice(0, 4).join(' · ') + (av.length > 4 ? ' · e mais ' + (av.length - 4) : '');
}
/* ---------- Rolagem com a música ----------
   O frame() (app.js) chama a cada quadro com o lugar em que a música está no PDF: o compasso (id, e f = quanto dele já
   tocou) ou a altura (pf). Aqui ele vira a altura no texto, e o compasso ou a linha fica em destaque. `parte` = fração da
   música, para o texto sem ligação com o PDF (escrito à mão). Devolve { el, y } ou null (convertendo ou editando: quem está
   escrevendo não pode perder o lugar). */
function acender(el, f = 0) {
  if (P.on !== el) { P.on?.classList.remove('cxOn'); el?.classList.add('cxOn'); P.on = el; }
  el?.style.setProperty('--p', Math.max(0, Math.min(1, f)) * 100 + '%');
}
export function seguirTexto({ id, f, pf }, parte, destaque) {
  if (!P?.pronto || P.editando) { if (P) acender(null); return null; }
  const g = P.guia ||= { els: [...P.folha.querySelectorAll('h3,.cxTab,.cxL,.cxC')], ...montarGuia(P.modelo || { blocos: [] }, lerChordPro(P.area.value), P.ids) };
  if (!g.els.length) return null;
  const base = P.folha.scrollTop - P.folha.getBoundingClientRect().top, topo = el => el.getBoundingClientRect().top + base, fim = () => g.els.at(-1).getBoundingClientRect().bottom + base;
  let y, on = null;
  if (id != null && g.els[g.porId.get(id)]) { on = g.els[g.porId.get(id)]; y = topo(on); }
  else if (pf != null && g.pontos.length) {
    const l = lugarDoPf(g.pontos, pf, S.pages.length), a = l.i < 0 ? 0 : topo(g.els[l.i]), b = l.j < 0 ? fim() : topo(g.els[l.j]);
    y = a + (b - a) * l.f;
    /* o nome do trecho ("Refrão") não é tocado: sem destaque */
    if (l.i >= 0 && !g.els[l.i].matches('h3')) on = g.els[l.i];
  } else { const a = topo(g.els[0]); y = a + (fim() - a) * parte; }
  acender(destaque ? on : null, f);
  return { el: P.folha, y };
}
export const pararTexto = () => { if (P) acender(null); };
function editar(v) {
  P.editando = v;
  P.el.classList.toggle('edit', v);
  P.edit.setAttribute('aria-pressed', v); P.edit.textContent = v ? 'Pronto' : 'Editar';
  P.lado.hidden = !v;
  if (!v) guardarJa();
  /* a cifra troca entre o tom original e o escolhido */
  if (+store.get(CHAVE_TOM + P.s.name)) pintar(); else tomUi();
  estado();
}
export async function abrirTexto() {
  if (!S || P) return;
  /* Marcar e Roteiro funcionam tocando na página: com o texto por cima, ficariam ligados sem nada na tela */
  pararAnotar(); setMarking(false); setEditing(false);
  const s = S, el = document.createElement('div');
  el.className = 'cxPainel'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Cifra em texto');
  el.innerHTML = `<div class="cxBar"><button type="button" data-a="fechar" aria-label="Voltar ao PDF" title="Volta para o PDF da cifra">PDF</button><button type="button" data-a="editar" aria-pressed="false" disabled>Editar</button>
      <span class="cxTom" role="group" aria-label="Tom da cifra" hidden><button type="button" data-a="desce" aria-label="Descer meio tom" title="Descer meio tom">−</button><button type="button" data-a="original"></button><button type="button" data-a="sobe" aria-label="Subir meio tom" title="Subir meio tom">+</button></span>
      <button type="button" data-a="graus" aria-pressed="${graus}" title="Mostra a cifra em graus (I, IIm7, V7) no lugar dos acordes">Graus</button>
      <button type="button" data-a="baixar" title="Arquivo de texto no formato ChordPro, aceito por outros apps de cifra" disabled>Baixar</button><button type="button" data-a="volta" title="Joga fora as suas correções e converte o PDF de novo" hidden>Desfazer correções</button><small role="status"></small></div>
    <p class="cxAv" role="status" hidden></p>
    <div class="cxCorpo"><div class="cxLado" hidden><textarea aria-label="Texto da cifra" spellcheck="false" autocapitalize="off" autocorrect="off" wrap="off"></textarea>
      <small>Acorde entre colchetes, antes da sílaba: <code>[G7]letra</code>. Nos compassos: <code>| C | G7 |</code>, <code>%</code> repete o anterior, <code>|:</code> e <code>:|</code> são o ritornelo.</small></div>
      <div class="cxFolha" tabindex="0" aria-label="Cifra"><p class="cxEsp">Convertendo a cifra…</p></div></div>`;
  const q = x => el.querySelector(x), eu = P = { s, el, base: '', avisos: [], editando: false, area: q('textarea'), lado: q('.cxLado'), folha: q('.cxFolha'), info: q('[role=status]'), av: q('.cxAv'), edit: q('[data-a=editar]'), volta: q('[data-a=volta]'), tom: q('.cxTom'), graus: q('[data-a=graus]'), tomNome: q('[data-a=original]') };
  $('view').append(el); botao(); rolagemAMao(P.folha);
  let certeza = 0;
  el.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'fechar') fecharTexto();
    else if (a === 'editar') { editar(!P.editando); if (P.editando) P.area.focus({ preventScroll: true }); }
    else if (a === 'graus') mudarGraus(!graus);
    else if (a === 'baixar') baixar(s.name, noTom(), semitons() && tomNaTela());
    else if (a === 'desce' || a === 'sobe' || a === 'original') mudarTom({ desce: -1, sobe: 1, original: 0 }[a]);
    else if (a === 'volta') {
      /* apaga o que a pessoa escreveu: pede um segundo toque */
      if (Date.now() - certeza > 4000) { certeza = Date.now(); P.volta.textContent = 'Apagar mesmo?'; setTimeout(() => { if (P === eu) P.volta.textContent = 'Desfazer correções'; }, 4000); return; }
      certeza = 0; P.volta.textContent = 'Desfazer correções';
      clearTimeout(tGuarda); tGuarda = 0; P.cheio = false; gravar(CHAVE + s.name, null); memUi(); P.area.value = P.base; pintar(); estado();
    }
  };
  P.area.oninput = () => {
    /* quem escreve outro {key: …} está corrigindo o tom: ele passa a valer no lugar do escolhido */
    const k = lerChordPro(P.area.value).tom;
    if (k !== P.key) { P.key = k; if (lembrar(s.name).tom) guardar(s.name, { tom: null }); }
    clearTimeout(tGuarda); tGuarda = setTimeout(guardarJa, 600); estado(); pintar();
  };
  try {
    const c = await lerCifra(s, t => { if (P === eu) q('.cxEsp').textContent = t; });
    if (!c || P !== eu) return;
    const r = converter(c.entrada);
    P.vazia = !r.tipo; P.imagem = c.imagem; P.avisos = r.avisos;
    if (r.tipo) { P.modelo = r.modelo; P.ids = (c.entrada.compassos || []).map(m => m.id); }
    P.base = r.tipo ? escreverChordPro(r.modelo) : MODELO(r.modelo.titulo || semExt(s.name));
  } catch (e) {
    avisarErro('cifra-texto', e);
    if (P !== eu) return;
    P.vazia = true; P.base = MODELO(semExt(s.name));
  }
  const meu = store.get(CHAVE + s.name);
  P.area.value = meu ?? P.base; P.key = lerChordPro(P.area.value).tom; P.pronto = true;
  P.edit.disabled = false; q('[data-a=baixar]').disabled = false;
  pintar();
  estado();
  /* com a música pausada no meio, o texto já abre no lugar em que ela está */
  setFollow(now() + 1500);
}
function baixar(nome, txt, tom) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
  a.download = semExt(nome) + (tom ? ' (tom ' + tom + ')' : '') + '.cho'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10e3);
  flash('Cifra baixada em texto (ChordPro).');
}
export function iniciarCifraTexto() {
  botao();
  $('txtBtn').onclick = () => { if (P) fecharTexto(); else abrirTexto(); };
  /* correção ou tom que chegou da conta (outro aparelho) com o painel aberto: sem isto, a próxima letra digitada aqui
     apagaria a de lá. O que ainda está sendo escrito aqui vale mais. */
  observarStore((k, v) => {
    if (gravando || !P?.pronto || tGuarda || (k !== CHAVE + P.s.name && k !== CHAVE_TOM + P.s.name)) return;
    if (k === CHAVE + P.s.name) { P.area.value = v ?? P.base; P.key = lerChordPro(P.area.value).tom; }
    pintar(); estado(); memUi();
  });
  addEventListener('pagehide', guardarJa);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarJa(); });
}
