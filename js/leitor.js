// Lê os acordes das grades de compassos que são só imagem (cifras escaneadas), comparando a tinta de cada pauta com os
// modelos de leitor-modelos.js. O OCR comum não serve aqui: ele se perde com as linhas da pauta atrás das letras.
// Funções puras (sem DOM): recebem a página em tons de cinza. Quem chama é js/cifra-texto.js.
import { MODELOS } from './leitor-modelos.js';
import { ehAcorde } from './acordes.js';

const K = 2; /* pixels por ponto na conta; 1 ponto = 1/6 do espaço entre as linhas da pauta */
const ALTO = 34, PE = 12; /* faixa lida, em pontos: do pé da pauta para cima e para baixo */
const CUSTO = 5; /* quanto uma letra precisa explicar de tinta para valer a pena */

/* modelo no tamanho e no borrão da página */
function modelo(chave, esc, borrao) {
  const [letra, w, h, topo, txt] = MODELOS[chave], e = (chave[0] === '%' ? 24 / 22 : esc) * K / 1.5;
  const m = Math.ceil(borrao * 2), W = Math.max(1, Math.round(w * e)), H = Math.max(1, Math.round(h * e)), T = new Float32Array((W + 2 * m) * (H + 2 * m)), LW = W + 2 * m;
  const v = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : parseInt(txt[y * w + x], 16) / 15;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = (x + 0.5) * w / W - 0.5, b = (y + 0.5) * h / H - 0.5, i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j;
    T[(y + m) * LW + x + m] = (v(i, j) * (1 - p) + v(i + 1, j) * p) * (1 - q) + (v(i, j + 1) * (1 - p) + v(i + 1, j + 1) * p) * q;
  }
  return { letra, tipo: chave[0], w: LW, h: H + 2 * m, y: Math.round(topo * e) - m, m, d: borrar(T, LW, H + 2 * m, borrao) };
}
function borrar(T, w, h, s) {
  if (s < 0.3) return T;
  const r = Math.ceil(s * 2), g = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))), t = g.reduce((a, b) => a + b);
  const passa = (A, dx, dy) => { const B = new Float32Array(A.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) { const a = x + i * dx, b = y + i * dy; if (a >= 0 && b >= 0 && a < w && b < h) v += A[b * w + a] * g[i + r]; } B[y * w + x] = v / t; } return B; };
  return passa(passa(T, 1, 0), 0, 1);
}
const conjunto = (esc, borrao) => Object.keys(MODELOS).map(k => modelo(k, esc, borrao)).concat({ ...modelo('g#', esc * 0.74, borrao), y: modelo('pb', esc, borrao).y, tipo: 'p' });

/* a faixa de um compasso, sem as linhas da pauta: 0 = papel, 1 = tinta */
function faixa(img, c) {
  const sp = (c.y1 - c.y0) / 4, u = sp / 6 / K, W = Math.max(1, Math.floor((c.x1 - c.x0) / u)), H = (ALTO + PE) * K, d = new Float32Array(W * H);
  const px = (x, y) => { x = Math.max(0, Math.min(img.W - 1.001, x)); y = Math.max(0, Math.min(img.H - 1.001, y)); const i = x | 0, j = y | 0, p = x - i, q = y - j, o = j * img.W + i; return ((img.d[o] * (1 - p) + img.d[o + 1] * p) * (1 - q) + (img.d[o + img.W] * (1 - p) + img.d[o + img.W + 1] * p) * q) / 255; };
  const n = Math.max(1, Math.round(u));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) v += px(c.x0 + (x + (a + 0.5) / n) * u - 0.5, c.y1 + (y - ALTO * K + (b + 0.5) / n) * u - 0.5);
    d[y * W + x] = v / (n * n);
  }
  /* cada linha da pauta tem um cinza próprio: é o tom mais comum da fileira (a mediana) */
  const f = new Float32Array(W);
  for (let y = 0; y < H; y++) {
    f.set(d.subarray(y * W, y * W + W)); const s = Array.from(f).sort((a, b) => a - b), t = s[Math.floor(W * 0.4)];
    if (t > 0.03) for (let x = 0; x < W; x++) d[y * W + x] = Math.max(0, (d[y * W + x] - t) / Math.max(0.15, 1 - t));
  }
  return { W, H, d, u };
}
/* melhor sequência de letras que explica a tinta do compasso (programação dinâmica nas colunas) */
function decifrar(f, mods, base) {
  const { W, H, d } = f, vaz = new Float32Array(W + 1);
  for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y < H; y++) s += d[y * W + x] ** 2; vaz[x + 1] = vaz[x] + s; }
  const best = new Float64Array(W + 1).fill(1e18), de = new Array(W + 1); best[0] = 0;
  for (let x = 0; x < W; x++) {
    const v = best[x] + vaz[x + 1] - vaz[x];
    if (v < best[x + 1]) { best[x + 1] = v; de[x + 1] = [x, null]; }
    for (const m of mods) {
      const w = m.w - 2 * m.m, xa = x - m.m, fim = x + w; if (fim > W) continue;
      const tinta = vaz[fim] - vaz[x]; if (tinta < CUSTO) continue;
      const y0 = ALTO * K + m.y + (m.tipo === '%' ? -6 * K : base); let e = tinta;
      /* (I − T)² = I² − 2·I·T + T², só na largura da letra */
      for (let y = Math.max(0, -y0); y < m.h && y0 + y < H; y++) for (let i = m.m; i < m.m + w; i++) { const t = m.d[y * m.w + i]; if (t > 0.02) e += t * (t - 2 * d[(y0 + y) * W + xa + i]); }
      const c = best[x] + e + CUSTO;
      if (c < best[fim]) { best[fim] = c; de[fim] = [x, m, 1 - Math.max(0, e) / tinta]; }
    }
  }
  const out = []; for (let x = W; x > 0; x = de[x][0]) if (de[x][1]) out.unshift({ x: de[x][0], x1: x, m: de[x][1], q: de[x][2] });
  return { erro: best[W], tinta: vaz[W], letras: out };
}

