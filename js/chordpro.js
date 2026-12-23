// Cifra em texto editável, no formato ChordPro (chordpro.org): ler, escrever e mostrar.
// Funções puras (sem DOM): dá para testar direto no Node (tests/unit).
import { esc } from './util.js';
import { ehAcorde } from './acordes.js';

/* ---------- O modelo ----------
   { titulo, artista, composicao, tom, compasso, bpm, blocos: [
       { tipo: 'secao', texto }                      [Refrão], Canto…  → {comment: Refrão}
       { tipo: 'linha', partes: [{ ac, txt }] }      letra com acordes → [C]Letra [G7]aqui (ac = '' quando não há acorde)
       { tipo: 'vazia' }                             linha em branco entre as estrofes
       { tipo: 'tab', linhas: [texto] }              tablatura          → {start_of_tab} … {end_of_tab}
       { tipo: 'grade', linhas: [{ antes, depois, comps: [{ ini, volta, acs, igual, fim }] }] }
     ] }
   Na grade, cada item de `comps` é um compasso: `ini` = '|', '||' ou '|:' (abre repetição); `volta` = '1', '2', '1,2' (casa);
   `acs` = acordes; `igual` = repete o compasso anterior (%); `fim` = '|', '||', ':|' (fecha repetição) ou '|.' (fim da música).
   `antes` e `depois` são os textos nas margens da linha ("Canto", "Ao 𝄋 e ⊕"). */

const META = { titulo: 'title', artista: 'artist', composicao: 'composer', tom: 'key', compasso: 'time', bpm: 'tempo' };
const APELIDO = { t: 'title', st: 'artist', subtitle: 'artist', c: 'comment', ci: 'comment', cb: 'comment', comment_italic: 'comment', comment_box: 'comment',
  sot: 'start_of_tab', eot: 'end_of_tab', sog: 'start_of_grid', eog: 'end_of_grid', soc: 'start_of_chorus', eoc: 'end_of_chorus', sov: 'start_of_verse', eov: 'end_of_verse', sob: 'start_of_bridge', eob: 'end_of_bridge' };
const RE_BARRA = /^(?::?\|{1,2}:?\.?|:\|\||\|\|:)(\d(?:,\d)*\.?>?)?$/;
export const ehBarra = t => RE_BARRA.test(t);
/* chaves e colchetes têm significado no formato: dentro de um texto comum eles viram parênteses */
const semChave = t => String(t).replace(/[{]/g, '(').replace(/[}]/g, ')');
const semColchete = t => semChave(t).replace(/\[/g, '(').replace(/\]/g, ')');

/* ---------- Escrever ---------- */
export function linhaDeGrade(l) {
  const out = [];
  l.comps.forEach((c, i) => {
    const ant = l.comps[i - 1];
    let b = c.ini || '|';
    if (ant) {
      const f = ant.fim || '|';
      b = f === ':|' && b === '|:' ? ':|:' : f === ':|' ? ':|' : b !== '|' ? b : f;
    }
    if (c.volta) b = (b === '||' ? '|' : b) + c.volta;
    out.push(b, c.igual ? '%' : c.acs.length ? c.acs.join(' ') : '.');
  });
  out.push(l.comps.at(-1)?.fim || '|');
  return (l.antes ? semChave(l.antes).replace(/\|/g, '/') + ' ' : '') + out.join(' ') + (l.depois ? ' ' + semChave(l.depois).replace(/\|/g, '/') : '');
}
export const linhaDeLetra = b => b.partes.map(p => (p.ac ? '[' + p.ac + ']' : '') + semColchete(p.txt)).join('').trimEnd();
export function escreverChordPro(m) {
  const out = [];
  for (const [k, d] of Object.entries(META)) if (m[k]) out.push('{' + d + ': ' + semChave(m[k]) + '}');
  if (out.length) out.push('');
  for (const b of m.blocos) {
    if (b.tipo === 'vazia') { if (out.at(-1) !== '') out.push(''); }
    else if (b.tipo === 'secao') out.push('{comment: ' + semChave(b.texto) + '}');
    else if (b.tipo === 'linha') out.push(linhaDeLetra(b));
    else if (b.tipo === 'tab') out.push('{start_of_tab}', ...b.linhas, '{end_of_tab}');
    else if (b.tipo === 'grade') out.push('{start_of_grid}', ...b.linhas.map(linhaDeGrade), '{end_of_grid}');
  }
  while (out.at(-1) === '') out.pop();
  return out.join('\n') + '\n';
}

/* ---------- Ler ----------
   Nunca falha: linha que não dá para entender fica como letra. `avisos` traz [{ linha, texto }] do que parece erro de
   digitação (acorde desconhecido, chave ou colchete sem fechar), para o editor mostrar. */
