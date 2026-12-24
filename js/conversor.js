// Converte o que foi lido do PDF (textos com posição e compassos) na cifra em texto editável (modelo de chordpro.js).
// Funções puras (sem DOM): dá para testar direto no Node (tests/unit). Quem junta os dados é js/cifra-texto.js.
import { ehAcorde, arrumarAcorde } from './acordes.js';
import { itensDeDiagrama } from './linhas-de-diagrama.js';

/* Entrada: {
     paginas: [{ w, h }] em pontos,
     itens: [{ pi, x, y, h, w, s, f }]  texto do PDF: página, esquerda, linha de base, altura, largura, texto e fonte.
              Marcas de quem leu a imagem: f: 'lido' = acorde lido do desenho (leitor.js), igual: true = "%", sinal: true = #, b ou °
              desenhado (desenhos.js), texto: true = palavra do OCR que não pode virar acorde,
     simbolos: [{ pi, type: 'segno' | 'coda', x0, x1, y0, y1 }]  desenhos achados na página, em fração dela,
     compassos: M do scoreModel() (partitura.js), ou null quando não há pautas,
     imagem                               true = cifra escaneada, lida por leitor.js e pelo OCR,
     compasso, bpm, tom, nome             o que o app já sabe (fórmula lida, andamento, tom da pasta, nome do arquivo) }
   Saída: { modelo, tipo: 'letra' | 'grade' | '', avisos: [texto], pontos }; tipo '' = não achou acordes.
   Cada bloco (letra) e cada compasso (grade) do modelo leva `pf`, a altura dele no PDF (página + fração), e o compasso leva
   também o `id` do scoreModel(): é o que a rolagem com a música usa (guia-texto.js). O texto ChordPro não guarda isso.
   pontos = [{ pi, x, x1, y, h, ac }]: onde cada acorde está escrito na página, na ordem de leitura. */
export function converter(e) {
  /* PDF recortado: o que ficou fora do papel não aparece para quem lê */
  const itens = e.itens.filter(t => t.s && t.s.trim() && t.y > t.h * 0.5 && t.y - t.h < (e.paginas[t.pi]?.h ?? 1e9));
  const r = e.compassos?.length ? grade({ ...e, itens }) : letra({ ...e, itens });
  const m = r.modelo;
  m.tom ||= e.tom || ''; m.compasso ||= e.compasso || ''; m.bpm ||= e.bpm ? String(e.bpm) : '';
  if (!m.titulo && e.nome) m.titulo = e.nome;
  return r;
}
const mediana = (v, d = 0) => v.length ? v.slice().sort((a, b) => a - b)[v.length >> 1] : d;
const vazio = () => ({ titulo: '', artista: '', composicao: '', tom: '', compasso: '', bpm: '', blocos: [] });

/* ---------- Cifra com letra: linha de acordes em cima da linha de letra ---------- */

/* largura relativa de cada letra nas fontes comuns, para achar a sílaba embaixo do acorde quando a fonte não é de largura fixa */
const larg = c => /[ijl.,;:'!|I ()\[\]]/.test(c) ? 0.55 : /[ftr\-]/.test(c) ? 0.7 : /[mwMW]/.test(c) ? 1.6 : /[A-ZÀ-Ý]/.test(c) ? 1.3 : 1;
/* o que pode aparecer no meio de uma linha de acordes sem ser acorde: (2x), |, /, %, traços, parênteses */
const ENFEITE = /^(?:[|/%()[\].,\-–…:^]+|\d+(?:-\d+)+|\(?\d{1,2}\s?[xX×]\)?|[xX×]\d{1,2}|I)$/;
const RE_TAB = /^\s*(?:[EADGBeadgb]\s?[|:]|\|)[-\d|hpbr/\\~xX()^s\s.*]{6,}$/;
const RE_SECAO = /^\[\s*([^\]]+?)\s*\]\s*/;

/* palavras de uma linha, com a posição de cada uma (um item do PDF pode trazer a linha inteira) */
function palavras(itens) {
  const out = [];
  for (const t of itens) {
    const ch = [...t.s], tot = ch.reduce((n, c) => n + larg(c), 0) || 1, fixa = t.fixa;
    let x = t.x, p = null;
    for (const c of ch) {
      const w = fixa ? t.w / ch.length : t.w * larg(c) / tot;
      if (/\s/.test(c)) p = null;
      else { if (!p) out.push(p = { x, h: t.h, f: t.f, s: '' }); p.s += c; p.x1 = x + w; }
      x += w;
    }
  }
  return out;
}
function linhas(itens) {
  const rows = [];
  for (const t of itens.slice().sort((a, b) => a.pi - b.pi || a.y - b.y || a.x - b.x)) {
    const r = rows.at(-1);
    if (r && r.pi === t.pi && Math.abs(t.y - r.y) <= Math.max(2, t.h * 0.35)) r.it.push(t);
    else rows.push({ pi: t.pi, y: t.y, h: t.h, it: [t] });
  }
  for (const r of rows) { r.it.sort((a, b) => a.x - b.x); r.h = Math.max(...r.it.map(t => t.h)); }
  return rows;
}
const textoDe = r => { let t = '', fim = -1e9; for (const p of palavras(r.it)) { t += (t && p.x - fim > p.h * 0.12 ? ' ' : '') + p.s; fim = p.x1; } return t.trim(); };

