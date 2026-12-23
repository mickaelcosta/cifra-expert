// Liga cada ponto do PDF (compasso ou altura na página) ao pedaço da cifra em texto que mostra a mesma coisa: é o que faz
// o texto rolar com a música. Funções puras (sem DOM), testadas em tests/unit/guia-texto.test.mjs. Quem usa é cifra-texto.js.

/* O que htmlDaCifra (chordpro.js) desenha, na mesma ordem: um item por nome de trecho, tablatura, linha e compasso.
   `chave` = o conteúdo, sem espaços nem sinais; `pf` e `id` só existem no modelo que veio do conversor. */
const limpa = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}#%]/gu, '');
export function itensDaCifra(m) {
  return m.blocos.flatMap(b => b.tipo === 'grade' ? b.linhas.flatMap(l => l.comps.map(c => ({ tipo: 'comp', chave: c.igual ? '%' : limpa(c.acs.join(' ')), pf: c.pf, id: c.id })))
    : b.tipo === 'vazia' ? [] : [{ tipo: b.tipo, chave: limpa(b.tipo === 'linha' ? b.partes.map(p => p.ac + p.txt).join('') : b.tipo === 'tab' ? b.linhas.join('') : b.texto), pf: b.pf }]);
}
/* A pessoa pode ter corrigido, incluído ou apagado linhas: casa os itens convertidos com os da tela, na ordem. Igual vale
   3 e só do mesmo tipo vale 1, então uma linha corrigida continua no lugar dela. Devolve, para cada item de `a`, o
   índice em `b` (-1 = apagado). */
export function casarItens(a, b) {
  const n = a.length, m = b.length, W = m + 1, dp = new Int32Array((n + 1) * W);
  const val = (i, j) => a[i].tipo !== b[j].tipo ? -1 : a[i].chave === b[j].chave ? 3 : 1;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const v = val(i, j);
    dp[i * W + j] = Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1], v > 0 ? dp[(i + 1) * W + j + 1] + v : 0);
  }
  const r = new Array(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) {
    const v = val(i, j);
    if (v > 0 && dp[i * W + j] === dp[(i + 1) * W + j + 1] + v) r[i++] = j++;
    else if (dp[i * W + j] === dp[(i + 1) * W + j]) i++; else j++;
  }
  return r;
}
/* base = modelo do conversor; atual = modelo do texto que está na tela; ids = todos os compassos da partitura, em ordem.
   Devolve { pontos: [{ pf, i }] em ordem, porId: Map(id do compasso → i) }, com i = índice do item na tela. */
export function montarGuia(base, atual, ids = []) {
  const a = itensDaCifra(base), r = casarItens(a, itensDaCifra(atual)), pontos = [], porId = new Map();
  a.forEach((x, k) => {
    if (r[k] < 0) return;
    if (x.pf != null && x.pf >= (pontos.at(-1)?.pf ?? 0)) pontos.push({ pf: x.pf, i: r[k] });
    if (x.id != null) porId.set(x.id, r[k]);
  });
  /* compasso que o conversor não mostra (só clave, pauta em branco) ou que foi apagado: vale o seguinte; no fim, o anterior */
  if (porId.size) {
    const tem = ids.map(id => porId.get(id));
    ids.forEach((id, k) => { if (tem[k] == null) porId.set(id, tem.slice(k).find(v => v != null) ?? tem.slice(0, k).findLast(v => v != null)); });
  }
  return { pontos, porId };
}
/* pf → { i, j, f }: está no item i, a uma fração f do caminho até o item j. Antes do primeiro, i = -1; depois do último, j = -1 */
export function lugarDoPf(pontos, pf, fim) {
  /* a mesma folga de linhaEm (roteiro-letra.js): a letra e o acorde de uma linha não têm a altura exata */
  let k = pontos.findLastIndex(p => p.pf <= pf + 0.004);
  const a = pontos[k]?.pf ?? 0, b = pontos[k + 1]?.pf ?? fim;
  return { i: pontos[k]?.i ?? -1, j: pontos[k + 1]?.i ?? -1, f: b > a ? Math.max(0, Math.min(1, (pf - a) / (b - a))) : 0 };
}
