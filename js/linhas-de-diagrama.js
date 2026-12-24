// Acha, no texto do PDF, as linhas que são só desenhos de acordes (o nome do acorde, os números dos dedos e a casa), para
// o Roteiro, a rolagem e a cifra em texto não tratarem esses desenhos como música. Função pura (sem DOM).
import { ehAcorde } from './acordes.js';

/* o que o desenho traz escrito: dedo (1 a 4, T = polegar), corda solta ou abafada (0, x, o) e a casa em que ele começa ("4ª", "5fr") */
const DEDO = /^[1-4T]$/, SOLTA = /^[0xXoO]$/, CASA = /^\d{1,2}\s?(?:[ªaº°]|fr)$/;

/* palavras com o meio de cada uma na página: um item do PDF pode trazer várias */
const palavras = t => [...t.s.matchAll(/\S+/g)].map(m => ({ s: m[0], h: t.h, meio: t.x + t.w * (m.index + m[0].length / 2) / t.s.length }));
/* mesma fonte e mesmo tamanho. O texto do OCR não tem fonte */
const letra = t => t.f + '|' + Math.round(t.h * 2);

/* itens: [{ pi, x, y, h, w, s, f }] (página, esquerda, linha de base, altura, largura, texto, fonte), os de S.items.
   Devolve o Set dos itens que são de diagramas. */
export function itensDeDiagrama(itens) {
  const L = [];
  for (const t of itens.filter(t => t.s && t.s.trim()).sort((a, b) => a.pi - b.pi || a.y - b.y || a.x - b.x)) {
    const r = L.at(-1);
    if (r && r.pi === t.pi && Math.abs(t.y - r.y) <= Math.max(2, t.h * 0.35)) r.it.push(t);
    else L.push({ pi: t.pi, y: t.y, it: [t] });
  }
  for (const r of L) {
    r.ps = r.it.flatMap(palavras); r.h = Math.max(...r.it.map(t => t.h));
    r.nomes = r.ps.every(p => ehAcorde(p.s));
    r.dedos = r.ps.every(p => DEDO.test(p.s) || SOLTA.test(p.s) || CASA.test(p.s));
  }
  const achadas = new Set();
  L.forEach((r, i) => {
    if (!r.nomes) return;
    /* as linhas de dedos logo abaixo, cada número embaixo do nome de um acorde: isso separa o desenho de um número solto
       (o da página, uma contagem). Um desenho tem 5 casas ou menos, então ele acaba a menos de 10 letras do nome */
    const bloco = [r]; let n = 0;
    for (let j = i + 1; L[j]?.dedos && L[j].pi === r.pi && L[j].y - r.y < r.h * 10; j++) {
      if (!L[j].ps.every(p => r.ps.some(a => Math.abs(a.meio - p.meio) < r.h * 4))) break;
      n += L[j].ps.filter(p => DEDO.test(p.s)).length; bloco.push(L[j]);
    }
    if (n >= 3) bloco.forEach(x => achadas.add(x));
    else r.bloco = bloco;
  });
  /* desenhos com poucos números ou nenhum (a pestana é um traço, não texto): valem quando o nome está na letra dos
     desenhos já achados e essa letra não aparece em mais nada na cifra */
  const doDesenho = new Set([...achadas].filter(r => r.nomes).flatMap(r => r.it.map(letra)));
  for (const r of L) if (!achadas.has(r) && !r.bloco) for (const t of r.it) doDesenho.delete(letra(t));
  L.forEach((r, i) => {
    /* acordes com um verso logo abaixo são da música, seja qual for a letra */
    const nx = L[i + 1], verso = r.bloco?.length === 1 && nx && nx.pi === r.pi && !nx.nomes && nx.y - r.y < r.h * 2.6;
    if (verso) for (const t of r.it) doDesenho.delete(letra(t));
  });
  for (const r of L) if (r.bloco && r.it.every(t => doDesenho.has(letra(t)))) r.bloco.forEach(x => achadas.add(x));
  return new Set([...achadas].flatMap(r => r.it));
}