/* E e F só diferem na perna de baixo, que cai em cima de uma linha da pauta: decide pela pontinha dela, que sobe à direita */
function eOuF(f, l, { esc, base }) {
  const x0 = l.x + Math.round(9.5 * esc * K), x1 = l.x + Math.round(14 * esc * K), y1 = ALTO * K + base - Math.round(1.2 * esc * K), y0 = ALTO * K + base - Math.round(4 * esc * K);
  let n = 0, t = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1 && x < f.W; x++) { n += f.d[y * f.W + x]; t++; }
  return n / t > 0.22 ? 'E' : 'F';
}

/* img: { W, H, d: tinta de 0 a 255 }; compassos: [{ pi, sys, x0, x1, y0, y1 }] em pixels (y0/y1 = 1º e último traço da pauta).
   Devolve [{ s, x, x1, y, h, q } | { igual: true, … }] em pixels: um item por acorde, no formato que o conversor junta aos textos.
   `pausa` é chamada entre os pedaços da conta (1 a 3 s por página), para a tela não travar.
   q = quanto da tinta os modelos explicam (0 a 1); perto de 1 é leitura segura. */
export async function lerAcordesDaImagem(img, compassos, pausa = async () => {}) {
  const cs = compassos.map(c => ({ c, f: faixa(img, c) })).filter(o => o.f.W > 12 * K);
  if (!cs.length) return [];
  /* descobre o tamanho da letra, a altura dela na pauta e o borrão com uma amostra (longe da clave) */
  const am = cs.filter((o, i) => cs[i - 1]?.c.sys === o.c.sys).sort((a, b) => a.f.W - b.f.W); const passo = Math.max(1, Math.floor(am.length / 7)), amostra = (am.length ? am : cs).filter((_, i) => i % passo === 0).slice(0, 8);
  let jeito = null;
  const testa = async (esc, bo, base) => { await pausa(); const mods = conjunto(esc, bo); let e = 0, t = 0; for (const o of amostra) { const r = decifrar(o.f, mods, base); e += r.erro; t += r.tinta; } if (!jeito || e / t < jeito.v) jeito = { v: e / t, esc, bo, base }; };
  for (const esc of [18 / 22, 20 / 22, 1, 24 / 22]) for (const base of [-9, -7.5, -6, -4.5]) await testa(esc, 1.2, base * K);
  for (let k = 0, ant = 0; k < 4 && jeito.v !== ant; k++) {
    ant = jeito.v; const { esc, bo, base } = jeito;
    for (const b of [-2, -1, 1, 2]) await testa(esc, bo, base + b);
    for (const d of [-1, -0.5, 0.5, 1]) await testa(jeito.esc + d / 22, bo, jeito.base);
    for (const b of [0.4, 0.8, 1.2, 1.6, 2]) if (b !== bo) await testa(jeito.esc, b, jeito.base);
  }
  const mods = conjunto(jeito.esc, jeito.bo), out = []; out.jeito = jeito;
  for (const { c, f } of cs) {
    await pausa();
    /* papel torto ou letra fora do lugar: tenta também um pixel acima e um abaixo */
    const r = [0, -1, 1].map(b => decifrar(f, mods, jeito.base + b)).reduce((a, b) => b.erro < a.erro ? b : a), pt = f.u * K, ls = r.letras.filter(l => l.q > 0.35);
    for (const l of ls) if (l.m.tipo === 'G' && /[EF]/.test(l.m.letra)) l.letra = eOuF(f, l, jeito);
    const px = x => c.x0 + x * f.u, y = c.y1 + jeito.base / K * pt, h = 22 * jeito.esc * pt;
    let g = null;
    for (const l of ls) {
      if (l.m.tipo === '%') { if (l.q > 0.45) out.push({ igual: true, x: px(l.x), x1: px(l.x1), y, h, q: l.q }); g = null; continue; }
      const nota = l.m.tipo === 'G' && /[A-G]/.test(l.m.letra) && !/\/$/.test(g?.s || '');
      if (!g || nota || l.x - g.f > 7 * K) { g = { s: '', x: px(l.x), y, h, q: 1, c }; out.push(g); }
      g.s += (l.letra || l.m.letra).replace('º', '°'); g.f = l.x1; g.x1 = px(l.x1); g.q = Math.min(g.q, l.q);
    }
  }
  /* "(9/#11)": a barra fina some entre os números, e "b11" não existe em cifra */
  for (const g of out) if (g.s) g.s = g.s.replace(/(\d)\(?([#b])(?=\d+\))/g, (m, n, a, i, t) => t.slice(0, i).includes('(') ? n + '/' + a : m).replace(/\((\d|13)\/?4?\/?#?11\)/, '($1/#11)').replace('b11', '#11');
  return Object.assign(out.filter(g => g.igual || ehAcorde(g.s)), { jeito, resto: out.filter(g => !g.igual && !ehAcorde(g.s)) });
}
