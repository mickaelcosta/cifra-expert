// Transposição de tom: muda os acordes da cifra em texto (ChordPro) e escolhe # ou b pelo tom de destino.
// Funções puras (sem DOM): dá para testar direto no Node (tests/unit).
import { lerAcorde, escreverAcorde } from './acordes.js';
import { lerChordPro, ehBarra, acordesDoModelo } from './chordpro.js';

/* ---------- Notas na linha das quintas ----------
   … Gb Db Ab Eb Bb F C G D A E B F# C# G# D# A# …  com C = 0. Nesta linha o nome diz tudo: C# (7) e Db (-5) soam igual, mas
   ficam em lugares diferentes, e mudar de tom é somar o mesmo número a todas as notas. Assim um acorde guarda a função
   dele: o Eb de uma cifra em G vira F em A, e o C#° de C vira D#° em D. */
const QUINTAS = 'FCGDAEB', ALTURA = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]; /* lugar 0 a 11 → semitons acima de C */
const mod = (a, b) => (a % b + b) % b;
export const lugar = nota => QUINTAS.indexOf(nota[0]) - 1 + (nota[1] === '#' ? 7 : nota[1] === 'b' ? -7 : 0);
export const altura = p => ALTURA[mod(p, 12)];
/* fora de Gb…A# sobram Cb, Fb, E#, B# e os dobrados: ninguém escreve cifra assim, e viram B, E, F, C… */
export const simples = p => p < -6 ? p + 12 * Math.ceil((-6 - p) / 12) : p > 10 ? p - 12 * Math.ceil((p - 10) / 12) : p;
export const nome = p => QUINTAS[mod(p + 1, 7)] + (p < -1 ? 'b' : p > 5 ? '#' : '');
/* o lugar de uma altura dentro de 12 lugares seguidos a partir de `ini` */
const noTrecho = (alt, ini) => { for (let p = ini; ; p++) if (altura(p) === alt) return p; };

const ehMenor = tipo => /^m(?!aj)/.test(tipo);
/* tom = { p: lugar da tônica, menor }. O tom maior com a mesma armadura (Am → C) diz quais notas são da escala. */
const armadura = t => t.p - (t.menor ? 3 : 0);
export const lerTom = txt => { const a = lerAcorde(txt || ''); return a && { p: lugar(a.nota), menor: ehMenor(a.tipo) }; };
const nomeDoTom = t => nome(t.p) + (t.menor ? 'm' : '');
/* tom de destino: o nome com menos sustenidos ou bemóis na armadura (Db, não C#; C#m, não Dbm). No empate, F# e Ebm. */
function mudarTom(t, n) {
  const alt = mod(altura(t.p) + n, 12), arm = noTrecho(mod(alt + (t.menor ? 3 : 0), 12), t.menor ? -6 : -5);
  return { p: arm + (t.menor ? 3 : 0), menor: t.menor };
}

/* ---------- Um acorde ---------- */
const DO_BAIXO = { 2: 2, 3: -3, 4: 4, 5: -1, 7: 1, 10: -2, 11: 5 }; /* semitons acima da nota do acorde → lugares */
function mudarNota(nota, de, para) {
  const a = armadura(de);
  let p = noTrecho(altura(lugar(nota)), a - 1);
  /* nota fora da escala: vale o jeito que está escrito na cifra (Eb7 ou D#°), se ele fizer sentido no tom; as 7 da escala são p ≤ a + 5 */
  if (p > a + 5) { const q = lugar(nota); p = q >= a - 5 && q <= a + 9 ? q : noTrecho(altura(q), a - 5); }
  return simples(p - de.p + para.p);
}
function mudarAcorde(ac, de, para) {
  const p = mudarNota(ac.nota, de, para);
  let baixo = '';
  if (ac.baixo) {
    /* o baixo acompanha o nome do acorde: D/F# vira Ab/C e B/D#, nunca B/Eb */
    const d = DO_BAIXO[mod(altura(lugar(ac.baixo)) - altura(lugar(ac.nota)), 12)];
    baixo = nome(d == null ? mudarNota(ac.baixo, de, para) : simples(p + d));
  }
  return escreverAcorde({ nota: nome(p), tipo: ac.tipo, baixo });
}

/* ---------- O tom da cifra ----------
   Pontos de cada acorde em cada um dos 24 tons: [semitons acima da tônica]: { tipo do acorde: pontos } */
