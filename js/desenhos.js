// Sinais que alguns PDFs de partitura não trazem como texto comum: #, b, ° e o "repete o compasso" (%) desenhados como
// figurinhas, e o # e o b da fonte de música do LilyPond.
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

/* ---------- LilyPond ----------
   A fonte de música dele (Emmentaler) vai para o PDF com códigos dados por ordem de uso: o bemol é 3 numa cifra e 9 em outra. Só o
   nome do sinal na fonte diz qual é. Lemos da lista de operações, e não do texto, porque o pdf.js some com os códigos que
   seriam tab ou espaço. */
const DO_LILY = { 'accidentals.sharp': '#', 'accidentals.flat': 'b' };
export const temSinalNomeado = fonte => !!fonte?.differences?.some(n => DO_LILY[n]);
/* devolve [{ x, y, h, w, s, sinal, f, fonte }] em pontos, y = base. `fonteDe(nome)` = fonte carregada pelo pdf.js com fontExtraProperties */
export function sinaisDaFonte(ops, OPS, base, fonteDe) {
  const out = [], pilha = [];
  let g = { m: base, fonte: null, nome: '', tam: 1, ch: 0, pal: 0, esc: 1, entre: 0, sobe: 0 }, tm = [1, 0, 0, 1, 0, 0], lin = tm;
  const anda = (x, y) => { tm = lin = mult(lin, [1, 0, 0, 1, x, y]); };
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) { pilha.push(g); g = { ...g }; if (fn !== OPS.save && a?.[0]) g.m = mult(g.m, a[0]); }
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) g = pilha.pop() || g;
    else if (fn === OPS.transform) g.m = mult(g.m, a);
    else if (fn === OPS.beginText) tm = lin = [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.setFont) { g.nome = a[0]; g.tam = a[1]; g.fonte = fonteDe(a[0]); }
    else if (fn === OPS.setTextMatrix) tm = lin = [...a];
    else if (fn === OPS.moveText) anda(a[0], a[1]);
    else if (fn === OPS.setLeadingMoveText) { g.entre = a[1]; anda(a[0], a[1]); }
    else if (fn === OPS.setLeading) g.entre = -a[0];
    else if (fn === OPS.nextLine) anda(0, g.entre);
    else if (fn === OPS.setCharSpacing) g.ch = a[0];
    else if (fn === OPS.setWordSpacing) g.pal = a[0];
    else if (fn === OPS.setHScale) g.esc = a[0] / 100;
    else if (fn === OPS.setTextRise) g.sobe = a[0];
    else if (fn === OPS.showText) for (const c of a[0]) {
      if (typeof c === 'number') { tm = mult(tm, [1, 0, 0, 1, -c / 1000 * g.tam * g.esc, 0]); continue; }
      if (!c) continue;
      const larg = c.width * g.tam * (g.fonte?.fontMatrix?.[0] || 0.001), s = DO_LILY[g.fonte?.differences?.[c.originalCharCode]];
      if (s) { const t = mult(g.m, mult(tm, [1, 0, 0, 1, 0, g.sobe])); out.push({ x: t[4], y: t[5], h: Math.hypot(t[2], t[3]) * g.tam, w: Math.hypot(t[0], t[1]) * larg * g.esc, s, sinal: true, f: 'desenho', fonte: g.nome }); }
      tm = mult(tm, [1, 0, 0, 1, (larg + g.ch + (c.isSpace ? g.pal : 0)) * g.esc, 0]);
    }
  });
  return out;
}
/* troca os textos sem sentido desses sinais pelos sinais lidos */
export const trocarSinais = (itens, sinais) => itens.filter(t => !sinais.some(d => d.fonte === t.f && t.s.trim().length === 1 && Math.abs(d.x - t.x) < 1 && Math.abs(d.y - t.y) < 1)).concat(sinais);