function letra(e) {
  const m = vazio(), avisos = [];
  /* os desenhos dos acordes não são música: sairiam como acordes e números soltos no texto */
  const diag = itensDeDiagrama(e.itens);
  if (diag.size) e = { ...e, itens: e.itens.filter(t => !diag.has(t)) };
  /* topo da linha, igual ao pf das linhas de readRows (partitura.js) */
  const pf = r => r.pi + Math.max(0, (r.y - r.h) / (e.paginas[r.pi]?.h || 1e9));
  /* fonte de largura fixa (Cifra Club): todos os textos dela têm a mesma largura por letra */
  const porFonte = new Map();
  for (const t of e.itens) if (t.s.length > 0) { if (!porFonte.has(t.f)) porFonte.set(t.f, []); porFonte.get(t.f).push([t.w / [...t.s].length / t.h, t.s]); }
  const fixas = new Set();
  for (const [f, v] of porFonte) {
    const r = v.map(x => x[0]), md = mediana(r);
    if (new Set(v.map(x => x[1]).join('')).size >= 3 && r.every(x => Math.abs(x - md) < 0.02)) fixas.add(f);
  }
  const letras = f => (porFonte.get(f) || []).reduce((n, x) => n + x[1].length, 0);
  const totFixa = [...fixas].reduce((n, f) => n + letras(f), 0), usaFixa = totFixa > 150;
  /* tamanho do corpo do texto: o da maior parte das letras */
  const porH = new Map();
  for (const t of e.itens) if (!usaFixa || fixas.has(t.f)) porH.set(Math.round(t.h * 2) / 2, (porH.get(Math.round(t.h * 2) / 2) || 0) + t.s.length);
  const corpo = [...porH].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
  for (const t of e.itens) t.fixa = fixas.has(t.f);
  let rows = linhas(e.itens);

  /* cabeçalho: tudo o que vem antes da primeira linha do corpo */
  const doCorpo = r => r.it.some(t => (!usaFixa || t.fixa) && Math.abs(t.h - corpo) < corpo * 0.15);
  const ini = rows.findIndex(r => doCorpo(r) && !/^\s*tom\s*:/i.test(textoDe(r)));
  const cab = rows.slice(0, Math.max(0, ini)); rows = rows.slice(Math.max(0, ini));
  cab.sort((a, b) => a.pi - b.pi || a.y - b.y);
  const hs = [...new Set(cab.map(r => Math.round(r.h)))].sort((a, b) => b - a);
  for (const r of cab) {
    const t = textoDe(r);
    let c;
    if ((c = /^tom\s*:\s*(\S+)/i.exec(t))) { if (ehAcorde(c[1])) m.tom = arrumarAcorde(c[1]); }
    else if ((c = /^composi[çc][ãa]o(?:\s+de)?\s*:?\s*(.+)/i.exec(t))) m.composicao = c[1];
    else if (Math.round(r.h) === hs[0] && r.h > corpo * 1.15) m.titulo = (m.titulo ? m.titulo + ' ' : '') + t;
    else if (Math.round(r.h) === hs[1] && r.h > corpo * 1.15) m.artista = (m.artista ? m.artista + ' ' : '') + t;
    else if (t && !/^\d+$/.test(t)) m.blocos.push({ tipo: 'secao', texto: t, pf: pf(r) });
  }
  if (!m.artista) { const p = /^(.+?)\s+[-–]\s+(.+)$/.exec(m.titulo); if (p) { m.titulo = p[1]; m.artista = p[2]; } }

  /* o que está em outra fonte ou tamanho (rodapé, diagrama que itensDeDiagrama não reconheceu) fica de fora */
  if (usaFixa) rows = rows.map(r => ({ ...r, it: r.it.filter(t => t.fixa && Math.abs(t.h - corpo) < corpo * 0.2) })).filter(r => r.it.length);
  if (!rows.length) return { modelo: m, tipo: '', avisos, pontos: [] };
  const cw = usaFixa ? mediana(rows.flatMap(r => r.it).map(t => t.w / [...t.s].length)) : corpo * 0.5;
  const x0 = Math.min(...rows.flatMap(r => r.it).filter(t => t.x > 0).map(t => t.x));
  const passo = mediana(rows.slice(1).map((r, i) => r.pi === rows[i].pi ? r.y - rows[i].y : 0).filter(d => d > 0 && d < corpo * 2.6), corpo * 1.6);
  /* fonte em que os acordes estão escritos (negrito no Cifra Club): decide as linhas que podem ser letra ou acorde ("A", "E") */
  const fAc = new Map();
  for (const r of rows) for (const p of palavras(r.it)) if (ehAcorde(p.s) && p.s.length > 1) fAc.set(p.f, (fAc.get(p.f) || 0) + 1);
  const fonteAc = [...fAc].sort((a, b) => b[1] - a[1])[0]?.[0];
  const outraLetra = usaFixa && rows.some(r => palavras(r.it).some(p => p.f !== fonteAc && p.s.length > 3));

  const linha = r => {
    let ps = palavras(r.it), sec = '';
    const t = textoDe(r), s = RE_SECAO.exec(t), so = /^(intro(?:du[çc][ãa]o)?|solo|final|refr[ãa]o|ponte)\s*:?$/i.exec(t);
    if (so) return { k: 'secao', r, sec: so[1][0].toUpperCase() + so[1].slice(1).toLowerCase() };
    if (RE_TAB.test(t)) return { k: 'tab', r, ps };
    if (s) { /* "[Intro] C  G7": o nome da parte e, se houver, os acordes dela */
      let n = 0; const alvo = s[0].replace(/\s/g, '').length;
      while (ps.length && n < alvo) n += ps.shift().s.length;
      sec = s[1];
      if (!ps.length) return { k: 'secao', r, sec };
    } else if ((!outraLetra || ps[0].f !== fonteAc) && /^(intro(?:du[çc][ãa]o)?|solo|final|refr[ãa]o|ponte)\s*[-:–]*$/i.test(ps[0].s + (/^[-:–]+$/.test(ps[1]?.s || '') ? ps[1].s : '')) && ps.length > 1) {
      sec = ps.shift().s.replace(/[-:–]+$/, ''); if (/^[-:–]+$/.test(ps[0].s)) ps.shift();
      sec = sec[0] + sec.slice(1).toLowerCase();
    }
    /* "( F  G  A ) (2x)" ou "(C)": parênteses em volta, sem fazer parte do acorde */
    const limpo = p => p.s.replace(/([^/])\/+$/, '$1').replace(/^[(\[]+(?=[A-G])/, '').replace(/^([^()]*)\)+$/, '$1').replace(/[,;.]+$/, '');
    const ac = p => ehAcorde(p.s) || ehAcorde(limpo(p));
    const n = ps.filter(ac).length;
    /* "F#7(4)  (frase)", "E7M (Frase 1)": recado entre parênteses ao lado dos acordes */
    let dentro = false; const recado = new Set();
    if (n && ps.some(p => ac(p) && p.s.length > 1)) for (const p of ps) { if (!ac(p) && /^\(/.test(p.s)) dentro = true; if (dentro && !ac(p)) recado.add(p); if (/\)$/.test(p.s)) dentro = false; }
    const enfeite = p => ENFEITE.test(p.s) || recado.has(p), enf = ps.filter(p => !ac(p) && enfeite(p)).length;
    /* todas as palavras são acordes; ou, com a fonte própria dos acordes, todas menos alguma escrita errado */
    const naFonte = outraLetra && ps.every(p => p.f === fonteAc || enfeite(p));
    let k = n && n + enf === ps.length ? 'ac' : naFonte && n >= ps.length / 2 ? 'ac' : 'letra';
    /* fora da fonte dos acordes, só "A" ou "E" sozinhos são letra da música; "C7/13  F" é acorde sem negrito */
    if (k === 'ac' && outraLetra && !ps.some(p => p.f === fonteAc) && !ps.some(p => p.s.length > 1 && ac(p))) k = 'letra';
    if (/^afina[çc][ãa]o|^capotraste/i.test(t)) return { k: 'info', r, t };
    /* dois acordes colados, sem espaço ("Bb7(13)Bb7") */
    if (k === 'ac') ps = ps.flatMap(p => {
      if (ac(p) || enfeite(p)) return [p];
      for (let i = p.s.length - 1; i > 0; i--) if (ehAcorde(p.s.slice(0, i)) && ehAcorde(p.s.slice(i))) { const x = p.x + (p.x1 - p.x) * i / p.s.length; return [{ ...p, s: p.s.slice(0, i), x1: x }, { ...p, s: p.s.slice(i), x }]; }
      return [p];
    });
    if (k === 'ac') for (const p of ps) if (!ac(p) && !enfeite(p)) avisos.push('acorde que não reconheci: ' + p.s);
    return { k, r, ps: k === 'ac' ? ps.flatMap(p => partirAcorde(p, limpo(p), recado.has(p))) : ps, sec };
  };
  const L = rows.map(linha);
  /* coluna de um ponto da página, na largura média de uma letra */
  const col = x => Math.max(0, Math.round((x - x0) / cw));
  /* fonte comum: a coluna não vale, porque cada letra tem uma largura; o espaço normal entre palavras é um só */
  if (!usaFixa) col.vao = (gap, h) => gap < h * 0.55 ? 1 : Math.round(gap / cw);
  const vz = () => { if (m.blocos.length && m.blocos.at(-1).tipo !== 'vazia') m.blocos.push({ tipo: 'vazia' }); };
  for (let i = 0; i < L.length; i++) {
    const a = L[i], ant = L[i - 1];
    if (ant && a.r.pi === ant.r.pi && a.r.y - ant.r.y > passo * 1.45) vz();
    if (a.k === 'info') { if (!/afina[çc][ãa]o:\s*E\s+A\s+D\s+G\s+B\s+E\s*$/i.test(a.t)) m.blocos.push({ tipo: 'secao', texto: a.t, pf: pf(a.r) }); continue; }
    if (a.sec) { if (a.k === 'secao') vz(); m.blocos.push({ tipo: 'secao', texto: a.sec, pf: pf(a.r) }); }
    if (a.k === 'secao') continue;
    if (a.k === 'tab') {
      const b = m.blocos.at(-1)?.tipo === 'tab' ? m.blocos.at(-1) : (m.blocos.push({ tipo: 'tab', linhas: [], pf: pf(a.r) }), m.blocos.at(-1));
      b.linhas.push(emColunas(a.ps, col, cw).texto.trimEnd()); continue;
    }
    if (a.k === 'letra') { m.blocos.push({ tipo: 'linha', partes: [{ ac: '', txt: emColunas(a.ps, col, cw).texto.trimEnd() }], pf: pf(a.r) }); continue; }
    /* linha de acordes: junta com a letra logo embaixo (a primeira da outra página, se o papel acabou no meio) */
    const b = L[i + 1], junto = b && b.k === 'letra' && !b.sec && !a.sec && (b.r.pi !== a.r.pi || b.r.y - a.r.y < passo * 1.45);
    if (junto) { m.blocos.push({ tipo: 'linha', partes: casar(a.ps, emColunas(b.ps, col, cw), cw), pf: pf(a.r) }); i++; }
    else m.blocos.push({ tipo: 'linha', partes: soAcordes(a.ps, cw), pf: pf(a.r) });
  }
  while (m.blocos.at(-1)?.tipo === 'vazia') m.blocos.pop();
  /* foto de partitura em que as pautas não foram achadas: o OCR traz só letras soltas, que virariam acordes falsos */
  if (e.itens.every(t => !t.f) && e.itens.filter(t => /\p{L}{3}/u.test(t.s)).length < 40) { m.blocos = []; return { modelo: m, tipo: '', avisos, pontos: [] }; }
  const total = m.blocos.reduce((n, b) => n + (b.partes || []).filter(p => p.ac).length, 0);
  const pontos = L.filter(a => a.k === 'ac').flatMap(a => a.ps.filter(p => p.ac && ehAcorde(p.ac)).map(p => ({ pi: a.r.pi, x: p.x, x1: p.x1, y: a.r.y, h: p.h, ac: p.ac })));
  return { modelo: m, tipo: total ? 'letra' : '', avisos, pontos };
}
/* "(C)" vira texto "(" + acorde + ")" */
function partirAcorde(p, s, rec) {
  if (ehAcorde(p.s)) return [{ ...p, ac: arrumarAcorde(p.s) }];
  if (!ehAcorde(s)) return [{ ...p, ac: rec || ENFEITE.test(p.s) ? '' : p.s }];
  const i = p.s.indexOf(s), out = [];
  if (i > 0) out.push({ ...p, s: p.s.slice(0, i), ac: '' });
  out.push({ ...p, s, ac: arrumarAcorde(s) });
  if (i + s.length < p.s.length && !/^\/+$/.test(p.s.slice(i + s.length))) out.push({ ...p, s: p.s.slice(i + s.length), ac: '', x: p.x1, cola: true });
  return out;
}
/* texto da linha com os espaços do papel; `xs` = posição de cada letra na página */
function emColunas(ps, col, cw) {
  let texto = ''; const xs = [];
  for (const p of ps) {
    const n = [...texto].length, ant = ps[ps.indexOf(p) - 1];
    const q = Math.max(col.vao && ant ? n + col.vao(p.x - ant.x1, p.h) : col(p.x), n ? n + 1 : 0);
    const deX = xs.length ? xs.at(-1) : p.x - (q + 1) * cw;
    for (let k = n; k < q; k++) { texto += ' '; xs.push(deX + (p.x - deX) * (k - n + 1) / (q - n + 1)); }
    const ch = [...p.s], w = (p.x1 - p.x) / ch.length;
    ch.forEach((c, k) => { texto += c; xs.push(p.x + w * k); });
  }
  return { texto, xs };
}
/* divide a letra nos pontos em que os acordes caem */
function casar(acs, lt, cw) {
  const ch = [...lt.texto], xs = lt.xs.slice(), fim = xs.length ? xs.at(-1) + cw : 0;
  const lugar = x => { let i = xs.findIndex(v => v >= x - cw * 0.45); return i < 0 ? xs.length + Math.max(0, Math.round((x - fim) / cw)) : i; };
  const partes = []; let pos = 0, ac = '';
  for (const p of acs) {
    let i = Math.max(lugar(p.x), pos);
    while (ch.length < i) ch.push(' ');
    const txt = ch.slice(pos, i).join('');
    if (!p.ac) { /* "(2x)" no fim da linha de acordes: vai para a letra, se ela já acabou ali */
      if (i >= xs.length && p.s !== '|') { ch.splice(i, 0, ...((i && ch[i - 1] !== ' ' ? ' ' : '') + p.s)); }
      continue;
    }
    if (ac || txt) partes.push({ ac, txt });
    ac = p.ac; pos = i;
  }
  partes.push({ ac, txt: ch.slice(pos).join('') });
  return partes;
}
/* linha só de acordes (introdução, solo): guarda os espaços entre eles e as marcas como "(2x)" */
function soAcordes(ps, cw) {
  const partes = [];
  ps.forEach((p, i) => {
    const prox = ps[i + 1], esp = prox ? (prox.cola ? '' : ' '.repeat(Math.max(1, Math.min(8, Math.round((prox.x - p.x1) / cw))))) : '';
    if (p.ac) partes.push({ ac: p.ac, txt: esp });
    else { const t = p.s === 'I' ? '|' : p.s; if (partes.length) partes.at(-1).txt += t + esp; else partes.push({ ac: '', txt: t + esp }); }
  });
  return partes;
}

/* ---------- Partitura e grade de compassos: os acordes de cada compasso ---------- */

/* fontes de música (Maestro, Petrucci, Sonata, Bravura…): as letras delas são desenhos. Nas antigas o código é o de uma
   letra comum ("&" = clave, "‘" = repete o compasso) ou o mesmo código em U+F000; nas novas (SMuFL), U+E000 em diante. */
const deMusica = c => { const n = c.charCodeAt(0); return n >= 0xF020 && n <= 0xF0FF ? String.fromCharCode(n - 0xF000) : c; };
function fontesDeMusica(itens) {
  const pt = new Map();
  for (const t of itens) {
    const p = pt.get(t.f) || { n: 0, m: 0 }; pt.set(t.f, p);
    p.n++;
    if (/^=+$/.test(t.s) && t.s.length > 2 || /[œ˙Œ‰≈»«ˆ\u0000-\u0008\u000e-\u001f\ue000-\uf0ff]/.test(t.s) || /^\s*[&‘“”{]\s*$/.test(t.s) || t.s === 'll') p.m++;
  }
  return new Set([...pt].filter(([, p]) => p.m >= Math.max(1, p.n * 0.2)).map(([f]) => f));
}
const SINAL = { '#': '#', 'b': 'b', '\ue262': '#', '\ue260': 'b', '\u266f': '#', '\u266d': 'b', 'º': '°', '°': '°', '\ue870': '°', 'Ý': '°', 'o': '°', 'ø': 'ø' };
const IGUAL = /^[‘Ô\ue500]$/;
const RE_NOTA = /^\(?[A-G][b#]?(?!(?!maj|min|dim|aug|sus|add)[a-z]{2,})/;
const RE_VOLTA = /^\s*\d(?:\s*[.,]\s*\d)*\s*\.?\s*$/;

/* junta os pedaços de cada acorde (a nota, o sustenido de outra fonte, o 7 pequeno em cima) e devolve [{ pi, x, x1, y, h, txt }] */
export function acharAcordes(itens, musica) {
  const ped = [], raizes = [];
  for (const t of itens) {
    if (t.texto || t.igual) continue;
    if (t.sinal) { ped.push(t); continue; }
    if (musica.has(t.f)) {
      const c = deMusica(t.s.trim()[0] || ' ');
      if ([...t.s.trim()].length === 1 && SINAL[c]) ped.push({ ...t, s: SINAL[c], sinal: true });
      continue;
    }
    if (!/^[\sA-Ga-zMSU0-9#b♯♭()+\-/°ºøo,Δ]+$/.test(t.s) && !SINAL[t.s.trim()]) continue;
    for (const p of palavras([t])) ped.push({ ...p, pi: t.pi, y: t.y, w: p.x1 - p.x });
  }
  ped.sort((a, b) => a.pi - b.pi || a.x - b.x);
  const usados = new Set(), out = [];
  for (const r of ped) if (!r.sinal && RE_NOTA.test(r.s) && !(usados.has(r))) raizes.push(r);
  for (const r of raizes) {
    if (usados.has(r)) continue;
    const meus = [r]; let txt = r.s, x1 = r.x + r.w, ult = r, alto = false;
    for (;;) {
      let p = null;
      for (const q of ped) {
        if (q.pi !== r.pi || usados.has(q) || meus.includes(q)) continue;
        /* o de baixo de dois números empilhados começa antes do fim do de cima (#11 sobre 7) */
        const embaixo = /^\d+$/.test(q.s) && /^\d+$/.test(ult.s) && Math.abs(q.x - ult.x) < ult.w * 0.6 && Math.abs(q.y - ult.y) > q.h * 0.5;
        if (q.x < x1 - r.h * 0.5 && !embaixo || q.x > x1 + r.h * 0.3 || q.y < r.y - r.h * 0.85 || q.y > r.y + r.h * 0.4 || q.h > r.h * (q.sinal ? 3.2 : 2)) continue;
        /* outra nota só entra depois da barra do baixo (C/E) */
        if (RE_NOTA.test(q.s) && !q.sinal && !/\/$/.test(txt)) continue;
        if (!p || q.x < p.x - 0.01) p = q;
      }
      if (!p) break;
      /* números empilhados (6 em cima do 9) → 6/9 */
      const pilha = /^\d+$/.test(p.s) && /^\d+$/.test(ult.s) && p.x < ult.x + ult.w * 0.6;
      /* sinal pequeno e levantado logo depois da nota é da extensão, não da nota: G com #11 em cima → G(#11), e com o 7 embaixo → G7(#11) */
      if (p.sinal && p.s !== '°' && /^[A-G][#b]?$/.test(txt) && p.y < r.y - r.h * 0.2 && p.h < r.h * 0.75) { txt += '(' + p.s; alto = true; }
      else if (alto && /\([#b]$/.test(txt) && /^\d+$/.test(p.s)) txt += p.s + ')';
      else if (alto && pilha && /\([#b]\d+\)$/.test(txt)) txt = txt.replace(/\([^(]*$/, p.s + '$&');
      else txt += (pilha ? '/' : '') + p.s;
      meus.push(p); ult = p; x1 = Math.max(x1, p.x + p.w);
    }
    const serve = txt => [txt, txt.replace(/^\(([^()]*(?:\([^()]*\))?[^()]*)\)?$/, '$1'), txt.replace(/^([^()]*)\)$/, '$1')].find(ehAcorde);
    let t = serve(txt);
    /* pegou uma palavra encostada ("D7 breque"): solta os pedaços do fim até sobrar o acorde */
    while (!t && meus.length > 1) { const f = meus.pop(); txt = txt.slice(0, txt.length - f.s.length).replace(/\/$/, ''); x1 = Math.max(...meus.map(p => p.x + p.w)); t = serve(txt); }
    if (!t) continue;
    meus.forEach(p => usados.add(p));
    out.push({ pi: r.pi, x: r.x, x1, y: r.y, h: r.h, f: r.f, txt: arrumarAcorde(t), bruto: t, meus });
  }
  /* baixo escrito embaixo do acorde, com um traço no meio (E7 sobre G#) → E7/G# */
  for (const b of out.slice()) {
    if (!/^[A-G][#b]?$/.test(b.txt)) continue;
    const a = out.find(a => a !== b && a.pi === b.pi && Math.abs(a.x - b.x) < b.h && b.y - a.y > b.h * 0.6 && b.y - a.y < b.h * 1.5 && Math.abs(a.h - b.h) < 1 && !a.txt.includes('/'));
    if (a) { a.txt += '/' + b.txt; a.meus.push(...b.meus); out.splice(out.indexOf(b), 1); }
  }
  return out;
}
/* letras de ensaio (A, B, C num quadrinho) também parecem acordes: fica quem está na letra e no tamanho dos acordes de verdade */
function separarEnsaio(acs) {
  const g = new Map(), ch = a => a.f + '/' + Math.round(a.h);
  for (const a of acs) { const v = g.get(ch(a)) || { n: 0, ext: 0 }; g.set(ch(a), v); v.n++; if (a.txt.length > 1) v.ext++; }
  const mx = Math.max(0, ...[...g.values()].map(v => v.ext));
  const bom = a => { if (a.f === 'lido') return true; const v = g.get(ch(a)); return v.ext > 0 && v.ext >= mx * 0.03 || !mx; };
  return { acordes: acs.filter(bom), ensaio: acs.filter(a => !bom(a)) };
}
function grade(e) {
  const m = vazio(), avisos = [], musica = fontesDeMusica(e.itens);
  const M = e.compassos.map(c => ({ ...c, acs: [], igual: false, antes: [], depois: [] }));
  const pag = e.paginas, sis = [...new Set(M.map(c => c.sys))].map(k => { const v = M.filter(c => c.sys === k); return { M: v, pi: v[0].pi, y0: v[0].fy0 * pag[v[0].pi].h, y1: v[0].fy1 * pag[v[0].pi].h, hp: ((v[0].fyp || v[0].fy1) - v[0].fy0) * pag[v[0].pi].h }; });
  const temNotas = e.itens.some(t => musica.has(t.f) && /[œ\uf0cf\ue0a4]/.test(t.s));

  /* sistema de um ponto: dentro da pauta, ou a pauta logo abaixo (o acorde de partitura fica em cima) */
  const sistema = (pi, y) => {
    let b = null, bd = 1e9;
    for (const s of sis) {
      if (s.pi !== pi) continue;
      const hh = s.hp, d = y >= s.y0 - 1 && y <= s.y1 + (s.y1 - s.y0 > hh * 1.5 ? 1 : hh * 0.35) ? 0 : y < s.y0 ? s.y0 - y : (y - s.y1) * 2.5;
      if (d < bd && d < Math.max(hh * 2.6, 60)) { bd = d; b = s; }
    }
    return b;
  };
  /* ordem escrita entre duas pautas ("D.S. al Coda"): é da pauta que estiver mais perto, em cima ou embaixo */
  const maisPerto = (pi, y) => sis.filter(s => s.pi === pi).map(s => [s, y < s.y0 ? s.y0 - y : Math.max(0, y - s.y1)]).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  const compasso = (s, x) => {
    const W = pag[s.pi].w, fx = x / W;
    if (fx < s.M[0].fx1) return s.M[0];
    return s.M.find(c => fx < c.fx1) || s.M.at(-1);
  };
  /* letra de ensaio, "Canto", "Refrão": ficam em cima da barra do compasso que começa, muitas vezes um pouco antes dela */
  const comeca = (s, x, h) => { const c = compasso(s, x), k = s.M[s.M.indexOf(c) + 1]; return k && k.fx0 * pag[s.pi].w - x < h * 2.4 && x > (c.fx0 + (c.fx1 - c.fx0) * 0.4) * pag[s.pi].w ? k : c; };
  const { acordes, ensaio } = separarEnsaio(acharAcordes(e.itens, musica));
  const usados = new Set([...acordes, ...ensaio].flatMap(a => a.meus.map(p => p.pi + ':' + p.y + ':' + p.x)));
  for (const a of acordes.sort((p, q) => p.x - q.x)) {
    const s = a.sis = sistema(a.pi, a.y - a.h * 0.3); if (!s) continue;
    /* grade só de acordes: o acorde menor, em cima da pauta, é a troca da outra vez ou uma opção; fica como texto "(Dm)" */
    if (!temNotas && a.y < s.y0 + a.h * 0.2 && acordes.some(b => b !== a && b.pi === a.pi && b.y > s.y0 + a.h * 0.2 && b.y < s.y1 + b.h)) { compasso(s, a.x).antes.push('(' + a.txt + ')'); a.ok = true; continue; }
    /* piano: a cifra vai na pauta de baixo; outra em cima dela, entre as duas pautas, é a harmonia opcional */
    const baixo = s.y1 - s.hp;
    if (s.y1 - s.y0 > s.hp * 1.5 && a.y < baixo + a.h * 0.2 && acordes.some(b => b !== a && b.pi === a.pi && b.y > baixo + b.h * 0.2 && b.y < s.y1 + b.h)) { compasso(s, a.x).antes.push('(' + a.txt + ')'); a.ok = true; continue; }
    let c = compasso(s, a.x + a.h * 0.6);
    /* em partitura com melodia o acorde é centrado na nota e pode começar antes da barra: vale para o compasso seguinte quando
       a maior parte dele passa da barra, ou quando está colado nela e o compasso seguinte não tem acorde no começo */
    const k = s.M[s.M.indexOf(c) + 1], bx = c.fx1 * pag[s.pi].w;
    if (temNotas && k && (a.x1 - bx > (a.x1 - a.x) * 0.5 || bx - a.x < a.h * 1.4 && c.acs.length
      && !acordes.some(b => b !== a && b.pi === a.pi && Math.abs(b.y - a.y) < a.h * 1.5 && b.x > a.x && b.x < bx + (k.fx1 - k.fx0) * pag[s.pi].w * 0.4))) c = k;
    c.acs.push(a.txt);
    a.ok = true;
  }
  const primeira = sis[0];
  for (const t of e.itens) if (musica.has(t.f) && IGUAL.test(deMusica(t.s.trim())) || t.igual) {
    const s = sistema(t.pi, t.y - t.h * 0.2); if (s) { const c = compasso(s, t.x + t.w / 2); if (!c.acs.length) c.igual = true; }
  }
  const total = acordes.filter(a => a.ok).length;
  const pura = !temNotas && total > 0; /* só acordes nas pautas, sem melodia */

  /* textos que não são acordes: título, autor, "Canto", "Ao 𝄋 e ⊕", observações */
  const livres = e.itens.filter(t => !musica.has(t.f) && !t.igual && !t.sinal && t.f !== 'lido' && !palavras([t]).some(p => usados.has(t.pi + ':' + t.y + ':' + p.x)));
  /* o mesmo texto desenhado duas vezes no mesmo lugar (sombra, negrito falso) conta uma vez */
  const unicos = livres.filter((t, i) => !livres.slice(0, i).some(u => u.pi === t.pi && u.s === t.s && Math.abs(u.x - t.x) < 3 && Math.abs(u.y - t.y) < 3));
  /* Segno e Coda no meio da ordem ("Ao 𝄋 c/ repet e ⊕") entram na frase; os soltos já estão marcados no compasso */
  const desenhos = (e.simbolos || []).map(d => { const p = pag[d.pi]; return { pi: d.pi, x: d.x0 * p.w, w: (d.x1 - d.x0) * p.w, y: (d.y0 + d.y1) / 2 * p.h + 4, h: (d.y1 - d.y0) * p.h, s: d.type === 'segno' ? '𝄋' : '⊕', sim: true }; });
  let frases = [];
  const piano = s => s.y1 - s.y0 > s.hp * 1.5;
  /* linhas de texto: primeiro a altura (com folga), depois da esquerda para a direita */
  const porLinha = linhas([...unicos, ...desenhos]).flatMap(r => r.it);
  for (const t of porLinha) {
    const u = frases.find(u => u.pi === t.pi && Math.abs(u.y - t.y) < Math.max(u.h, t.h) * 0.4 && t.x > u.x1 - t.h * 0.5
      && t.x - u.x1 < Math.min(t.h, 16) * (t.sim || u.fimSim ? 1.8 : 1.6) && (!(t.sim || u.fimSim) || /(^|\s)(ao|al|dal|e|d\.?\s?[cs]\.?|vai|volta|to coda)(\s|$)/i.test(u.s)));
    if (u) { u.s += (t.x - u.x1 > t.h * 0.15 || t.sim || u.fimSim ? ' ' : '') + t.s.trim(); u.x1 = Math.max(u.x1, t.x + t.w); u.h = Math.max(u.h, t.h); u.fimSim = t.sim; }
    else frases.push({ pi: t.pi, x: t.x, x1: t.x + t.w, y: t.y, h: t.h, s: t.s.trim(), fimSim: t.sim });
  }
  /* andamento: a figura da nota é um desenho e some, e "Choro (♩ = 80)" virava "Choro ( = 80)". O número já vai no {tempo} */
  for (const f of frases) f.s = f.s.replace(/\s*\(\s*=\s*(?:c\.?a?\.?\s*)?\d{2,3}\s*\)|^=\s*(?:c\.?a?\.?\s*)?\d{2,3}$/, '');
  frases = frases.filter(f => /[^𝄋⊕\s]/u.test(f.s));
  /* restos de letras soltas ("A C A G", "O S:R V ÇÃO"): o OCR leu desenho, ou o PDF trazia letras umas em cima das outras */
  frases = frases.filter(f => { const v = f.s.split(/\s+/); return v.length < 3 || /\p{L}{4}/u.test(f.s) && !/\p{L};|\p{L}:\p{L}/u.test(f.s) || v.filter(w => w.length === 1 && !/[𝄋⊕]/u.test(w)).length / v.length < 0.42; });
  const topo = frases.filter(f => f.pi === primeira.pi && f.y < primeira.y0 - 2 && /\p{L}{2}/u.test(f.s) && !/^(intro(du[çc][ãa]o)?|canto|solo|refr[ãa]o|coda|fade out)$/i.test(f.s)).sort((a, b) => b.h - a.h);
  const tit = topo[0]; if (tit) m.titulo = tit.s.replace(/\s+/g, ' ');
  const autor = topo.slice(1).filter(f => f.x > pag[f.pi].w * 0.45 && f.y < primeira.y0 - f.h * 0.8 && !/\d{2,}|^(intro|canto|fade|to coda)/i.test(f.s)).sort((a, b) => a.y - b.y)[0];
  const autores = autor ? frases.filter(f => f === autor || f.pi === autor.pi && Math.abs(f.x - autor.x) < 40 && f.y > autor.y && f.y - autor.y < autor.h * 1.4 && f.y < primeira.y0 - 4) : [];
  if (autor) m[pura ? 'artista' : 'composicao'] = autores.map(f => f.s).join(' ').replace(/\s+/g, ' ');
  /* cifra escaneada: "MÚSICA - ARTISTA" no nome do arquivo é mais certo que o OCR do cabeçalho */
  const doNome = e.imagem && /^(.+?)\s+-\s*(.+?)(?:\s+cópia)?$/i.exec(e.nome || '');
  if (doNome) { m.titulo = doNome[1].trim(); m.artista = doNome[2].trim(); }
  const fixo = new Set([tit, ...autores]), rep = s => frases.filter(f => f.s === s).length;
  const notas = [], fimNotas = []; let rodapeRuim = false;
  for (const f of frases) {
    if (fixo.has(f)) continue;
    const t = f.s.replace(/\s+/g, ' ').replace(/^\d\.\s+/, '').trim(), c = /^tom\s*:\s*(\S+)/i.exec(t);
    if (c) { if (ehAcorde(c[1])) m.tom = arrumarAcorde(c[1]); continue; }
    if (e.imagem && t.replace(/[^\p{L}]/gu, '').length < 3 && !/[𝄋⊕]|\d\s?x|\d[ªº°]/iu.test(t)) continue;
    if (!t || RE_VOLTA.test(t) || /^[\W_\d]+$/.test(t) || t.length < 2 || /^[a-z]$/i.test(t)) { if (!/^\(?\d{1,2}\s?[xX×]\)?$|^\d[ªº]$/.test(t)) continue; }
    if (m.titulo && t.toLowerCase().includes(m.titulo.toLowerCase()) || doNome && t.toLowerCase() === m.artista.toLowerCase() || /copyright|sheet music|©|www\.|\.com/i.test(t) || rep(f.s) > 1 && f.pi > 0 && f.y < pag[f.pi].h * 0.08) continue;
    const ordem = /^(to coda|fine|fim|d\.?\s?[cs]\b|ao\b|al\b|vai\b|volta\b|repete\b|[cs]\/\s*rep|[àe]\s+.*(⊕|vez))/i.test(t);
    /* piano: "To Coda" fica em cima da pauta dela, mesmo quando está mais perto da pauta de baixo do sistema anterior */
    const abaixo = /^to coda/i.test(t) && sis.find(s => s.pi === f.pi && piano(s) && s.y0 > f.y - f.h);
    const s = abaixo ? abaixo : ordem ? maisPerto(f.pi, f.y - f.h * 0.3) : sistema(f.pi, f.y - f.h * 0.3);
    if (f.pi === primeira.pi && f.y < primeira.y0 - primeira.hp * 1.1 && f.x < pag[f.pi].w * 0.4 && !/^(intro|canto|solo)$/i.test(t)) { notas.push(t); continue; }
    if (!s || f.y > s.y1 + s.hp * 2 || f.y > pag[f.pi].h * 0.955) { if (e.imagem && /\p{L}[:;]\p{L}/u.test(t)) rodapeRuim = true; if (/\p{L}{2}/u.test(t) && !/^[-\s\d]+$/.test(t)) fimNotas.push(t); continue; }
    /* "Ao 𝄋 …", "D.S. al Coda" embaixo da ponta direita da pauta: vale quando a linha acaba */
    const noFim = ordem && !/^(fine|fim|to coda)/i.test(t) && f.y > s.y1 && f.x1 > (s.M[0].fx0 + (s.M.at(-1).fx1 - s.M[0].fx0) * 0.6) * pag[s.pi].w;
    const k = noFim ? s.M.at(-1) : compasso(s, f.x + Math.min(f.h, (f.x1 - f.x) / 2));
    /* embaixo da pauta fica a ordem de quando o compasso acaba ("Ao 𝄋 e ⊕"); em cima, o nome do trecho que começa */
    if (f.y - f.h * 0.3 > s.y1 || ordem) k.depois.push(t); else comeca(s, f.x, f.h).antes.push(t);
  }
  /* "(Bb7)" escrito menor em cima do acorde do compasso é a opção de quem quiser: fica como texto */
  for (const a of ensaio) { const s = sistema(a.pi, a.y - a.h * 0.3); if (s) comeca(s, a.x, a.h).antes.unshift(a.txt.length > 1 ? '(' + a.txt + ')' : a.txt); }

  /* ⊕ em cima do começo da pauta: é ali que a Coda começa (a partitura pode ter mais de uma) */
  for (const d of e.simbolos || []) if (d.type === 'coda') {
    const s = sistema(d.pi, d.y1 * pag[d.pi].h), c = s && s.M[s.M[1] && !s.M[0].acs.length && s.M[1].coda ? 1 : 0];
    if (c && d.y1 * pag[d.pi].h < s.y0 && d.x0 < s.M[0].fx0 + (s.M[0].fx1 - s.M[0].fx0) * 0.12) c.coda = true;
  }

  /* monta as linhas: uma por pauta, quebrada onde há um texto que vale para aquele compasso */
  const linhasG = []; let ant = null;
  for (const s of sis) {
    let cs = s.M;
    /* pauta que sobrou em branco na grade: só os textos dela interessam */
    if (pura && linhasG.length && !cs.some(c => c.acs.length || c.igual || c.volta || c.repEnd || c.repStart)) {
      const t = cs.flatMap(c => [...c.antes, ...c.depois]).join(' '), u = linhasG.at(-1); if (t) u.depois += (u.depois ? ' ' : '') + t; continue;
    }
    /* pedaço do começo da pauta só com clave e armadura, antes da barra que abre */
    if (cs.length > 1 && !cs[0].acs.length && !cs[0].igual && !cs[0].volta && (cs[1].repStart || pura) && cs[0].fx1 - cs[0].fx0 < mediana(cs.slice(1).map(c => c.fx1 - c.fx0)) * 1.6 && pura) { cs[1].antes.unshift(...cs[0].antes); cs[1].segno ||= cs[0].segno; cs = cs.slice(1); }
    if (pura) while (cs.length > 1 && !cs.at(-1).acs.length && !cs.at(-1).igual && !cs.at(-1).volta && !cs.at(-1).repEnd) { const f = cs.at(-1); cs[cs.length - 2].depois.push(...f.antes, ...f.depois); cs = cs.slice(0, -1); }
    /* em partitura com melodia, o pedaço das pontas só com clave, armadura ou mudança de tom não é compasso */
    const semNota = c => temNotas && !c.acs.length && !c.igual && !c.volta && !c.repEnd && !c.repStart && !e.itens.some(t => t.pi === s.pi && musica.has(t.f) && /[œ˙wŒ‰≈∑Ó\uf0cf\ue0a2-\ue0a4\ue4e3-\ue4e7]/.test(t.s)
      && t.x > c.fx0 * pag[s.pi].w && t.x < c.fx1 * pag[s.pi].w && t.y > s.y0 - s.hp * 2 && t.y < s.y1 + s.hp * 2);
    if (cs.length > 1 && semNota(cs[0])) { cs[1].antes.unshift(...cs[0].antes); cs[1].segno ||= cs[0].segno; cs[1].coda ||= cs[0].coda; cs = cs.slice(1); }
    if (cs.length > 1 && semNota(cs.at(-1))) { cs.at(-2).depois.push(...cs.at(-1).antes, ...cs.at(-1).depois); cs = cs.slice(0, -1); }
    let l = null;
    for (const c of cs) {
      const antes = [c.segno && '𝄋', c.coda && '⊕ Coda', ...c.antes.filter(t => !(c.coda && /^coda$/i.test(t)))].filter(Boolean).join(' ');
      if (!l || antes) linhasG.push(l = { antes, depois: '', comps: [] });
      const k = { ini: c.repStart ? '|:' : '|', volta: c.volta || '', acs: c.acs, igual: c.igual && !c.acs.length, fim: c.repEnd ? ':|' : '|',
        id: c.id, pf: c.pi + c.fy0 + (c.fy1 - c.fy0) * cs.indexOf(c) / cs.length };
      l.comps.push(k); ant = k;
      const dp = [...c.depois]; if (c.toCoda && !c.ds && !c.dc && !dp.concat(c.antes, antes).some(t => /coda|⊕/i.test(t))) dp.push('⊕');
      if (c.times > 2 && !dp.concat(c.antes).some(t => /\dx/i.test(t))) dp.push(c.times + 'x');
      if (dp.length) { l.depois = dp.join(' '); l = null; }
    }
  }
  if (ant && ant.fim === '|') ant.fim = '|.';
  for (const t of notas) m.blocos.push({ tipo: 'secao', texto: t });
  if (total) m.blocos.push({ tipo: 'grade', linhas: linhasG });
  /* rodapé com as letras umas em cima das outras no PDF ("O S:R V ÇÃOORII"): não dá para ler */
  if (!rodapeRuim) for (const t of fimNotas) m.blocos.push({ tipo: 'secao', texto: t });
  const soltos = acordes.filter(a => !a.ok).length;
  if (soltos) avisos.push(soltos + (soltos === 1 ? ' acorde ficou' : ' acordes ficaram') + ' fora dos compassos');
  const pontos = sis.flatMap(s => acordes.filter(a => a.ok && a.sis === s)).map(a => ({ pi: a.pi, x: a.x, x1: a.x1, y: a.y, h: a.h, ac: a.txt }));
  return { modelo: m, tipo: total ? 'grade' : '', avisos, pontos, mapa: M };
}
