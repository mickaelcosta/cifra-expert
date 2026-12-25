// Cifras movidas de pasta na árvore: funções puras (sem DOM). Quem arrasta e pergunta é o mover.js.
// Mover só muda onde a cifra aparece no app. O arquivo no aparelho ou no Google Drive não sai do lugar, e a chave da
// cifra enviada (store `up`) também não muda: assim reenviar a pasta não duplica a cifra, e a nuvem não sobe tudo de novo.
import { tomDaPasta } from './nomes.js';

/* uma chave por cifra movida (e não uma lista só), para movimentos feitos em dois aparelhos se somarem na nuvem.
   O valor é a pasta na árvore, sem a raiz ("Cavaquinho/Tonalidade de G"; '' = fora das pastas): a raiz muda conforme
   a pasta do Drive que está aberta. */
export const PASTA = 'ce_pasta:';
/* "drive:" separa a cifra do Drive da enviada quando a mesma pasta está nos dois lugares */
export const chavePasta = it => PASTA + (it.drive ? 'drive:' + it.orig : it.chave || it.orig);

export const semRaiz = path => path.split('/').slice(1).join('/');
const dir = path => path.split('/').slice(1, -1).join('/');
export const pastaAtual = it => dir(it.path);
export const pastaOriginal = it => dir(it.orig);
/* onde a cifra ficaria na pasta `destino` */
export const caminhoEm = (it, destino) => [it.orig.split('/')[0], destino, it.orig.split('/').pop()].filter(Boolean).join('/');

/* Põe em cada item o `path` que vale na árvore, a partir do `orig` (de onde ele veio) e do que foi movido.
   Se chegou outra cifra de mesmo nome na pasta de destino, a movida volta para a pasta dela: o caminho identifica a
   cifra na lista, e duas iguais abririam e marcariam a errada. */
export function aplicarPastas(itens, ler) {
  const usados = new Set(), movidos = [];
  for (const it of itens) {
    const d = ler(chavePasta(it));
    if (d == null) { it.path = it.orig; usados.add(semRaiz(it.path)); } else movidos.push([it, d]);
  }
  for (const [it, d] of movidos) {
    const p = caminhoEm(it, d);
    it.path = usados.has(semRaiz(p)) ? it.orig : p;
    usados.add(semRaiz(it.path));
  }
}
/* todas as pastas da árvore, na ordem da lista (as de dentro logo depois da de fora). '' = fora das pastas, só se já
   existe cifra solta lá. */
export function pastasDaArvore(itens, extra, comparar) {
  const s = new Set(extra);
  for (const it of itens) s.add(pastaAtual(it));
  for (const p of [...s]) { const n = p.split('/'); while (n.length > 1) { n.pop(); s.add(n.join('/')); } }
  return [...s].sort((a, b) => {
    const x = a.split('/'), y = b.split('/');
    for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = comparar(x[i], y[i]) || (x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0); if (c) return c; }
    return x.length - y.length;
  });
}
/* tom pela pasta: a cifra levada de "Tonalidade de A" para "Para o show" continua em A, porque o tom só estava escrito lá */
export const tomPelaPasta = it => tomDaPasta(pastaAtual(it).split('/')) || tomDaPasta(pastaOriginal(it).split('/'));