export function lerChordPro(txt) {
  const m = { titulo: '', artista: '', composicao: '', tom: '', compasso: '', bpm: '', blocos: [] }, avisos = [];
  let modo = '', bloco = null;
  const linhas = String(txt).replace(/\r\n?/g, '\n').split('\n');
  linhas.forEach((ln, i) => {
    const d = /^\s*\{\s*([\w-]+)(?:\s*[: ]\s*(.*?))?\s*\}\s*$/.exec(ln);
    if (d) {
      const nome = APELIDO[d[1].toLowerCase()] || d[1].toLowerCase(), v = d[2] || '';
      const k = Object.keys(META).find(k => META[k] === nome);
      if (k) m[k] = m[k] && k !== 'tom' ? m[k] + ', ' + v : v;
      else if (nome === 'comment') m.blocos.push({ tipo: 'secao', texto: v });
      else if (nome === 'start_of_tab') { modo = 'tab'; m.blocos.push(bloco = { tipo: 'tab', linhas: [] }); }
      else if (nome === 'start_of_grid') { modo = 'grade'; m.blocos.push(bloco = { tipo: 'grade', linhas: [] }); }
      else if (nome.startsWith('start_of_')) { const r = /label\s*=\s*"([^"]*)"/.exec(v)?.[1] || v; if (r) m.blocos.push({ tipo: 'secao', texto: r }); }
      else if (nome.startsWith('end_of_')) { modo = ''; bloco = null; }
      return;
    }
    if (modo === 'tab') { bloco.linhas.push(ln); return; }
    if (modo === 'grade') { if (ln.trim()) bloco.linhas.push(lerGrade(ln, a => avisos.push({ linha: i + 1, texto: a }))); return; }
    if (/^#/.test(ln)) return; /* comentário do arquivo */
    if (!ln.trim()) { if (m.blocos.length && m.blocos.at(-1).tipo !== 'vazia') m.blocos.push({ tipo: 'vazia' }); return; }
    if (/^\s*\{/.test(ln) && !/\}/.test(ln)) avisos.push({ linha: i + 1, texto: 'falta fechar a chave }' });
    m.blocos.push({ tipo: 'linha', partes: lerLinha(ln, a => avisos.push({ linha: i + 1, texto: a })) });
  });
  while (m.blocos.at(-1)?.tipo === 'vazia') m.blocos.pop();
  if (modo) avisos.push({ linha: linhas.length, texto: modo === 'tab' ? 'falta {end_of_tab}' : 'falta {end_of_grid}' });
  return { ...m, avisos };
}
function lerLinha(ln, avisa) {
  const partes = [];
  let resto = ln, ac = '';
  for (;;) {
    const m = /^([^\[]*)\[([^\]]*)\]/.exec(resto);
    if (!m) break;
    if (ac || m[1]) partes.push({ ac, txt: m[1] });
    ac = m[2].trim();
    if (ac && !ehAcorde(ac)) avisa('acorde desconhecido: ' + ac);
    resto = resto.slice(m[0].length);
  }
  if (resto.includes('[')) avisa('falta fechar o colchete ]');
  if (ac || resto) partes.push({ ac, txt: resto });
  return partes;
}
function lerGrade(ln, avisa) {
  const tk = ln.trim().split(/\s+/);
  const p = tk.findIndex(ehBarra), u = tk.findLastIndex(ehBarra);
  if (p < 0) return { antes: tk.join(' '), depois: '', comps: [] };
  const l = { antes: tk.slice(0, p).join(' '), depois: tk.slice(u + 1).join(' '), comps: [] };
  let c = null;
  for (let i = p; i <= u; i++) {
    const t = tk[i];
    if (!ehBarra(t)) {
      if (t === '%' || t === '%%') c.igual = true;
      else if (t !== '.' && t !== '/') for (const a of t.split('~')) if (a) { c.acs.push(a); if (!ehAcorde(a)) avisa('acorde desconhecido: ' + a); }
      continue;
    }
    if (c) c.fim = /^:/.test(t) ? ':|' : /\.$/.test(t) && !/\d/.test(t) ? '|.' : /^\|\|/.test(t) && !/:$/.test(t) ? '||' : '|';
    if (i === u) break;
    const v = /\d(?:,\d)*/.exec(t);
    c = { ini: /:$/.test(t.replace(/\d.*$/, '')) ? '|:' : /^\|\|/.test(t) ? '||' : '|', volta: v ? v[0] : '', acs: [], igual: false, fim: '|' };
    l.comps.push(c);
  }
  return l;
}

/* todos os acordes da cifra, na ordem em que aparecem */
export const acordesDoModelo = m => m.blocos.flatMap(b => b.tipo === 'linha' ? b.partes.map(p => p.ac) : b.tipo === 'grade' ? b.linhas.flatMap(l => l.comps.flatMap(c => c.acs)) : []).filter(Boolean);

