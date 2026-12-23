// Dicionário de acordes: as notas de cada acorde e onde tocá-las no braço de cada instrumento (os do afinador).
// Funções puras (sem DOM), com testes em tests/unit/diagramas.test.mjs. A tela fica em js/dicionario.js.
import { lerAcorde } from './acordes.js';
import { AFINACOES, midiDe } from './afinacao.js';

/* ---------- Instrumentos ----------
   As afinações vêm do afinador, para os dois nunca discordarem. `abre` = quantas casas a mão alcança; no cavaquinho e no
   bandolim o braço é curto e a mão alcança mais. `baixo` = a nota mais grave tem de ser o baixo do acorde: vale nos
   violões; no cavaquinho e no bandolim as cordas são agudas e quem toca o baixo é o violão. */
const JEITO = {
  violao: { curto: 'Violão', artigo: 'no violão', abre: 4, baixo: true },
  violao7: { curto: '7 cordas', artigo: 'no violão de 7 cordas', abre: 4, baixo: true },
  cavaquinho: { curto: 'Cavaquinho', artigo: 'no cavaquinho', abre: 5, baixo: false },
  bandolim: { curto: 'Bandolim', artigo: 'no bandolim', abre: 5, baixo: false }
};
export const INSTRUMENTOS = Object.fromEntries(Object.entries(JEITO).map(([k, j]) => [k, { ...j, nome: AFINACOES[k].nome, cordas: AFINACOES[k].cordas.map(midiDe) }]));
const CASA_MAX = 10, CASA_FIM = 13; /* última casa em que uma posição pode começar e acabar: depois disso as abertas se repetem uma oitava acima */

/* ---------- As notas do acorde ---------- */
const LETRAS = 'CDEFGAB', ALTURA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SIMPLES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const mod12 = n => ((n % 12) + 12) % 12;
const altura = n => mod12(ALTURA[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0));
/* a terça menor de C é Eb, e não D#: o nome sai do grau. Dobrado (Bbb), Cb, E#… viram a nota simples, que é o que se procura no braço */
function nomeDoGrau(nota, g, s) {
  const l = LETRAS[(LETRAS.indexOf(nota[0]) + parseInt(g.replace(/\D/g, ''), 10) - 1) % 7], alt = mod12(altura(nota) + s), d = mod12(alt - ALTURA[l] + 6) - 6;
  return Math.abs(d) > 1 || /^(C-1|F-1|E1|B1)$/.test(l + d) ? SIMPLES[alt] : l + (d === 1 ? '#' : d === -1 ? 'b' : '');
}

