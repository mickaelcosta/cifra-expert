// Sinais que alguns PDFs de partitura desenham como figurinhas em vez de texto: #, b, ° e o "repete o compasso" (%).
// Funções puras: recebem a lista de operações da página (pdf.js) e a página em tons de cinza. Quem chama é js/cifra-texto.js.

const mult = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/* onde está cada figurinha da página: [{ x, y, w, h }] em pontos, y = alto. `base` = viewport.transform na escala 1 */
export function figurinhas(ops, OPS, base) {
  const out = [], pilha = []; let m = base;
  const poe = t => {
    const xs = [t[4], t[4] + t[0], t[4] + t[2], t[4] + t[0] + t[2]], ys = [t[5], t[5] + t[1], t[5] + t[3], t[5] + t[1] + t[3]], x = Math.min(...xs), y = Math.min(...ys);
    out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
  };
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) { pilha.push(m); if (fn !== OPS.save && a?.[0]) m = mult(m, a[0]); }
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) m = pilha.pop() || m;
    else if (fn === OPS.transform) m = mult(m, a);
    else if (fn === OPS.paintImageMaskXObject) poe(m);
    /* o pdf.js junta figurinhas seguidas: várias diferentes (Group) ou a mesma em vários lugares (Repeat) */
    else if (fn === OPS.paintImageMaskXObjectGroup) for (const g of a[0]) poe(mult(m, g.transform));
    else if (fn === OPS.paintImageMaskXObjectRepeat) for (let k = 0; k < a[5].length; k += 2) poe(mult(m, [a[1], a[2], a[3], a[4], a[5][k], a[5][k + 1]]));
  });
  return out;
}

/* Das figurinhas, só as que completam os acordes escritos em texto. `itens` = textos da página; `img` = { W, H, d: tinta 0 a 255 }
   da página inteira. Devolve itens no formato do conversor: { x, y, w, h, s, f, sinal } ou { …, igual: true }. */
export function sinaisDesenhados(figs, itens, img, larguraPt) {
  const k = img.W / larguraPt, notas = itens.filter(t => /^\/?[A-G](\/[A-G])?$/.test(t.s.trim())), out = [];
  if (!figs.length || !notas.length) return out;
  const h = notas.map(t => t.h).sort((a, b) => a - b)[notas.length >> 1];
  const tinta = (x0, y0, x1, y1) => { let n = 0, s = 0; for (let y = Math.max(0, Math.round(y0 * k)); y < Math.min(img.H, y1 * k); y++) for (let x = Math.max(0, Math.round(x0 * k)); x < Math.min(img.W, x1 * k); x++) { s += img.d[y * img.W + x]; n++; } return n ? s / n / 255 : 0; };
  for (const f of figs) {
    const p = f.w / f.h, tam = f.h / h, naLinha = notas.some(t => t.h > h * 0.8 && f.y + f.h > t.y - t.h * 0.95 && f.y < t.y + t.h * 0.1);
    if (!naLinha) continue;
    const it = { x: f.x, y: f.y + f.h, w: f.w, h: f.h, f: 'desenho' };
    /* sustenido e bemol são estreitos e altos; o bemol não tem nada no alto, à direita da haste */
    if (p > 0.2 && p < 0.42 && tam > 0.35 && tam < 1.3) out.push({ ...it, y: it.y - f.h * 0.15, s: tinta(f.x + f.w * 0.45, f.y + f.h * 0.05, f.x + f.w, f.y + f.h * 0.35) > 0.3 ? '#' : 'b', sinal: true });
    else if (p > 0.85 && p < 1.05 && tam > 0.25 && tam < 0.45) out.push({ ...it, s: '°', sinal: true });
    else if (p > 1.15 && p < 1.4 && tam > 0.4 && tam < 0.75) out.push({ ...it, s: '%', igual: true });
  }
  return out;
}