const MAIOR = { 0: { M: 3, 7: 1.5 }, 2: { m: 2, 7: 0.7 }, 4: { m: 1, 7: 0.5 }, 5: { M: 2, 7: 0.7, m: 0.5 }, 7: { 7: 2.5, M: 2 }, 9: { m: 1.5, 7: 0.7 }, 11: { d: 0.5 } };
const MENOR = { 0: { m: 3, M: 0.3 }, 2: { d: 1.5 }, 3: { M: 1.2 }, 5: { m: 2 }, 7: { 7: 2.5, M: 1.5, m: 0.7 }, 8: { M: 1, 7: 0.7 }, 10: { M: 0.8, 7: 0.8 }, 11: { d: 1 } };
export const familia = t => /^(°|dim|ø)|^m.*(b5|5b|5-|-5)/.test(t) ? 'd' : ehMenor(t) ? 'm' : /^(7(?!M|maj)|9|1[13])/.test(t) ? '7' : 'M';
export function estimarTom(acordes) {
  const as = acordes.map(lerAcorde).filter(Boolean).map(a => ({ alt: altura(lugar(a.nota)), f: familia(a.tipo) }));
  if (!as.length) return '';
  let melhor = null, max = -1;
  for (const menor of [false, true]) for (let ton = 0; ton < 12; ton++) {
    const tab = menor ? MENOR : MAIOR, repouso = x => x && x.alt === ton && (menor ? x.f === 'm' : x.f === 'M' || x.f === '7');
    let v = 0;
    as.forEach((x, i) => {
      v += tab[mod(x.alt - ton, 12)]?.[x.f] || 0;
      if (x.f === '7' && mod(x.alt - ton, 12) === 7 && as[i + 1]?.f !== '7' && repouso(as[i + 1])) v += 2; /* G7 → C: a cadência diz o tom (A7 → D7 só passa adiante) */
    });
    if (repouso(as.at(-1))) v += 2 + as.length * 0.15;
    if (repouso(as[0])) v += 1 + as.length * 0.1;
    if (v > max) { max = v; melhor = { alt: ton, menor }; }
  }
  return nomeDoTom(mudarTom({ p: 0, menor: melhor.menor }, melhor.alt));
}
/* o tom escrito em {key: …}; sem ele (ou escrito de um jeito que não é acorde), o calculado pelos acordes */
export function tomDaCifra(txt) {
  const m = lerChordPro(txt);
  if (lerTom(m.tom)) return { tom: escreverAcorde(lerAcorde(m.tom)), calculado: false };
  return { tom: estimarTom(acordesDoModelo(m)), calculado: true };
}
/* 'G', 2 → 'A' */
export const tomMudado = (tom, n) => { const t = lerTom(tom); return t && mod(n, 12) ? nomeDoTom(mudarTom(t, n)) : tom; };

/* ---------- A cifra inteira ----------
   Mexe direto no texto, e não no modelo, para não perder nada do que a pessoa escreveu (espaços, comentários, diretivas
   de outros apps). Só mudam os acordes entre colchetes, os dos compassos, os opcionais "(Dm7)" das margens da grade e o
   {key: …}. `tom` = o tom que a pessoa escolheu no Campo harmônico, no lugar do escrito ou calculado. Letra, nomes de trechos ("A", "B") e tablatura ficam como estão. */
export function transpor(txt, n, tom = '') {
  n = mod(n, 12);
  const de = n && lerTom(tom || tomDaCifra(txt).tom);
  if (!de) return txt;
  const para = mudarTom(de, n), muda = t => { const a = lerAcorde(t); return a ? mudarAcorde(a, de, para) : t; };
  let modo = '';
  return txt.split('\n').map(ln => {
    const d = /^\s*\{\s*([\w-]+)/.exec(ln)?.[1].toLowerCase();
    if (d) {
      if (d === 'start_of_tab' || d === 'sot') modo = 'tab';
      else if (d === 'start_of_grid' || d === 'sog') modo = 'grade';
      else if (/^(end_of_|eo[tgcvb]$)/.test(d)) modo = '';
      return d === 'key' ? ln.replace(/^(\s*\{\s*\w+\s*[: ]\s*)(.*?)(\s*\}\s*)$/, (_, a, k, z) => a + (lerTom(k) ? tomMudado(k, n) : nomeDoTom(para)) + z) : ln;
    }
    if (modo === 'tab' || /^#/.test(ln)) return ln;
    if (modo !== 'grade') return ln.replace(/\[([^\]]*)\]/g, (_, a) => '[' + muda(a) + ']');
    const tk = ln.split(/(\s+)/), p = tk.findIndex(ehBarra), u = tk.findLastIndex(ehBarra);
    return tk.map((t, i) => p >= 0 && i > p && i < u ? t.split('~').map(muda).join('~') : t.replace(/^\((.+)\)$/, (_, a) => '(' + muda(a) + ')')).join('');
  }).join('\n');
}