const PEDACO = /maj|sus|add|omit|no|dim|aug|m|M|°|ø|[#b+-]?(?:11|13|[245679])(?:M|maj|[+-]|[#b](?!\d))?|\+/g;
/* 'm7(b5)' → [{ g: '1', s: 0 }, { g: 'b3', s: 3 }, …] (g = grau, s = semitons acima da nota do acorde).
   Segue o costume das cifras brasileiras: C7+ é C7M, C° já tem a sétima diminuta, C4 troca a terça pela quarta e C9 (sem o 7)
   só acrescenta a nona; a nona com sétima se escreve C7(9). */
export function graus(tipo) {
  /* "7+5" e "7-9": o sinal é do número seguinte; em "5+7" ele é do 5 */
  const ped = tipo.replace(/([679])([+-])(?=\d)/g, '$1 $2').match(PEDACO) || [];
  let ter = 4, qui = 7, seis = null, set = null, maior = false, antes = '', dim = false;
  const ext = new Map(); /* grau → semitons: 9, 11 e 13 */
  for (const p of ped) {
    if (p === 'm') ter = 3;
    else if (p === 'M' || p === 'maj') maior = true;
    else if (p === 'dim' || p === '°') { ter = 3; qui = 6; set = 9; dim = true; }
    else if (p === 'ø') { ter = 3; qui = 6; set = 10; }
    else if (p === 'aug' || p === '+') qui = 8;
    else if (/^(sus|add|omit|no)$/.test(p)) { if (p === 'sus') ter = 5; antes = p; continue; }
    else {
      const [, pre, num, suf = ''] = /^([#b+-]?)(\d+)(.*)$/.exec(p), n = +num, a = /[#+]/.test(pre + suf) ? 1 : /[b-]/.test(pre + suf) ? -1 : 0;
      if (antes === 'omit' || antes === 'no') { if (n === 5) qui = null; else ter = null; }
      else if (n === 5) { if (a) qui = 7 + a; else if (ped.length === 1) ter = null; }
      else if (n === 7) set = /M|maj/.test(suf) || maior || a > 0 ? 11 : dim ? 9 : 10;
      else if (n === 6) { if (a < 0) ext.set('b13', 8); else seis = 9; }
      else if (n === 2) { if (antes === 'add') ext.set('9', 2); else ter = 2; }
      else if (n === 4 || n === 11) {
        if (a > 0) ext.set('#11', 6);
        else if (ter === 4 && antes !== 'add' || antes === 'sus') { ter = 5; if (n === 11 && set == null && !maior) { set = 10; ext.set('9', 2); } }
        else if (ter !== 5) ext.set('11', 5);
      } else {
        ext.set((a > 0 ? '#' : a < 0 ? 'b' : '') + n, (n === 9 ? 2 : 9) + a);
        /* C13 e Cmaj9 trazem a sétima sem escrever */
        if (maior && set == null) set = 11; else if (n === 13 && !a && set == null && antes !== 'add') set = 10;
      }
    }
    antes = '';
  }
  if (maior && ter === 3 && set == null) set = 11; /* Cm(maj) */
  const out = [{ g: '1', s: 0 }], poe = (g, s) => { if (s != null && !out.some(x => x.s === s)) out.push({ g, s }); };
  poe({ 2: '2', 3: 'b3', 4: '3', 5: '4' }[ter], ter);
  poe({ 6: 'b5', 7: '5', 8: '#5' }[qui], qui);
  poe('6', seis);
  poe({ 9: 'bb7', 10: 'b7', 11: '7' }[set], set);
  for (const [g, s] of [...ext].sort((a, b) => parseInt(a[0].replace(/\D/g, '')) - parseInt(b[0].replace(/\D/g, '')))) poe(g, s);
  return out;
}
/* 'Cm7/Bb' → { nome, notas: [{ nota: 'Eb', g: 'b3', alt: 3 }], baixo: { nota, alt } | null }, ou null se não for acorde */
export function notasDoAcorde(txt) {
  const a = lerAcorde(txt);
  if (!a) return null;
  const r = altura(a.nota), notas = graus(a.tipo).map(x => ({ nota: nomeDoGrau(a.nota, x.g, x.s), g: x.g, alt: mod12(r + x.s) }));
  return { nome: a.nota + a.tipo + (a.baixo ? '/' + a.baixo : ''), notas, baixo: a.baixo ? { nota: a.baixo, alt: altura(a.baixo) } : null };
}

/* ---------- Os dedos ----------
   casas = [-1 abafada, 0 solta, 1…]. Devolve { dedos, pestana: { casa, de, ate } | null }, ou null se a mão não faz. */
export function dedilhar(casas) {
  const pres = casas.map((c, i) => ({ c, i })).filter(x => x.c > 0).sort((a, b) => a.c - b.c || a.i - b.i);
  const dedos = casas.map(() => 0);
  if (!pres.length) return { dedos, pestana: null };
  const min = pres[0].c, base = pres.filter(x => x.c === min), de = base[0].i, ate = base.at(-1).i;
  let pestana = null;
  /* pestana: o indicador deitado; nenhuma corda no meio dela pode ficar solta */
  if (base.length > 1 && casas.slice(de, ate + 1).every(c => c !== 0)) {
    const separadas = ate - de >= base.length, resto = pres.length - base.length;
    if (pres.length > 4 || separadas || (resto && ate === casas.length - 1) || base.length > 3) pestana = { casa: min, de, ate };
  }
  const fila = pestana ? pres.filter(x => x.c > min) : pres;
  if (fila.length > (pestana ? 3 : 4)) return null;
  if (pestana) base.forEach(x => { dedos[x.i] = 1; });
  let ult = pestana ? 1 : 0;
  fila.forEach((x, k) => {
    /* pula o dedo que ficaria em cima de uma casa vazia, se sobrarem dedos: casas 1 e 3 = dedos 1 e 3 */
    ult = Math.max(ult + 1, Math.min(1 + x.c - min, 4 - (fila.length - 1 - k)));
    dedos[x.i] = ult;
  });
  return { dedos, pestana };
}

/* ---------- Formas conhecidas do violão ----------
   A conta das posições não sabe o que os músicos já têm na mão. Estas formas ganham pontos: as abertas do começo do braço e
   as que sobem e descem com a nota (pestana de E e de A e as de choro e bossa nova, como 3x443x), escritas em casas a partir
   da casa do baixo. */
const ABERTAS = new Set(('x32010 x32310 x32000 x32030 xx0232 xx0212 xx0222 xx0231 xx0211 xx0233 xx0230 xx0202 022100 020100 021100 022000 020000 022200 020200 '
  + '320003 320001 320002 x02220 x02020 x02120 x02210 x02010 x02230 x02200 x02222 x21202 xx3210 032010 200232 x20033 302010').split(' '));
const MOVEIS = new Set(['0 2 2 1 0 0', '0 2 2 0 0 0', '0 2 0 1 0 0', '0 2 0 0 0 0', '0 x 1 1 0 x', '0 x 0 0 -1 x', '0 x -1 0 -1 x', '0 x -1 1 0 x', '0 x -1 0 0 x', '0 x 0 1 2 x', '0 x 0 1 1 x', '0 2 2 2 0 0', '0 2 2 x x x',
  'x 0 2 2 2 0', 'x 0 2 2 1 0', 'x 0 2 0 2 0', 'x 0 2 0 1 0', 'x 0 2 1 2 0', 'x 0 1 0 1 x', 'x 0 1 -1 1 x', 'x 0 -1 0 0 x', 'x 0 -1 0 -1 x', 'x 0 -1 0 1 x', 'x 0 -2 0 0 x', 'x 0 -1 1 0 x', 'x 0 2 2 3 0', 'x 0 2 2 x x']);
function conhecida(casas) {
  if (casas.length === 7) { if (casas[0] >= 0) return false; casas = casas.slice(1); }
  if (casas.length !== 6) return false;
  const b = casas.find(c => c >= 0);
  return ABERTAS.has(casas.map(c => c < 0 ? 'x' : c).join('')) || (b > 0 && MOVEIS.has(casas.map(c => c < 0 ? 'x' : c - b).join(' ')));
}

/* ---------- As posições no braço ----------
   Procura todas as combinações de casas que a mão alcança, com todas as notas do acorde, e dá pontos para as mais fáceis e
   mais cheias (menos pontos = melhor). Só a quinta justa pode faltar, e a nota do acorde quando há notas demais para as
   cordas: é o que os músicos tiram primeiro, porque terça, sétima e tensões é que dizem qual é o acorde. */
const CACHE = new Map();
export function posicoes(txt, inst, max = 6) {
  const ac = notasDoAcorde(txt), I = INSTRUMENTOS[inst];
  if (!ac || !I) return [];
  const chave = inst + ' ' + ac.nome;
  if (!CACHE.has(chave)) { if (CACHE.size > 500) CACHE.clear(); CACHE.set(chave, calcular(ac, I)); }
  return CACHE.get(chave).slice(0, max);
}
function calcular(ac, I) {
  const N = I.cordas.length, raiz = ac.notas[0].alt, grave = I.baixo ? (ac.baixo?.alt ?? raiz) : -1;
  const tem = new Map(ac.notas.map(n => [n.alt, n.g]));
  /* baixo de fora do acorde (C/Bb): entra como mais uma nota */
  if (ac.baixo && !tem.has(ac.baixo.alt)) tem.set(ac.baixo.alt, 'baixo');
  const todas = [...tem.keys()], custo = new Map(); /* o que pode faltar → pontos */
  const quinta = ac.notas.find(n => n.g === '5')?.alt;
  if (quinta != null && todas.length > 3) custo.set(quinta, 2);
  if (todas.length > N) custo.set(raiz, 3);
  let achadas = [];
  /* se nada couber, aceita faltar uma nota, depois duas */
  for (let falta = 0; falta <= 3 && !achadas.length; falta++) achadas = procurar(I, N, tem, todas, custo, grave, raiz, falta);
  achadas.sort((a, b) => a.pontos - b.pontos);
  /* tira as que são outra da lista com uma corda a mais ou a menos, e espalha pelo braço: no máximo duas por região */
  const out = [];
  for (const p of achadas) {
    if (out.length >= 6) break;
    if (out.some(q => q.casas.filter((c, i) => c !== p.casas[i] && c >= 0 && p.casas[i] >= 0).length <= 1 && Math.abs(q.meio - p.meio) < 3)) continue;
    if (out.filter(q => Math.abs(q.meio - p.meio) < 1.5).length >= 2) continue;
    if (out.length && p.pontos > out[0].pontos + 14) break;
    out.push(p);
  }
  /* no 7 cordas, pelo menos uma posição usa a sétima corda: é para isso que ela está lá */
  if (N === 7 && out.length && !out.some(p => p.casas[0] >= 0)) { const p = achadas.find(p => p.casas[0] >= 0); if (p) { if (out.length > 5) out.length = 5; out.push(p); } }
  if (out.length > 6) out.length = 6;
  /* a melhor primeiro; as outras na ordem do braço */
  return [out[0], ...out.slice(1).sort((a, b) => a.meio - b.meio)].filter(Boolean)
    .map(({ casas, dedos, pestana }) => ({ casas, dedos, pestana, notas: casas.map((c, i) => c < 0 ? null : mod12(I.cordas[i] + c)), ...janela(casas) }));
}
/* primeira casa desenhada e quantas aparecem */
function janela(casas) {
  const p = casas.filter(c => c > 0), mx = Math.max(0, ...p), mn = p.length ? Math.min(...p) : 1, ini = mx <= 4 ? 1 : mn;
  return { ini, quantas: Math.max(4, mx - ini + 1) };
}
function procurar(I, N, tem, todas, custo, grave, raiz, falta) {
  const out = [], casas = Array(N).fill(-1), minimo = todas.length < 3 && I.baixo ? 3 : 4;
  for (let b = 1; b <= CASA_MAX; b++) {
    const ops = I.cordas.map(c => {
      const o = [-1];
      if (tem.has(mod12(c))) o.push(0);
      for (let f = b; f < b + I.abre && f <= CASA_FIM; f++) if (tem.has(mod12(c + f))) o.push(f);
      return o;
    });
    const anda = (i, comBaixo, toca, pres) => {
      if (toca + N - i < minimo) return;
      if (i === N) {
        /* cada desenho conta uma vez, na janela que começa na casa mais baixa dele */
        const mn = pres ? Math.min(...casas.filter(c => c > 0)) : 1;
        if (mn === b) { const p = avaliar(I, casas, todas, custo, raiz, falta); if (p) out.push(p); }
        return;
      }
      for (const f of ops[i]) {
        if (f < 0 && !I.baixo) continue; /* no cavaquinho e no bandolim as quatro cordas soam */
        if (f >= 0 && !comBaixo && grave >= 0 && mod12(I.cordas[i] + f) !== grave) continue;
        casas[i] = f;
        anda(i + 1, comBaixo || f >= 0, toca + (f >= 0), pres + (f > 0));
      }
      casas[i] = -1;
    };
    anda(0, false, 0, 0);
  }
  return out;
}
function avaliar(I, casas, todas, custo, raiz, falta) {
  const N = casas.length, alts = casas.map((c, i) => c < 0 ? null : mod12(I.cordas[i] + c)), soam = new Set(alts);
  let pontos = 0, faltam = 0;
  for (const t of todas) if (!soam.has(t)) { if (custo.has(t)) pontos += custo.get(t); else { faltam++; pontos += 6; } }
  if (faltam > falta) return null;
  const pri = casas.findIndex(c => c >= 0), ult = casas.findLastIndex(c => c >= 0), pres = casas.filter(c => c > 0), soltas = casas.filter(c => c === 0).length;
  const mn = pres.length ? Math.min(...pres) : 0, mx = pres.length ? Math.max(...pres) : 0;
  /* corda solta só combina com posição no começo do braço */
  if (soltas && mx > (I.baixo ? 4 : 5)) return null;
  const mudas = casas.slice(pri, ult).filter(c => c < 0).length;
  const setima = N === 7 && pri === 0;
  if (mudas > (setima ? 2 : 1)) return null;
  /* corda abafada no meio só logo depois do baixo (3x443x), que é como se toca com os dedos da mão direita */
  if (mudas && casas[pri + 1] >= 0) return null;
  const d = dedilhar(casas);
  if (!d) return null;
  const usados = new Set(d.dedos.filter(Boolean)).size;
  pontos += usados * 0.6 + (d.pestana ? 1.6 : 0) + mn * 0.55 + Math.max(0, mx - mn - 1) * 1.1 + (mx - mn > 3 ? 2.5 : 0);
  pontos += mudas * (setima ? 0.8 : 2.2) + (todas.length < 3 ? 0 : (N - 1 - ult) * 1.3) + pri * 0.5 - soltas * 0.5;
  if (soltas) pontos += Math.max(0, mx - 3) * 0.8;
  /* baixo preso com cordas soltas no meio (310033) pede a mão torta: a pestana conhecida vem antes */
  if (conhecida(casas)) pontos -= 3; else if (I.baixo && casas[pri] > 0 && soltas && mx - mn > 1) pontos += 2.5;
  /* a mesma nota, na mesma altura, em duas cordas soa pobre; a terça dobrada pesa */
  const sons = casas.map((c, i) => c < 0 ? null : I.cordas[i] + c).filter(x => x != null);
  pontos += (sons.length - new Set(sons).size) * 1.5;
  const ter = todas[1]; if (alts.filter(a => a === ter).length > 1) pontos += 0.4;
  /* duas notas graves muito perto uma da outra embolam o som na sétima corda */
  if (setima && sons[1] - sons[0] < 7) pontos += 3;
  if (I.baixo && !alts.slice(pri + 1).some(a => a === todas[1])) pontos += 1;
  return { casas: casas.slice(), ...d, pontos, meio: pres.length ? (mn + mx) / 2 : 0 };
}
