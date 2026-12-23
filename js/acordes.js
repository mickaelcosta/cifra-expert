// Nomes de acordes: reconhecer, arrumar a escrita e separar em nota, tipo e baixo.
// Funções puras (sem DOM): dá para testar direto no Node (tests/unit).

/* ---------- Leitura ----------
   Aceita os jeitos de escrever das cifras brasileiras e das partituras: C7M, Cmaj7, Cm7(b5), Cm7(5-), C7/9+, Cm7(5b), C6/9,
   CSUS, C7sus4, C°, Cdim7, Cø, C/E, C7(9/13). O 'o' só vale como diminuto antes do 7 (Go7): "Do" é palavra. O que vem depois da nota é uma sequência destes pedaços: */
const EXT = '[#b♯♭+-]?(?:11|13|[245679])(?:M|maj|[+-]|[#b♯♭](?![2-9]|1[13]))?';
const PEDACO = '(?:M(?![a-z])|[Mm]aj|[Mm]in|dim|aug|m|[Ss][Uu][Ss]|[Aa]dd|[°ºø]|o(?=7)|\\+|-(?=\\d)|' + EXT + '|\\((?:' + EXT + '|M|maj|sus|add|omit|no|[/, ])+\\)|/' + EXT + ')';
const RE = new RegExp('^([A-G])([#b♯♭]?)(' + PEDACO + '*)(?:/([A-G])([#b♯♭]?))?$');
const CACHE = new Map();

const sinal = s => s.replace('♯', '#').replace('♭', 'b');
/* arruma o tipo sem trocar o jeito de escrever da pessoa (7M continua 7M): só junta grafias da mesma coisa */
const arrumaTipo = t => t.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[Ss][Uu][Ss]/g, 'sus').replace(/Maj/g, 'maj').replace(/Add/g, 'add').replace(/Min|min/g, 'm')
  .replace(/º/g, '°').replace(/^o(?=7)/, '°').replace(/,/g, '/').replace(/ /g, '');

/* 'C#m7(b5)/G' → { nota: 'C#', tipo: 'm7(b5)', baixo: 'G' }, ou null se não for acorde. É a base para transpor: só
   `nota` e `baixo` mudam com o tom. */
export function lerAcorde(txt) {
  const t = String(txt).trim();
  if (CACHE.has(t)) return CACHE.get(t);
  const m = RE.exec(t);
  const a = m ? { nota: m[1] + sinal(m[2]), tipo: arrumaTipo(m[3]), baixo: m[4] ? m[4] + sinal(m[5]) : '' } : null;
  if (CACHE.size > 2000) CACHE.clear();
  CACHE.set(t, a);
  return a;
}
export const escreverAcorde = a => a.nota + a.tipo + (a.baixo ? '/' + a.baixo : '');
/* 'CSUS' → 'Csus', 'Gº' → 'G°', 'Bbmaj7' fica igual; null se não for acorde */
export const arrumarAcorde = t => { const a = lerAcorde(t); return a && escreverAcorde(a); };
export const ehAcorde = t => !!lerAcorde(t);
