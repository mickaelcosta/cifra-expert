// Funções puras das anotações por cima da cifra (a tela está em js/anotacoes.js).
// Formato guardado em ce_anot:<nome> = { v: [anotações], x: [ids apagados] }. Cada anotação tem i (id), p (página, 0…),
// c (posição da cor na paleta) e k (tipo):
//   'c' caneta e 'm' marca-texto: d = [x, y, dx, dy, dx, dy, …] em décimos de ponto do PDF (cada ponto é a diferença do anterior)
//   't' texto: t (texto), x, y (canto de cima, à esquerda, em pontos), z (tamanho da letra), g (giro da página quando foi escrito)
// As posições são sempre as da página sem giro; o giro só muda como ela é mostrada.
// `x` existe por causa da nuvem: sem ele, juntar as anotações de dois aparelhos traria de volta o que foi apagado (ver juntar).

export const LARGURA = { c: 1.6, m: 11 };
const MAX_X = 300;
export const novoId = () => Math.random().toString(36).slice(2, 9).padEnd(7, '0');

const num = Number.isFinite;
const valida = a => a && typeof a.i === 'string' && Number.isInteger(a.p) && a.p >= 0 && Number.isInteger(a.c) && a.c >= 0 && a.c < 4 &&
  (a.k === 't' ? typeof a.t === 'string' && a.t !== '' && num(a.x) && num(a.y) && num(a.z) && num(a.g)
    : (a.k === 'c' || a.k === 'm') && Array.isArray(a.d) && a.d.length >= 2 && a.d.length % 2 === 0 && a.d.every(num));
export function lerAnotacoes(txt) {
  try { const j = JSON.parse(txt || 'null'); return { v: Array.isArray(j?.v) ? j.v.filter(valida) : [], x: Array.isArray(j?.x) ? j.x.filter(i => typeof i === 'string') : [] }; }
  catch { return { v: [], x: [] }; }
}
/* null = nada para guardar */
export const escreverAnotacoes = a => a.v.length || a.x.length ? JSON.stringify(a) : null;

/* Troca a lista de anotações e anota em `x` o que saiu. O que volta (Desfazer) ganha outro id, porque o antigo já
   pode ter ido para a nuvem como apagado. */
export function trocar(a, nova) {
  const fica = new Set(nova.map(n => n.i));
  const x = [...new Set([...a.x, ...a.v.map(n => n.i).filter(i => !fica.has(i))])], fora = new Set(x);
  return { v: nova.map(n => fora.has(n.i) ? { ...n, i: novoId() } : n), x: x.slice(-MAX_X) };
}
/* Anotações feitas em dois aparelhos antes de sincronizar: ficam as dos dois, menos as apagadas em qualquer um.
   A mesma anotação mudada nos dois: vale a deste aparelho. */
export function juntar(aqui, la) {
  const x = [...new Set([...la.x, ...aqui.x])], fora = new Set(x), meus = new Set(aqui.v.map(a => a.i));
  return { v: [...la.v.filter(a => !meus.has(a.i)), ...aqui.v].filter(a => !fora.has(a.i)), x: x.slice(-MAX_X) };
}

/* ---------- Traço ---------- */
const longe = ([x, y], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
/* tira os pontos que não mudam o desenho (Douglas-Peucker): a tela manda uns 100 por segundo e tudo cabe no localStorage */
export function simplificar(pts, tol = 0.35) {
  if (pts.length < 3) return pts;
  const fica = new Set([0, pts.length - 1]), fila = [[0, pts.length - 1]];
  while (fila.length) {
    const [a, b] = fila.pop(); let m = -1, d = tol;
    for (let i = a + 1; i < b; i++) { const v = longe(pts[i], pts[a], pts[b]); if (v > d) { d = v; m = i; } }
    if (m > 0) { fica.add(m); fila.push([a, m], [m, b]); }
  }
  return pts.filter((_, i) => fica.has(i));
}
export function codificar(pts) {
  let ax = 0, ay = 0; const d = [];
  for (const p of pts) { const x = Math.round(p[0] * 10), y = Math.round(p[1] * 10); d.push(x - ax, y - ay); ax = x; ay = y; }
  return d;
}
export function decodificar(d) {
  let x = 0, y = 0; const pts = [];
  for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; pts.push([x / 10, y / 10]); }
  return pts;
}
/* o traço como caminho SVG, com curvas passando pelo meio de cada par de pontos */
const n1 = v => Math.round(v * 100) / 100;
export function caminho(pts) {
  const [a] = pts;
  if (pts.length === 1) return `M${n1(a[0])} ${n1(a[1])}h.01`;
  let s = `M${n1(a[0])} ${n1(a[1])}`;
  for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], q = pts[i + 1]; s += `Q${n1(p[0])} ${n1(p[1])} ${n1((p[0] + q[0]) / 2)} ${n1((p[1] + q[1]) / 2)}`; }
  const z = pts.at(-1);
  return s + `L${n1(z[0])} ${n1(z[1])}`;
}
/* a borracha (círculo de raio r, em pontos) encosta no traço? */
export function toca(a, x, y, r) {
  const pts = decodificar(a.d), lim = r + LARGURA[a.k] / 2;
  return pts.some((p, i) => longe([x, y], pts[Math.max(0, i - 1)], p) <= lim);
}

/* ---------- Página girada ----------
   Tela = fração da largura e da altura da página como ela aparece; página = pontos do PDF, sem giro. */
export const daTela = (fx, fy, rot, w, h) => rot === 90 ? [fy * w, (1 - fx) * h] : rot === 180 ? [(1 - fx) * w, (1 - fy) * h] : rot === 270 ? [(1 - fy) * w, fx * h] : [fx * w, fy * h];
export const paraTela = (x, y, rot, w, h) => rot === 90 ? [1 - y / h, x / w] : rot === 180 ? [1 - x / w, 1 - y / h] : rot === 270 ? [y / h, 1 - x / w] : [x / w, y / h];
export const matriz = (rot, w, h) => rot === 90 ? `matrix(0 1 -1 0 ${h} 0)` : rot === 180 ? `matrix(-1 0 0 -1 ${w} ${h})` : rot === 270 ? `matrix(0 -1 1 0 0 ${w})` : '';

/* quebra o texto para caber na largura da página; medir(texto) devolve a largura dele */
export function quebrar(txt, max, medir) {
  return txt.split('\n').flatMap(l => {
    const out = []; let at = '';
    for (const p of l.split(/(?<= )/)) {
      if (at && medir((at + p).trimEnd()) > max) { out.push(at.trimEnd()); at = ''; }
      at += p;
    }
    return [...out, at.trimEnd()];
  }).join('\n');
}
