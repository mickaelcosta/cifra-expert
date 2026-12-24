// Cifra em texto: junta o que foi lido do PDF, converte (conversor.js) e mostra num painel por cima da cifra, onde dá
// para corrigir e mudar o tom (transpor.js). O texto corrigido (ce_texto:) e o tom (ce_tom:) ficam guardados por cifra e
// nunca mudam o PDF.
import { $, store, observarStore } from './util.js';
import { avisarErro } from './erros.js';
import { tomDaPasta, semExt } from './nomes.js';
import { lembrar, guardar } from './memoria.js';
import { grauDoAcorde } from './campo.js';
import { pararAnotar } from './anotacoes.js';
import { S, curPath, flash, memUi, now, setFollow, rolagemAMao, setMarking, setEditing, zoomUi } from './app.js';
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
export function fecharTexto() { if (!P) return; guardarJa(); clearTimeout(tInfo); P.el.remove(); P = null; botao(); }
/* o botão diz para onde vai, não onde está: por isso não tem aria-pressed nem cor de ligado ("PDF" aceso pareceria o contrário) */
const botao = () => {
  $('txtBtn').querySelector('span').textContent = P ? 'PDF' : 'TEXTO';
  $('txtBtn').setAttribute('aria-label', P ? 'Ver o PDF' : 'Ver em texto');
  $('txtBtn').title = P ? 'Volta para o PDF da cifra' : 'Mostra a cifra convertida em texto, que dá para corrigir e mudar de tom';
  zoomUi(); avisoTom();
};
/* ---------- Tamanho da letra ----------
   Vale para todas as cifras e fica só neste aparelho (não vai para a conta): a letra boa no celular é grande demais no
   computador. O css multiplica por --lt; os tamanhos lá dentro são em em, e as colunas da grade diminuem junto. */
const LETRAS = [70, 80, 90, 100, 110, 125, 150, 175, 200, 250];
export const letraPct = () => { const v = +store.get('ce_letra'); return v >= LETRAS[0] && v <= LETRAS.at(-1) ? v : 100; };
/* d = 1 ou -1 anda um passo; d = 0 usa a porcentagem digitada */
export function mudarLetra(d, pct = 0) {
  if (!P) return;
  const c = letraPct(), v = d > 0 ? LETRAS.find(x => x > c) ?? LETRAS.at(-1) : d < 0 ? LETRAS.findLast(x => x < c) ?? LETRAS[0] : pct > 0 ? Math.max(LETRAS[0], Math.min(LETRAS.at(-1), Math.round(pct))) : c;
  /* a linha que está no topo continua no topo: senão a pessoa perde o lugar a cada toque */
  const topo = P.folha.getBoundingClientRect().top, el = P.folha.scrollTop > 0 && [...P.folha.querySelectorAll('h3,.cxTab,.cxL,.cxC')].find(e => e.getBoundingClientRect().bottom > topo), y = el && el.getBoundingClientRect().top;
  store.set('ce_letra', v === 100 ? null : String(v));
  P.el.style.setProperty('--lt', v / 100);
  if (el) P.folha.scrollTop += el.getBoundingClientRect().top - y;
  zoomUi();
}
/* ---------- Aviso do tom ----------
   Quem mudou o tom no texto e voltou para o PDF tocaria no tom errado sem perceber: o PDF nunca muda. */
export function avisoTom() {
  const n = S && !P ? +store.get(CHAVE_TOM + S.name) || 0 : 0;
  $('avTom').hidden = !n;
  if (!n) return;
  const { tom } = cifraNoTom();
  const b = document.createElement('b'); b.textContent = tom;
  $('avTomTx').replaceChildren('PDF no tom original', ...tom ? [', ', b] : []);
  $('avTomIr').textContent = 'Ver ' + (tom ? 'em ' + tomMudado(tom, n) : contar(n) + (n > 0 ? ' acima' : ' abaixo'));
}
/* ---------- Imprimir ----------
   Uma cópia limpa da cifra, no tom escolhido e com as correções, que só existe na impressão (css: .cxPapel). Devolve false
   quando não há cifra em texto para imprimir, e aí o app imprime o PDF. */
