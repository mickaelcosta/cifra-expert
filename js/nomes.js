// Nomes de músicas e arquivos: normalizar, comparar e parear cifra ↔ música.
// Funções puras (sem DOM): dá para testar direto no Node (tests/unit).
import { esc } from './util.js';

/* ---------- Tipos de arquivo da árvore ----------
   Além do PDF, a árvore aceita tablaturas e partituras que o app desenha sozinho (js/tab.js, com o alphaTab):
   Guitar Pro 3 a 8 (.gp3/.gp4/.gp5/.gpx/.gp) e MusicXML (.musicxml, .xml e o compactado .mxl).
   O tipo é decidido pelo nome, porque os navegadores e o Drive não conhecem o tipo desses arquivos. */
const TAB_EXT = /\.(gp|gp3|gp4|gp5|gpx|musicxml|mxl|xml)$/i;
export const isTab = f => TAB_EXT.test(f?.name || '');
/* um .gp guardado com o tipo errado (ex.: de uma versão antiga) não vira PDF */
export const isPdf = f => /\.pdf$/i.test(f?.name || '') || f?.type === 'application/pdf' && !isTab(f);
export const isCifra = f => isPdf(f) || isTab(f);
/* tipo para recriar o arquivo a partir do nome (IndexedDB, Drive) */
export const tipoDe = nome => /\.pdf$/i.test(nome) ? 'application/pdf' : TAB_EXT.test(nome) ? 'application/octet-stream' : '';
/* nome sem a extensão de cifra, para mostrar e para comparar */
export const semExt = nome => String(nome).replace(/\.(pdf|gp|gp3|gp4|gp5|gpx|musicxml|mxl|xml)$/i, '');
/* tom no fim do nome: "Espelho - G" → ['Espelho', 'G']; sem tom, ['nome', '']. Só com espaço em volta do traço e letra
   maiúscula, para não pegar pedaço de nome ("AC-DC", "Lado - a"). */