/* ---------- Mostrar ----------
   HTML da cifra: cada acorde fica em cima da sílaba dele, e a linha quebra entre as palavras em tela estreita sem
   separar o acorde da letra. `rotulo` troca o que aparece no lugar do acorde (os graus, js/campo.js). */
export function htmlDaCifra(m, rotulo = ac => ac) {
  const out = [];
  if (m.titulo) out.push('<h2>' + esc(m.titulo) + '</h2>');
  const sub = [m.artista, m.composicao && 'Composição: ' + m.composicao].filter(Boolean);
  if (sub.length) out.push('<p class="cxSub">' + sub.map(esc).join('<br>') + '</p>');
  const inf = [m.tom && 'Tom: <b>' + esc(m.tom) + '</b>', m.compasso && 'Compasso: <b>' + esc(m.compasso) + '</b>', m.bpm && '<b>' + esc(m.bpm) + '</b> BPM'].filter(Boolean);
  if (inf.length) out.push('<p class="cxInf">' + inf.join(' · ') + '</p>');
  for (const b of m.blocos) {
    if (b.tipo === 'vazia') out.push('<div class="cxVz"></div>');
    else if (b.tipo === 'secao') out.push('<h3>' + esc(b.texto) + '</h3>');
    else if (b.tipo === 'tab') out.push('<pre class="cxTab">' + esc(b.linhas.join('\n')) + '</pre>');
    else if (b.tipo === 'linha') out.push(htmlLinha(b.partes, rotulo));
    else if (b.tipo === 'grade') out.push('<div class="cxGrade">' + juntarLinhas(b.linhas).map(l => htmlGrade(l, rotulo)).join('') + '</div>');
  }
  return out.join('\n');
}
/* data-ac é o que faz o diagrama abrir em cima do acorde (js/dicionario.js); o que não é acorde fica sem */
const negrito = (ac, rotulo) => '<b' + (ehAcorde(ac) ? ' data-ac="' + esc(ac) + '"' : '') + '>' + esc(ehAcorde(ac) ? rotulo(ac) : ac) + '</b>';
/* o acorde opcional "(Dm7)" das margens da grade também é acorde */
const margem = (t, rotulo) => esc(t.split(/(\s+)/).map(p => p.replace(/^\((.+)\)$/, (tudo, a) => ehAcorde(a) ? '(' + rotulo(a) + ')' : tudo)).join(''));
function htmlLinha(partes, rotulo) {
  if (!partes.some(p => p.ac)) return '<p class="cxL">' + esc(partes.map(p => p.txt).join('')) + '</p>';
  const soAcorde = !partes.some(p => p.txt.trim());
  /* a palavra não se parte: os pedaços de uma mesma palavra ficam dentro de um .cxP */
  let h = '', aberto = false;
  const abre = () => { if (!aberto) { h += '<span class="cxP">'; aberto = true; } }, fecha = () => { if (aberto) { h += '</span>'; aberto = false; } };
  for (const p of partes) {
    const ped = p.txt.match(/\s+|\S+\s*/g) || [''];
    ped.forEach((t, i) => {
      abre();
      h += '<span class="cxS">' + negrito(i ? '' : p.ac, rotulo) + '<i>' + esc(t) + '</i></span>';
      if (/\s$/.test(t)) fecha();
    });
  }
  fecha();
  return '<p class="cxL cxA' + (soAcorde ? ' cxSo' : '') + '">' + h + '</p>';
}
/* linhas seguidas sem texto nas margens viram uma só na tela: os compassos correm em fileiras de 8 ou de 4 */
function juntarLinhas(ls) {
  const out = [];
  for (const l of ls) { const u = out.at(-1); if (u && !l.antes && !u.depois) { u.comps = u.comps.concat(l.comps); u.depois = l.depois; } else out.push({ ...l }); }
  return out;
}
function htmlGrade(l, rotulo) {
  const cs = l.comps.map((c, i) => {
    const cl = ['cxC', c.ini === '|:' && 'cxAb', c.fim === ':|' && 'cxFe', c.ini === '||' && 'cxDu', c.fim === '||' && 'cxDf', c.fim === '|.' && 'cxFim'].filter(Boolean).join(' ');
    return '<span class="' + cl + '">' + (c.volta ? '<em>' + esc(c.volta.replace(/,/g, '. ')) + '.</em>' : '') + (c.igual ? '<b class="cxIg" title="Repete o compasso anterior">%</b>' : c.acs.map(a => negrito(a, rotulo)).join(' ')) + '</span>';
  }).join('');
  return '<div class="cxGL">' + (l.antes ? '<small>' + margem(l.antes, rotulo) + '</small>' : '') + '<div class="cxCs">' + cs + '</div>' + (l.depois ? '<small class="cxDp">' + margem(l.depois, rotulo) + '</small>' : '') + '</div>';
}