export function imprimirTexto() {
  if (!P) return false;
  if (!P.pronto) { P.imprimir = true; return true; } /* ainda convertendo: imprime quando terminar */
  if (soModelo()) return false;
  document.querySelector('.cxPapel')?.remove();
  /* não usa semitons(): com o editor aberto ele diz 0, e no papel vale o tom escolhido */
  const n = +store.get(CHAVE_TOM + P.s.name) || 0, orig = tomDe(P.s.name, P.area.value).tom, tom = tomMudado(orig, n), m = lerChordPro(transpor(P.area.value, n, lembrar(P.s.name).tom));
  if (tom) m.tom = tom + (n ? ' (original: ' + orig + ')' : '');
  const el = document.createElement('div'), titulo = document.title;
  el.className = 'cxFolha cxPapel'; el.innerHTML = htmlDaCifra(m, graus && tom ? a => grauDoAcorde(a, tom) : undefined);
  document.body.append(el);
  /* o navegador sugere o título da página como nome do PDF */
  document.title = semExt(P.s.name) + (n && tom ? ' (tom ' + tom + ')' : '');
  document.documentElement.classList.add('imprimindo');
  addEventListener('afterprint', () => { document.documentElement.classList.remove('imprimindo'); document.title = titulo; el.remove(); }, { once: true });
  window.print();
  return true;
}
export function baixarTexto() { if (P?.pronto) baixar(P.s.name, noTom(), semitons() && tomNaTela()); }

const MODELO = n => '{title: ' + n + '}\n\n{comment: Intro}\n[C]Escreva a letra com os [G7]acordes entre colchetes\n';
let tInfo = 0, tGuarda = 0, gravando = false; /* gravando = a mudança no store é deste painel, e não da conta */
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
  avisoTom();
}
function estado() {
  if (!P) return;
  const meu = store.get(CHAVE + P.s.name) != null;
  P.volta.hidden = !meu;
  P.info.textContent = P.cheio ? 'Navegador sem espaço: as suas mudanças somem ao fechar.' : P.editando ? (tGuarda ? 'Guardando…' : +store.get(CHAVE_TOM + P.s.name) ? 'Você edita no tom original. “Pronto” volta ao tom escolhido.' : meu ? 'Suas mudanças estão guardadas.' : 'O que você mudar fica guardado nesta cifra.')
    : meu ? 'Com as suas correções.' : P.vazia ? '' : P.imagem ? 'Acordes lidos da imagem. Confira com o PDF.' : 'Convertida do PDF. Confira com o original.';
  /* no celular o recado aparece por alguns segundos, para a cifra ficar com a altura (css: .cxBar small.on) */
  P.info.classList.add('on'); clearTimeout(tInfo);
  if (!P.cheio) tInfo = setTimeout(() => P?.info.classList.remove('on'), 5000);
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
  el.style.setProperty('--lt', letraPct() / 100);
  $('view').append(el); botao(); rolagemAMao(P.folha);
  let certeza = 0;
  el.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'fechar') fecharTexto();
    else if (a === 'editar') { editar(!P.editando); if (P.editando) P.area.focus({ preventScroll: true }); }
    else if (a === 'graus') mudarGraus(!graus);
    else if (a === 'baixar') baixarTexto();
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
  if (P.imprimir) imprimirTexto();
}
function baixar(nome, txt, tom) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
  a.download = semExt(nome) + (tom ? ' (tom ' + tom + ')' : '') + '.cho'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10e3);
  flash('Cifra baixada em texto (ChordPro).');
}
export function iniciarCifraTexto() {
  botao();
  $('txtBtn').onclick = () => { if (P) fecharTexto(); else abrirTexto(); };
  $('vPdf').onclick = fecharTexto; $('avTomIr').onclick = abrirTexto;
  /* correção ou tom que chegou da conta (outro aparelho) com o painel aberto: sem isto, a próxima letra digitada aqui
     apagaria a de lá. O que ainda está sendo escrito aqui vale mais. */
  observarStore((k, v) => {
    if (S && !P && (k === CHAVE + S.name || k === CHAVE_TOM + S.name)) avisoTom();
    if (gravando || !P?.pronto || tGuarda || (k !== CHAVE + P.s.name && k !== CHAVE_TOM + P.s.name)) return;
    if (k === CHAVE + P.s.name) { P.area.value = v ?? P.base; P.key = lerChordPro(P.area.value).tom; }
    pintar(); estado(); memUi();
  });
  addEventListener('pagehide', guardarJa);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarJa(); });
}