export function separaTom(nome) {
  const m = /^(.*\S)\s+[-–|]\s+(?:[Tt]om\s+)?([A-G][#b♯♭]?m?)$/.exec(nome);
  return m ? [m[1], m[2]] : [nome, ''];
}
/* tom pela pasta, para quem organiza as cifras assim ("Tonalidade de A", "Tom de F#m", "Dm"): vale a pasta mais perto
   do arquivo. `pastas` = nomes de fora para dentro. */
export function tomDaPasta(pastas) {
  for (const p of [...pastas].reverse()) {
    const m = /^\s*(?:(?:tonalidade|tom)(?:\s+de)?\s+)?(\S{1,3})\s*$/i.exec(p);
    /* o nome da nota é sempre maiúsculo; sozinha, uma pasta "a" ou "e" não é tom */
    if (m && /^[A-G][#b♯♭]?m?$/.test(m[1])) return m[1];
  }
  return '';
}
/* a cifra e a tab da mesma música: mesmo nome de arquivo (sem extensão, acento, maiúsculas ou pontuação),
   uma PDF e a outra tab. Devolve o item da lista ({ path, file }) que faz par com `nome`, ou null. */
export function parDe(lista, nome) {
  const k = fold(semExt(nome)).trim().replace(/ +/g, ' '), tab = isTab({ name: nome });
  if (!k) return null;
  return lista.find(i => isTab(i.file) !== tab && isCifra(i.file) && fold(semExt(i.path.split('/').pop() || i.file.name)).trim().replace(/ +/g, ' ') === k) || null;
}

/* busca na árvore: sem acento, sem maiúsculas e sem pontuação; todas as palavras precisam aparecer (no nome ou nas pastas), em qualquer ordem; palavras de 1 ou 2 letras ("C", "ca") só valem no começo de uma palavra */
export const foldCh = c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ' ').charAt(0) || ' ';
export const fold = s => [...s].map(foldCh).join('');
export function hiName(name, words) {
  if (!words.length) return esc(name);
  const ch = [...name], low = ch.map(foldCh).join(''), on = new Array(ch.length).fill(false);
  for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) if (w.length > 2 || (low[i - 1] || ' ') === ' ') on.fill(true, i, i + w.length);
  let out = '', open = false;
  ch.forEach((c, i) => { if (on[i] !== open) { out += on[i] ? '<mark>' : '</mark>'; open = on[i]; } out += esc(c); });
  return out + (open ? '</mark>' : '');
}
export const plNz = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\s[-–]\s.*(remaster|ao vivo|live|vers[aã]o|version|mono|stereo|edit|mix).*$/i, '')
  .replace(/\((feat|ft|part|com|with)[^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
export const plToks = t => plNz(t).split(' ').filter(w => w.length > 1 || /\d/.test(w));
/* casamento tolerante entre nomes de arquivo: basta os dois terem o nome da música.
   Cada nome vira trechos ("Cifra Club - Exaltasamba - Anjo Meu" → exaltasamba | anjo meu);
   liga quando todas as palavras de um trecho aparecem no outro nome. Trechos repetidos em vários arquivos (nome do artista) não bastam sozinhos. */
export const NOISE = new Set('cifra cifras club cifraclub partitura partituras tab tabs tablatura letra lyrics lyric official oficial video clipe audio ao vivo live remaster remastered remasterizado remasterizada hd hq kbps 320kbps 128kbps mp3 m4a wav version versao feat ft part participacao especial tom acustico acoustic de da do das dos e o a os as the of em no na com'.split(' '));
/* arruma nomes de arquivo difíceis: "Waldir Azevedo-Carioquinha-C" → "Waldir Azevedo - Carioquinha", "ElaECarioca" → "Ela E Carioca",
   "Santa_Morena_-_Jacob_do_Bandolim_-_C" → "Santa Morena - Jacob do Bandolim" (o tom no fim do nome não é artista) */
export function tidyName(n) {
  n = String(n).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/\s[-–|]\s/.test(n) && /\p{L}-\p{L}.*\p{L}-\p{L}|\p{L}{2}-[A-G][#b]?m?$/u.test(n)) n = n.replace(/(\p{L})-(?=\p{L})/gu, '$1 - ');
  n = n.replace(/(\p{Ll}{2})(\p{Lu})(?=\p{Ll})/gu, '$1 $2').replace(/(\p{Ll}{2})([AEO])(\p{Lu})/gu, '$1 $2 $3');
  return n.replace(/\s+[-–|]\s+(tom\s+)?[A-G][#b♯♭]?m?\s*$/i, '').trim();
}
export function nameSegs(n) {
  n = tidyName(String(n).replace(/\.[a-z0-9]{2,4}$/i, '')).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[(\[{][^)\]}]*[)\]}]/g, ' ').replace(/^\s*\d{1,3}\s*[-–.)_]?\s+/, '');
  return n.split(/\s+[-–|]\s+|\s*_\s*|\s*\/\s*/).map(x => plToks(x).filter(w => !NOISE.has(w) && !/^\d{1,3}$/.test(w))).filter(x => x.length);
}
export function segCounts(names) { const c = new Map(); for (const n of names) for (const g of new Set(nameSegs(n).map(x => x.join(' ')))) c.set(g, (c.get(g) || 0) + 1); return c; }
export function nameScore(a, b, repA, repB) {
  const A = nameSegs(a), B = nameSegs(b), ta = new Set(A.flat()), tb = new Set(B.flat());
  const common = [...ta].filter(w => tb.has(w));
  if (!common.length) return 0;
  const has = new Set(common), key = g => g.join(' ');
  const rep = k => Math.max(repA?.get(k) || 0, repB?.get(k) || 0);
  /* 1) um nome inteiro dentro do outro: "Espelho.mp3" ↔ "ESPELHO - JOÃO NOGUEIRA.pdf", "Gamei - Exaltasamba" ↔ "Cifra Club - Exaltasamba - Gamei" */
  const full = [...ta].every(w => has.has(w)) || [...tb].every(w => has.has(w));
  /* 2) o trecho em comum é único (não é nome de artista repetido) e o que sobra de um dos lados é só artista (trecho repetido) */
  let part = false;
  if (!full) for (const g of [...A, ...B]) {
    if (!g.every(w => has.has(w)) || rep(key(g)) >= 2) continue;
    const restA = A.filter(x => !x.every(w => has.has(w))), restB = B.filter(x => !x.every(w => has.has(w)));
    if ((restA.length && restA.every(x => (repA?.get(key(x)) || 0) >= 2)) || (restB.length && restB.every(x => (repB?.get(key(x)) || 0) >= 2))) part = true;
  }
  if (!full && !part) return 0;
  return common.length + (full ? 1 : 0) + common.join('').length / 100;
}
export function bestMatch(name, list, nameOf, repSelf) {
  if (!list?.length) return null;
  const rep = segCounts(list.map(nameOf));
  let x = null, sc = 0;
  for (const it of list) { const v = nameScore(name, nameOf(it), repSelf, rep); if (v > sc) { sc = v; x = it; } }
  return x ? { x, sc } : null;
}
export function findSheetIn(list, title, artist) {
  const tt = plToks(title.replace(/\(.*?\)/g, ' ')), ta = plToks(artist);
  if (!tt.length) return null;
  let best = null, bs = 0;
  for (const it of list) {
    const name = semExt(it.path.split('/').pop()), w = new Set(plToks(name));
    if (!tt.every(x => w.has(x))) continue;
    const extra = [...w].filter(x => !tt.includes(x) && !ta.includes(x) && !/^(cifra|club|cifras|partitura|tom|de|do|da)$/.test(x)).length;
    const sc = 10 + ta.filter(x => w.has(x)).length * 3 - extra * 0.5;
    if (sc > bs) { bs = sc; best = it; }
  }
  return best;
}
/* nome do PDF → termos de busca da música */
export const clean = t => t.replace(/\b(cifra club|cifras|cifra|partitura|tablatura|tab|acordes?|letra)\b/gi, ' ').replace(/[()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
export const GENERIC = /^(cifra|partitura|score|sheet|download|scan|documento?|untitled|sem t[ií]tulo|img|image|file|arquivo|novo)\b/i;
/* id do vídeo a partir de um link do YouTube (ou do próprio id) */
export const ytIdOf = v => (String(v).match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([\w-]{11})/) || String(v).trim().match(/^([\w-]{11})$/) || [])[1] || '';
/* duração ISO 8601 da YouTube Data API ("PT3M5S") → ms */
export const isoMs = d => { const m = String(d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (((+m[1] || 0) * 24 + (+m[2] || 0)) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) * 1000; };
/* "Artista - Música (Clipe Oficial)" → { title: Música, artist: Artista }; canais "Artista - Topic" trazem só o nome da música */
export function ytParse(title, channel) {
  const t = String(title || '').replace(/\s*[(\[][^)\]]*[)\]]/g, ' ').replace(/\s[|｜].*$/, '').replace(/\b(official|oficial)\b.*$/i, '').replace(/\s+/g, ' ').trim();
  const ch = String(channel || '').replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
  const parts = t.split(/\s+[-–—]\s+/).filter(Boolean);
  return parts.length >= 2 ? { title: parts.slice(1).join(' - '), artist: parts[0] } : { title: t, artist: ch };
}
/* texto comparável: sem acento, minúsculo, só letras e números */
export const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const toks = s => norm(s).split(' ').filter(w => w.length > 1);
