// Leitura da cifra: texto do PDF, OCR de cifras escaneadas, pautas, compassos, fórmula de compasso,
// andamento escrito e o modelo da partitura (ritornelos, casas, D.C./D.S.).
import { store } from './util.js';
import { avisarErro } from './erros.js';
import { toks } from './nomes.js';
import { itensDeDiagrama } from './linhas-de-diagrama.js';
import { S, flash } from './app.js';

/* ---------- OCR (cifras escaneadas, que são só imagem) ---------- */
const OCR_MIN = 120, TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/';
/* o hash garante que o arquivo do CDN é o esperado; muda junto com a versão */
const TESS_HASH = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F';
let ocrW = null;
function ocrWorker() {
  if (!ocrW) ocrW = (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = TESS + 'tesseract.min.js'; s.integrity = TESS_HASH; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => no(new Error('OCR indisponível')); document.head.append(s);
    });
    const w = await Tesseract.createWorker('por', 1, {
      workerPath: TESS + 'worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int'
    });
    await w.setParameters({ preserve_interword_spaces: '1' });
    return w;
  })().catch(e => { ocrW = null; throw e; });
  return ocrW;
}
/* devolve as palavras da página no mesmo formato do texto do PDF ({x, y da base, h, w, s}, em pontos) */
async function ocrPage(page, vp, name, i, n, tok) {
  const key = 'ce_ocr:' + name + ':' + i;
  try { const c = JSON.parse(store.get(key) || 'null'); if (c) return c.map(([x, y, h, w, s]) => ({ x, y, h, w, s })); } catch {}
  try {
    flash('Lendo a cifra escaneada (OCR), página ' + (i + 1) + ' de ' + n + '…');
    const sc = Math.min(3, 2600 / Math.max(vp.width, vp.height)), v2 = page.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = Math.round(v2.width); c.height = Math.round(v2.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: v2 }).promise;
    const w = await ocrWorker();
    if (S?.tok !== tok) return null;
    const { data } = await w.recognize(c);
    /* acorde de uma letra lido em dobro ("Cc", "Gg") */
    const fix = t => t.trim().replace(/^([A-G])([a-g])$/, (m, a, b) => a.toLowerCase() === b ? a : m);
    /* em partitura escaneada o OCR "lê" pautas e notas como letras soltas: fica só o que ele leu com segurança */
    const out = (data.words || []).filter(x => { const t = fix(x.text); return /[\p{L}\p{N}]/u.test(t) && (x.confidence >= 80 || (x.confidence >= 70 && CHORD.test(t))); }).map(x => {
      const b = x.bbox, h = (b.y1 - b.y0) / sc;
      return { x: b.x0 / sc, y: b.y1 / sc, h: Math.max(4, h), w: (b.x1 - b.x0) / sc, s: fix(x.text) };
    });
    store.set(key, JSON.stringify(out.map(o => [Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10, Math.round(o.h * 10) / 10, Math.round(o.w * 10) / 10, o.s])));
    flash(out.length ? 'Cifra escaneada lida por OCR.' : 'Não encontrei texto na imagem da cifra.');
    return out;
  } catch (e) { avisarErro('ocr', e); flash('Não deu para ler a cifra escaneada (OCR).'); return null; }
}

/* linhas de texto do PDF (para casar com a letra) */
const CHORD = /^\(?[A-G][#b♯♭]?(m|M|maj|min|dim|aug|sus|add|°|º|ø|\+|-)?[0-9]*(\([^)]*\))?(M|maj|sus|add)?[0-9]*(\/[A-G][#b♯♭]?)?\)?$/;
/* lê o texto de todas as páginas e preenche S.rows (linhas: { pf, fx, text, diagrama }; diagrama = a linha é só desenho de acordes), S.items (palavras com posição
   na página: fx/fy em fração; x, y da base, h e w em pontos; f = fonte, que o conversor.js usa) e S.lyric (as linhas que parecem letra, não acordes). Sobe S.ver para os modelos recalcularem. */
export async function readRows(tok) {
  const rows = [], items = [];
  for (let i = 0; i < S.pages.length; i++) {
    const p = S.pages[i];
    let tc; try { tc = await p.page.getTextContent(); } catch { continue; }
    if (S.tok !== tok) return;
    const vp = p.page.getViewport({ scale: 1 });
    let items0 = tc.items.filter(it => it.str && it.str.trim()).map(it => {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      const h = Math.hypot(it.transform[2], it.transform[3]) || 10;
      return { x, y, h, w: it.width * vp.scale, s: it.str, f: it.fontName };
    });
    /* página escaneada (sem texto, ou só um cabeçalho): lê a imagem com OCR */
    /* página com pouco texto porque só tem desenhos de acordes não é escaneada: o OCR leria os traços como letras */
    const soDesenhos = () => { const d = itensDeDiagrama([...items, ...items0.map(it => ({ ...it, pi: i }))]); return [...d].some(t => t.pi === i); };
    if (items0.reduce((n, it) => n + it.s.trim().length, 0) < OCR_MIN && !soDesenhos()) {
      const o = await ocrPage(p.page, vp, S.name, i, S.pages.length, tok);
      if (S.tok !== tok) return;
      /* o texto que o PDF já tem (ex.: o rodapé "CD – … – MÚSICA") vale mais que o OCR da mesma linha */
      if (o) items0 = items0.concat(o.filter(w => !items0.some(it => Math.abs(it.y - w.y) < Math.max(it.h, w.h) * 0.8)));
    }
    items0.sort((a, b) => a.y - b.y || a.x - b.x);
    for (const it of items0) items.push(it.item = { pi: i, fx: it.x / vp.width, fy: (it.y - it.h / 2) / vp.height, s: it.s, x: it.x, y: it.y, h: it.h, w: it.w, f: it.f || '' });
    let row = null;
    for (const it of items0) {
      if (!row || Math.abs(it.y - row.y) > Math.max(2, it.h * 0.35)) { row = { y: it.y, h: it.h, parts: [] }; rows.push(row); row.pf = i; row.vh = vp.height; row.vw = vp.width; }
      row.parts.push(it);
    }
  }
  const diag = itensDeDiagrama(items);
  S.rows = rows.map(r => {
    r.parts.sort((a, b) => a.x - b.x);
    let t = '', end = -1e9;
    for (const it of r.parts) { t += (it.x - end > it.h * 0.2 ? ' ' : '') + it.s; end = it.x + it.w; }
    t = t.replace(/\s+/g, ' ').trim();
    return { pf: r.pf + Math.max(0, (r.y - r.h) / r.vh), fx: r.parts[0].x / r.vw, text: t, diagrama: r.parts.every(it => diag.has(it.item)) };
  });
  S.items = items;
  S.lyric = S.rows.filter(r => {
    if (r.diagrama) return false;
    const w = r.text.split(' ').filter(x => !/^[|\-–.:x0-9]+$/i.test(x));
    if (!w.length || !/\p{L}{2}/u.test(r.text)) return false;
    return w.filter(x => CHORD.test(x)).length / w.length < 0.6 && toks(r.text).length > 0;
  });
  S.read = true; S.ver++;
}

/* linhas de pauta e compassos (partituras), lidos da imagem da página.
   Devolve { W, H, staves: [{ top, bot, l, r, sp, bars: [{ x0, x1, thick, dl, dr }], brk, ts }], syms } em pixels da imagem:
   sp = espaço entre as linhas da pauta, dl/dr = pontos de ritornelo à esquerda/direita de uma barra grossa,
   bot2 = fim da pauta de baixo e junto = é a pauta de baixo (piano), brk = colchetes de casa (1., 2.), ts = fórmula de compasso desenhada, syms = Segno e Coda desenhados. */
export function findStaves(c) {
  const W = c.width, H = c.height;
  let d; try { d = c.getContext('2d').getImageData(0, 0, W, H).data; } catch { return { W, H, staves: [] }; }
  const dark = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const k = (y * W + x) * 4; return d[k + 3] > 100 && d[k] + d[k + 1] + d[k + 2] < 500; };
  /* traços finos podem sair cinza-claro (antialias): aqui vale um limite mais tolerante */
  const darkL = (x, y) => { const k = (y * W + x) * 4; return d[k + 3] > 60 && d[k] + d[k + 1] + d[k + 2] < 660; };
  const lines = [], tol = Math.max(3, Math.round(W / 300));
  for (let y = 0; y < H; y++) {
    /* trecho escuro mais longo da linha, tolerando pequenas falhas */
    let l = -1, last = -1e9, best = 0, bl = 0, br = 0;
    for (let x = 0; x < W; x++) {
      if (!darkL(x, y)) continue;
      if (x - last > tol) l = x;
      last = x;
      if (x - l > best) { best = x - l; bl = l; br = x; }
    }
    if (best > W * 0.2) {
      const last = lines.at(-1);
      if (last && y - last.y2 <= 1) { last.y2 = y; last.best = Math.max(last.best, best); } else lines.push({ y1: y, y2: y, l: bl, r: br, best });
    }
  }
  const weak = lines.filter(x => x.best <= W * 0.4);
  lines.splice(0, lines.length, ...lines.filter(x => x.best > W * 0.4));
  const staves = [];
  /* última linha da música, com poucos compassos: 5 traços curtos do mesmo tamanho e com espaços iguais também são pauta */
  for (let i = 0; i + 4 < weak.length; i++) {
    const v = weak.slice(i, i + 5), m = v.map(x => (x.y1 + x.y2) / 2), e = m.slice(1).map((y, k) => y - m[k]);
    if (Math.max(...e) - Math.min(...e) > 2 || e[0] < 4 || e[0] > H * 0.02 || v.some(x => Math.abs(x.l - v[0].l) > 6 || Math.abs(x.r - v[0].r) > 6)) continue;
    if (lines.some(x => Math.abs((x.y1 + x.y2) / 2 - m[2]) < e[0] * 4)) continue;
    lines.push(...v); i += 4;
  }
  lines.sort((a, b) => a.y1 - b.y1);
  let g = [];
  const flush = () => {
    /* colchete de casa (1., 2.) da largura da pauta e colado nela: não é o 6º traço. Os traços da pauta têm espaços iguais */
    const meio = x => (x.y1 + x.y2) / 2;
    while (g.length > 5) {
      const v = g.slice(1).map((x, i) => meio(x) - meio(g[i])), med = v.slice().sort((a, b) => a - b)[v.length >> 1];
      if (v.at(-1) > med * 1.4) g.pop(); else if (v[0] > med * 1.4) g.shift(); else break;
    }
    if (g.length >= 4) staves.push({ top: g[0].y1, bot: g.at(-1).y2, l: Math.min(...g.map(x => x.l)), r: Math.max(...g.map(x => x.r)), n: g.length, rows: g.map(x => [x.y1, x.y2]) });
    g = [];
  };
  for (const ln of lines) {
    const c0 = (ln.y1 + ln.y2) / 2, p = g.at(-1);
    /* pautas de piano muito juntas: com 5 traços já lidos, um vão bem maior que o deles começa outra pauta */
    const meio = x => (x.y1 + x.y2) / 2;
    if (p && (c0 - meio(p) > H * 0.02 || g.length >= 5 && c0 - meio(p) > (meio(p) - meio(g[0])) / (g.length - 1) * 1.8)) flush();
    g.push(ln);
  }
  flush();
  /* piano: duas pautas ligadas pelas mesmas barras, que descem da de cima até a de baixo sem falha. Conta como um sistema só:
     as barras ficam na pauta de cima (com `bot2`, o fim da de baixo) e a de baixo sai marcada com `junto` */
  for (let i = 0; i + 1 < staves.length; i++) {
    const a = staves[i], b = staves[i + 1], h = a.bot - a.top;
    if (b.top - a.bot > h * 3.5 || a.r - a.l < W * 0.4) continue;
    const xs = [];
    for (let x = Math.max(0, a.l - 2); x <= Math.min(W - 1, a.r + 2); x++) {
      let falta = 0; for (let y = a.top; y <= b.bot && falta < 3; y++) if (!darkL(x, y)) falta++;
      if (falta < 3) xs.push(x);
    }
    if (xs.filter((x, k) => !k || x - xs[k - 1] > h / 4).length < 3) continue;
    a.liga = xs; a.bot2 = b.bot; b.junto = true; i++;
  }
  for (const s of staves) {
    /* completa a pauta com traços mais curtos que faltaram (ex.: o 5º traço) */
    for (let sp0 = (s.bot - s.top) / (s.n - 1), k = 0; s.n < 5 && k < 2; k++) {
      const below = weak.find(x => Math.abs((x.y1 + x.y2) / 2 - s.bot - sp0) < sp0 * 0.3);
      if (below) { s.bot = below.y2; s.n++; s.rows.push([below.y1, below.y2]); continue; }
      const above = weak.find(x => Math.abs(s.top - sp0 - (x.y1 + x.y2) / 2) < sp0 * 0.3);
      if (above) { s.top = above.y1; s.n++; s.rows.unshift([above.y1, above.y2]); continue; }
    }
    const hgt = s.bot - s.top, sp = hgt / (s.n - 1), ext = Math.max(2, Math.round(sp * 0.6));
    s.sp = sp;
    const onLine = y => s.rows.some(([a, b]) => y >= a - 1 && y <= b + 1);
    /* barras de compasso: colunas escuras do 1º ao último traço da pauta, que não passam dela (a clave e as hastes passam) */
    /* ligadura ou colchete que passa perto, sem encostar: há papel branco entre a pauta e ele (a haste de nota continua sem falha) */
    const solto = (x, y, d) => { for (let k = 1; k < ext; k++) if (!darkL(x, y + d * k)) return true; return false; };
    /* o que passa por cima da barra é o tracinho do colchete de casa (1., 2.): ele sobe até uma linha
       horizontal fina e comprida (a haste de nota sobe até uma barra grossa de colcheias, ou não acha linha nenhuma) */
    const colchete = x => {
      let y = s.top - ext; while (y > 0 && dark(x, y)) y--;
      y++;
      if (s.top - y < sp || s.top - y > sp * 6) return false;
      /* para a direita (começo da casa) ou para a esquerda (fim da casa anterior) */
      return [1, -1].some(d => {
        for (let k = 2; k < sp * (d > 0 ? 3 : 7); k++) if (!darkL(x + d * k, y) && !darkL(x + d * k, y + 1)) return false;
        let n = 0; for (let k = -3; k <= sp * 0.8; k++) if (dark(x + d * Math.round(sp * 1.5), y + k)) n++;
        return n <= sp * 0.35;
      });
    };
    const colunas = dk => {
      const out = [];
      for (let x = Math.max(0, s.l - 2); x <= Math.min(W - 1, s.r + 2); x++) {
        let n = 0;
        for (let y = s.top; y <= s.bot; y++) if (dk(x, y)) n++;
        if (n < (hgt + 1) * 0.95) continue;
        if (dark(x, s.bot + ext) && !solto(x, s.bot, 1) || dark(x, s.top - ext) && !solto(x, s.top, -1) && !colchete(x)) continue;
        out.push(x);
      }
      return out;
    };
    let cols = s.liga || colunas(dark);
    /* cifra escaneada: a barra fina sai cinza-claro e nenhuma passa no limite normal (só as das pontas ou as grossas) */
    const claras = colunas(darkL), dentro = c => c.filter((x, i) => x > s.l + sp && x < s.r - sp && x - (c[i - 1] ?? -9) > 1).length;
    if (!s.liga && dentro(claras) >= 2 && dentro(cols) < dentro(claras) / 2) cols = claras;
    const bars = [];
    for (const x of cols) { const b = bars.at(-1); if (b && x - b.x1 <= 1) b.x1 = x; else bars.push({ x0: x, x1: x }); }
    const cx = [];
    for (const b of bars) {
      b.thick = b.x1 - b.x0 + 1 >= Math.max(3, sp * 0.3);
      const p = cx.at(-1);
      if (p && b.x0 - p.x1 < sp * 0.9) { p.x1 = b.x1; p.thick ||= b.thick; p.parts++; } else cx.push({ ...b, parts: 1 });
    }
    /* pontinhos de ritornelo: dois pontos nos espaços do meio, ao lado da barra */
    const box = (xa, xb, yc, hh = 0.22) => {
      let n = 0, t = 0;
      for (let x = Math.round(xa); x <= Math.round(xb); x++) for (let y = Math.round(yc - sp * hh); y <= Math.round(yc + sp * hh); y++) { if (onLine(y)) continue; t++; if (dark(x, y)) n++; }
      return t ? n / t : 0;
    };
    const dots = (xa, xb) => {
      const a = box(xa, xb, s.top + sp * 1.5), b = box(xa, xb, s.top + sp * 2.5);
      /* o vão entre os dois pontos: basta um dos lados limpo (com a pauta pequena, a borda do ponto encosta numa das faixas) */
      const gap = Math.min(box(xa, xb, s.top + sp * 1.78, 0.06), box(xa, xb, s.top + sp * 2.22, 0.06));
      return a > 0.12 && b > 0.12 && gap < Math.min(a, b) * 0.6;
    };
    /* haste de nota não é barra: a cabeça da nota ou a barra de colcheias fica colada numa das pontas (barra de compasso tem espaço livre dos dois lados) */
    const glued = (xa, xb, ya, yb) => {
      let n = 0, t = 0;
      for (let x = Math.round(xa); x <= Math.round(xb); x++) for (let y = Math.round(ya); y <= Math.round(yb); y++) { if (onLine(y)) continue; t++; if (dark(x, y)) n++; }
      if (!t || n / t <= 0.3) return false;
      /* ligadura que atravessa a barra é um risco fino; a cabeça da nota e a barra de colcheias são grossas */
      let g = 0, c = 0;
      for (let x = Math.round(xa); x <= Math.round(xb); x++, c++) {
        let run = 0, mx = 0;
        for (let y = Math.round(ya - sp * 0.3); y <= Math.round(yb + sp * 0.3); y++) { run = dark(x, y) ? run + 1 : 0; if (run > mx) mx = run; }
        if (mx > sp * 0.42) g++;
      }
      return g >= c * 0.6;
    };
    const stem = b => {
      const w = Math.max(2, sp * 0.45), pontas = [[s.top, s.top + sp * 0.9], [s.bot - sp * 0.9, s.bot], [s.top - sp * 0.8, s.top], [s.bot, s.bot + sp * 0.8]];
      return pontas.some(([ya, yb]) => glued(b.x1 + 1, b.x1 + w, ya, yb) || glued(b.x0 - w, b.x0 - 1, ya, yb));
    };
    for (let i = cx.length - 1; i >= 0; i--) if (!s.liga && !cx[i].thick && cx[i].parts === 1 && cx[i].x0 > s.l + sp && cx[i].x1 < s.r - sp && stem(cx[i])) cx.splice(i, 1);
    /* ritornelo = barra grossa com pontinhos colados nela */
    for (const b of cx) if (b.thick) { b.dl = dots(b.x0 - sp * 0.9, b.x0 - 1); b.dr = dots(b.x1 + 1, b.x1 + sp * 0.9); }
    s.bars = cx;
    /* colchetes de casa (1., 2.): linha horizontal acima da pauta com um tracinho descendo na ponta esquerda */
    s.brk = [];
    for (let y = Math.max(0, Math.round(s.top - sp * 5)); y < s.top - sp * 0.6; y++) {
      let run0 = -1, gap = 0;
      for (let x = Math.round(s.l - sp); x <= s.r + 8; x++) {
        if (x <= s.r + 6 && dark(x, y)) { /* as 2 colunas a mais fecham o colchete que vai até o fim da pauta */ if (run0 < 0) run0 = x; gap = 0; continue; }
        if (run0 >= 0 && ++gap > 1) {
          const x1 = x - gap;
          if (x1 - run0 >= sp * 2) {
            let tick = 0; for (let yy = y + 1; yy < y + sp * 0.9; yy++) if (dark(run0, yy) || dark(run0 + 1, yy)) tick++;
            if (tick >= sp * 0.6 && !s.brk.some(b => Math.abs(b.y - y) < sp * 0.5 && Math.abs(b.x0 - run0) < sp)) s.brk.push({ x0: run0, x1, y });
            /* duas casas na mesma linha, sem espaço entre elas: a segunda começa no tracinho que desce no meio */
            if (tick >= sp * 0.6) for (let xx = Math.round(run0 + sp * 5); xx < x1 - sp * 3; xx++) {
              let t = 0; for (let yy = y + 1; yy < y + sp * 1.2; yy++) if (dark(xx, yy)) t++;
              if (t < sp || dark(xx + 3, y + Math.round(sp * 0.4))) continue;
              if (!s.brk.some(b => Math.abs(b.y - y) < sp * 0.5 && Math.abs(b.x0 - xx) < sp)) s.brk.push({ x0: xx, x1, y });
              xx += Math.round(sp);
            }
          }
          run0 = -1; gap = 0;
        }
      }
    }
    s.ts = timeSigAt(s, dark, sp);
    delete s.rows; delete s.liga;
  }
  /* símbolos desenhados: Segno e Coda (comparando com modelos 16×16) */
  const syms = [];
  if (staves.length) {
    const sp = staves.map(s => s.sp).sort((a, b) => a - b)[staves.length >> 1];
    const lab = new Int32Array(W * H), qx = new Int32Array(W * H);
    let id = 0;
    const boxes = [];
    for (let y0 = 0; y0 < H; y0++) for (let x0 = 0; x0 < W; x0++) {
      if (lab[y0 * W + x0] || !dark(x0, y0)) continue;
      id++; let h = 0, t = 0, bx0 = x0, bx1 = x0, by0 = y0, by1 = y0, n = 0;
      qx[t++] = y0 * W + x0; lab[y0 * W + x0] = id;
      while (h < t) {
        const p = qx[h++], x = p % W, y = (p - x) / W; n++;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const q = yy * W + xx;
          if (!lab[q] && dark(xx, yy)) { lab[q] = id; qx[t++] = q; }
        }
      }
      const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
      if (bh >= sp * 1.2 && bh <= sp * 5 && bw >= sp * 0.8 && bw <= sp * 4) boxes.push({ id, x0: bx0, x1: bx1, y0: by0, y1: by1, n });
    }
    const grid = b => {
      const g = new Float32Array(256), bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
        const xa = Math.floor(b.x0 + i * bw / 16), xb = Math.max(xa + 1, Math.floor(b.x0 + (i + 1) * bw / 16));
        const ya = Math.floor(b.y0 + j * bh / 16), yb = Math.max(ya + 1, Math.floor(b.y0 + (j + 1) * bh / 16));
        let n = 0, t = 0;
        for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { t++; if (dark(x, y)) n++; }
        g[j * 16 + i] = t ? n / t : 0;
      }
      return g;
    };
    const corr = (a, b) => {
      let ma = 0, mb = 0; for (let i = 0; i < 256; i++) { ma += a[i]; mb += b[i]; } ma /= 256; mb /= 256;
      let s = 0, da = 0, db = 0; for (let i = 0; i < 256; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; da += x * x; db += y * y; }
      return s / (Math.sqrt(da * db) + 1e-9);
    };
    for (const b of boxes) {
      const asp = (b.y1 - b.y0 + 1) / (b.x1 - b.x0 + 1), g = grid(b);
      for (const [type, tp, a0] of [['segno', TPL.segno, 1.36], ['coda', TPL.coda, 1]]) {
        if (asp < a0 * 0.7 || asp > a0 * 1.35) continue;
        const r = corr(g, tp);
        if (r > 0.72) syms.push({ type, r, x0: b.x0 / W, x1: b.x1 / W, y0: b.y0 / H, y1: b.y1 / H });
      }
    }
  }
  return { W, H, staves, syms };
}
/* fórmula de compasso desenhada no começo da pauta (quando o PDF não traz os números como texto) */
/* modelos 16×16 dos números de compasso nas fontes musicais mais usadas (Leland do MuseScore e Bravura), mais um genérico */
const DIGSRC = {"L0": "0000259999850000000599833599810000599900004998200299960000399980089996000039999239999600003999955999960000399996899996000039999959999600003999995999960000399998599996000039999609999600003999940399960000399991007998000039993000189950028993000000369999851000", "L1": "0000289999950000000089999995000000089999999500000069969999950000059925999995000039930599999500009930059999950000230005999995000000000599999500000000059999950000000005999995000000000599999500000000059999950000000005999995000003333699999633320999999999999998", "L2": "0004899999986200039962003899995039999500029999938999996000999996999999900099999669999960039999940566650039999980000000069999950000000389996400000003898420000058005982000000029606999964000028946996899996669991995003999999996099900039999998008980000389975000", "L3": "0025699999986200059984336999998139999300028999958999990000599997599999000059999806999300028999950000333669999950000399999999800000000233589999510000000000899995289994000069999959999900004999995999990000599999399993000089999503996333699999500005699999865200", "L4": "0000399999930000000049999997000000006999999100000000799999300000000099999300000000059999303930000009999605995000005999328999500001999303999950000599300399995000399633359999633369999999999999990333333599996332000000039999500000002335999963330000899999999999", "L5": "5996666666699990599999999999993059999999999982005993356653300000599000000000000059903566666520005999999999999820599952003899999259960000006999960363200000399999599998200009999999999950002999999999995000599996899998000299999208998333699998200025899999652000", "L6": "0000057999985000000399985358993000599960002899920399991000999994299999000099999469999900002899609999990356632000999999899999982099999982039999929999993000599996999999000009999859999900000999980899991000299995028999400069998100069995369996200000258999962000", "L7": "3300366650000087992899999810009899899999996006969999999999999996998334999999999399000002333369919900000000059950220000000049980000000000029993000000000029998000000000028999300000000008999900000000008999990000000005999996000000000999999900000000399878980000", "L8": "0002689999963000005998533369982008999000000089925999900000004995599998100000499639999995200079930699999998689950003999999999960005998689999999915997000358999997999300000038999999930000000089999994000000006998399950000005999402899976669999500002578998763000", "L9": "0002699999630000005999633899720028999600049998208999920000999981999990000099999499999200009999969999960003999998399999402899999902899999989999970002366531699996069993000059999459999900008999915999990001999950299983000699950002898535899930000004899997520000", "LC": "0000156899763000000599733359971000699600000599810499910000399995089990000089999959999000008999999999900000599995999990000005885099999000000000009999900000000000799990000000001159999000000000530899900000000072039994000000038000699820000049200002589777785200", "B0": "0000158999620000000599931899610000699930029998100399980000699960089996000039999239999400002999958999930000099997999993000009999999999300000999998999930000099998599995000029999609999600003999930599990000699980008999600299992000189994389993000000368999640000", "B1": "0000008999999800000029999999990000006999999999000003999999999900002999999999990000699399999999000399209999999900298100999999990033200099999999000000009999999900000000999999990000000099999999000000009999999900000000999999990000000399999999000017899999999987", "B2": "0005876689964000039820000599993029985000007999928999980000699996999999500069999759999930008999960699960006999994002330004999995000000003999842000000016973000000000269620000001300599999986300560499999999999993299999999999999069943389999999405710000257775200", "B3": "0002569996630000006994335899940028999300028999605999996000699992599999900069999305999930029999910013310038999820000026789996200000000034899997200003200005999993059996000079999869999950006999999999995000699998899998000099999528999700289999500046789999865200", "B4": "0000069999960000000007999992000000000999995000000000299996039000000059996029900000008998128990000006999229999000003998108999900001998100999990000698100099999000699333349999943366666667999996660000000099999000000000009999900000000004999993000000059999999960", "B5": "0599999899999950099999999999993009999999999983000994566666530000099000000000000009900335665200000997666899998500098100005999998003000000039999950266650000999998399999800059999999999992005999999999999100899998899999300399999428999201599999500036799999863100", "B6": "0000036886985100000289930069993000399950039999900289993006999990069999000399995039999900002551006999990003320000999999489999851099999982039999929999994000599997599999200009999929999900000999990699992000099998007999300039999400189970018999500000378878975200", "B7": "0001689962000026953899999951008999999999999835999999999999999996995004999999999495000026999789909200000023219930100000000038970000000000069992000000000189998000000000289999300000000189999900000000079999960000000039999995000000008999999300000000997778920000", "B8": "0002669998642000018994200158950008992000000189605999100000005990599983000000599059999985300399300899999999699600027999999999951000279999999999920399525799999996399300002699999889500000001899979950000000069995599100000007998106983000015998200025788787752000", "B9": "0003569998640000006999600699810008999910009998205999960000599980999995000059999499999600005999975999990000999999069999610599999900399999975999990000266320099999000232000029999600699960005999930399999000699980059999800099982000899930049981000015786687530000", "BC": "0000046996562000000399930000681000599820000369700499950000699992089992000399999359999000059999939999900000899980999990000013521099999000000000009999900000000005899992000000000939999300000000080799960000000044019999200000027000289993000268100000367998763000"};
let DIGTPL = null;
function digitTemplates() {
  if (DIGTPL) return DIGTPL;
  DIGTPL = {};
  for (const [k, v] of Object.entries(DIGSRC)) (DIGTPL[k.slice(1)] ||= []).push(Float32Array.from(v, c => +c / 9));
  const c = document.createElement('canvas'); c.width = c.height = 140;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (const ch of '0123456789C') {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 140, 140); g.fillStyle = '#000'; g.font = 'bold 110px "Times New Roman", Times, serif'; g.fillText(ch, 20, 115);
    const d = g.getImageData(0, 0, 140, 140).data, ink = (x, y) => d[(y * 140 + x) * 4] < 128;
    let x0 = 140, x1 = -1, y0 = 140, y1 = -1;
    for (let y = 0; y < 140; y++) for (let x = 0; x < 140; x++) if (ink(x, y)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) (DIGTPL[ch] ||= []).push(gridOf(ink, x0, x1, y0, y1));
  }
  return DIGTPL;
}
function gridOf(ink, x0, x1, y0, y1) {
  const g = new Float32Array(256), bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const xa = Math.floor(x0 + i * bw / 16), xb = Math.max(xa + 1, Math.floor(x0 + (i + 1) * bw / 16));
    const ya = Math.floor(y0 + j * bh / 16), yb = Math.max(ya + 1, Math.floor(y0 + (j + 1) * bh / 16));
    let n = 0, t = 0;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { t++; if (ink(x, y)) n++; }
    g[j * 16 + i] = t ? n / t : 0;
  }
  return g;
}
function corr256(a, b) {
  let ma = 0, mb = 0; for (let i = 0; i < 256; i++) { ma += a[i]; mb += b[i]; } ma /= 256; mb /= 256;
  let s = 0, da = 0, db = 0; for (let i = 0; i < 256; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; da += x * x; db += y * y; }
  return s / (Math.sqrt(da * db) + 1e-9);
}
function timeSigAt(s, dark, sp) {
  try {
    const T = digitTemplates(), rows = s.rows || [], mid = (s.top + s.bot) / 2;
    /* tinta sem as linhas da pauta: num traço da pauta só conta o que continua acima e abaixo dele */
    const ink = (x, y) => {
      if (!dark(x, y)) return false;
      const r = rows.find(([a, b]) => y >= a - 1 && y <= b + 1);
      return !r || dark(x, r[0] - 2) || dark(x, r[1] + 2);
    };
    const ya = Math.round(s.top - sp * 1.5), yb = Math.round(s.bot + sp * 1.5);
    const firstBar = (s.bars || []).find(b => b.x0 > s.l + sp * 3);
    const xEnd = Math.min(s.r, s.l + sp * 22, firstBar ? firstBar.x0 : 1e9);
    const runs = []; let r0 = -1, gap = 0;
    const gapMin = Math.max(2, Math.round(sp * 0.2));
    for (let x = Math.round(s.l) + 2; x <= xEnd; x++) {
      let any = false; for (let y = ya; y <= yb && !any; y++) any = ink(x, y);
      if (any) { if (r0 < 0) r0 = x; gap = 0; }
      else if (r0 >= 0 && ++gap >= gapMin) { runs.push([r0, x - gap]); r0 = -1; gap = 0; }
    }
    if (r0 >= 0) runs.push([r0, xEnd]);
    const bbox = (xa, xb, y0, y1) => {
      let bx0 = 1e9, bx1 = -1, by0 = 1e9, by1 = -1;
      for (let x = xa; x <= xb; x++) for (let y = y0; y <= y1; y++) if (ink(x, y)) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      return bx1 < 0 ? null : { x0: bx0, x1: bx1, y0: by0, y1: by1 };
    };
    const best = (g, keys) => { let k0 = null, v0 = -1, v1 = -1; for (const k of keys) { const v = Math.max(...T[k].map(t => corr256(g, t))); if (v > v0) { v1 = v0; v0 = v; k0 = k; } else if (v > v1) v1 = v; } return { k: k0, v: v0, m: v0 - v1 }; };
    /* um número (1 ou 2 algarismos) dentro de meia pauta */
    const num = (xa, xb, y0, y1) => {
      const b = bbox(xa, xb, y0, y1); if (!b || b.y1 - b.y0 < sp * 1.3) return null;
      /* um algarismo, ou dois (12) quando o número é largo: corta na coluna mais vazia do meio */
      let glyphs = [[b.x0, b.x1]];
      if (b.x1 - b.x0 + 1 > sp * 1.9) {
        let cx = -1, cv = 1e9;
        for (let x = Math.round(b.x0 + (b.x1 - b.x0) * 0.3); x <= b.x0 + (b.x1 - b.x0) * 0.7; x++) { let n = 0; for (let y = b.y0; y <= b.y1; y++) if (ink(x, y)) n++; if (n < cv) { cv = n; cx = x; } }
        glyphs = [[b.x0, cx - 1], [cx + 1, b.x1]];
      }
      let out = '';
      for (const [a, z] of glyphs) {
        const gb = bbox(a, z, y0, y1); if (!gb) return null;
        const r = best(gridOf(ink, gb.x0, gb.x1, gb.y0, gb.y1), '0123456789'.split(''));
        if (r.v < 0.45) return null;
        out += r.k;
      }
      return +out;
    };
    for (const [a, z] of runs) {
      const b = bbox(a, z, ya, yb); if (!b) continue;
      const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
      /* dois números empilhados ocupando a pauta inteira, sem passar dela (a clave passa) */
      if (b.y0 >= s.top - sp * 0.45 && b.y1 <= s.bot + sp * 0.45 && b.y0 <= s.top + sp * 0.5 && b.y1 >= s.bot - sp * 0.5 && w >= sp * 0.8 && w <= sp * 3.8) {
        const t = num(b.x0, b.x1, Math.round(s.top - sp * 0.3), Math.round(mid)), u = num(b.x0, b.x1, Math.round(mid), Math.round(s.bot + sp * 0.3));
        if (t >= 1 && t <= 16 && [2, 4, 8, 16].includes(u)) return t + '/' + u;
      }
      /* números colados na armadura (sustenidos/bemóis): tenta só a ponta direita do bloco, cortando na coluna mais vazia */
      if (w > sp * 2 && b.y0 >= s.top - sp * 1.6 && b.y1 <= s.bot + sp * 1.6) {
        let cx = -1, cv = 1e9;
        for (let x = Math.round(b.x1 - sp * 2); x <= b.x1 - sp * 0.8; x++) { let n = 0; for (let y = Math.round(s.top); y <= s.bot; y++) if (ink(x, y)) n++; if (n < cv) { cv = n; cx = x; } }
        if (cx > 0) {
          const t = num(cx + 1, b.x1, Math.round(s.top - sp * 0.3), Math.round(mid)), u = num(cx + 1, b.x1, Math.round(mid), Math.round(s.bot + sp * 0.3));
          if (t >= 1 && t <= 16 && [2, 4, 8, 16].includes(u)) return t + '/' + u;
        }
      }
      /* "C" de compasso comum (4/4) */
      if (h >= sp * 1.5 && h <= sp * 2.6 && Math.abs((b.y0 + b.y1) / 2 - mid) < sp * 0.45 && w >= sp * 0.9 && w <= sp * 2.4) {
        const r = best(gridOf(ink, b.x0, b.x1, b.y0, b.y1), ['C', '0', '6', '9']);
        if (r.k === 'C' && r.v > 0.6) return '4/4';
      }
    }
  } catch {}
  return '';
}
const TPL = Object.fromEntries(Object.entries({
  segno: '0000025999500000000059950079200000059900299950000005990059995029000599902595559700059997000599700000999975797000699306999993069859950299999505990000599799995000000797002999900007995552009990009952999900599500520099990029900000005950007950000000016686630000',
  coda: '0000000590000000000000059000000000000005990000000000079999955000000099059059950000099905900995000029970590099900005995059909999099999999999999995579975795599955005995059009990000099905900999000005995590799200000005999999000000000009995000000000000590000000'
}).map(([k, v]) => [k, Float32Array.from(v, c => +c / 9)]));

const musTxt = t => String(t).replace(/[-]/g, c => String(c.charCodeAt(0) - 0xE080));
/* andamento escrito na partitura: "♩ = 96", "q = 120", "♩. = 60", "96 bpm" (fica com o BPM em semínimas) */
function scoreTempo() {
  const its = (S.items || []).filter(it => it.pi === 0);
  const noteVal = s => {
    const c = [...s.replace(/\s+/g, '')].slice(-2).join('');
    const dot = /[.]$/.test(c), n = dot ? c.slice(-2, -1) : c.slice(-1);
    let v = /[h𝅗𝅥]/u.test(n) ? 2 : /[e♪]/u.test(n) ? 0.5 : /[q♩]/u.test(n) ? 1 : 0;
    return v ? v * (dot ? 1.5 : 1) : 0;
  };
  for (const it of its) {
    const t = it.s;
    let m = /(?:^|[^\d])=\s*(?:c\.?a?\.?\s*)?(\d{2,3})(?!\d)/.exec(t);
    if (m) {
      let v = noteVal(t.slice(0, m.index + 1).replace(/=$/, ''));
      if (!v) {
        const prev = its.filter(o => o !== it && Math.abs(o.fy - it.fy) < 0.012 && o.fx < it.fx).sort((a, b) => b.fx - a.fx)[0];
        v = prev ? noteVal(prev.s) : 0;
      }
      const bpm = Math.round(+m[1] * (v || 1));
      if (bpm >= 30 && bpm <= 300) return bpm;
    }
    m = /(\d{2,3})\s*bpm/i.exec(t);
    if (m && +m[1] >= 30 && +m[1] <= 300) return +m[1];
  }
  return 0;
}

/* ---------- Partitura: compassos, ritornelos, casas, D.C./D.S. ---------- */
const VOLTA = /^\s*\[?\s*(\d)\s*([.,]\s*\d\s*)*\.?\s*\]?\s*$/;
const TIMES = /^\s*(\d{1,2})\s*[xX×]\s*$|^\s*[xX×]\s*(\d{1,2})\s*$/;
/* modelo da partitura (com cache em S.score até S.ver mudar), ou null se não houver pautas suficientes:
   { M: compassos [{ id, pi, fx0, fx1, fy0, fy1, repStart, repEnd, nTimes, vol, ds, dc, segno, coda, toCoda, fine… }],
     order: índices de M na ordem de execução, sigAuto/sigSrc: fórmula de compasso lida e de onde,
     ignored: compassos fora da contagem, tempoTxt: BPM escrito na partitura }.
   Posições em fração da página (fx/fy), então valem em qualquer zoom. */
export function scoreModel() {
  if (S.scoreVer === S.ver) return S.score;
  S.scoreVer = S.ver;
  S.score = null;
  const sys = [];
  S.pages.forEach((p, pi) => (p.staves?.staves || []).forEach((st, si) => st.junto || sys.push({ pi, si, st, W: p.staves.W, H: p.staves.H })));
  if (sys.length < 2) return null;
  let M = [];
  const sysBrk = sys.map(s => (s.st.brk || []).map(b => ({ x0: b.x0 / s.W, x1: b.x1 / s.W })));
  sys.forEach((s, k) => {
    const { st, W, H } = s, sp = st.sp, b = st.bars.slice();
    if (!b.length || b[0].x0 > st.l + sp * 2) b.unshift({ x0: st.l, x1: st.l, virt: true });
    if (b.at(-1).x1 < st.r - sp * 2) b.push({ x0: st.r, x1: st.r, virt: true });
    let n = 0, carry = false;
    for (let i = 0; i + 1 < b.length; i++) {
      const a = b[i], z = b[i + 1];
      if (z.x0 - a.x1 < sp * 1.5) { carry ||= !!a.dr; continue; }
      M.push({ id: s.pi + '.' + s.si + '.' + n++, pi: s.pi, sys: k, fx0: a.x1 / W, fx1: z.x0 / W, fy0: st.top / H, fy1: (st.bot2 || st.bot) / H, fyp: st.bot / H,
        auto: { repStart: !!a.dr || carry, repEnd: !!z.dl } });
      carry = false;
    }
  });
  if (M.length < 4) return null;
  const ed = S.edits || {};
  /* juntar / dividir, como você pediu */
  /* o "2/4" encostado no |: do começo parece os pontinhos de um :| : repetir só o primeiro pedaço não existe */
  if (M[0].auto.repEnd && M[1].auto.repStart) M[0].auto.repEnd = false;
  const M2 = [];
  for (let i = 0; i < M.length; i++) {
    let m = M[i];
    while (ed[m.id]?.merge && M[i + 1] && M[i + 1].sys === m.sys) { const z = M[++i]; m = { ...m, fx1: z.fx1, auto: { ...m.auto, repEnd: z.auto.repEnd } }; }
    if (ed[m.id]?.split) {
      const mid = (m.fx0 + m.fx1) / 2;
      M2.push({ ...m, fx1: mid, auto: { ...m.auto, repEnd: false } }, { ...m, id: m.id + 'b', fx0: mid, auto: { repStart: false, repEnd: m.auto.repEnd } });
    } else M2.push(m);
  }
  M = M2;
  /* compassos ignorados: o seu "Ignorar este compasso", ou um pedaço estreito no começo da linha só com clave e armadura */
  const medW = {};
  for (const m of M) (medW[m.sys] ||= []).push(m.fx1 - m.fx0);
  for (const [k, a] of Object.entries(medW)) { a.sort((x, y) => x - y); medW[k] = a[a.length >> 1]; }
  M.forEach((m, i) => {
    const first = !M[i - 1] || M[i - 1].sys !== m.sys, h = m.fy1 - m.fy0;
    if (!first || M.filter(x => x.sys === m.sys).length < 3) return;
    const chord = (S.items || []).some(it => it.pi === m.pi && it.fx >= m.fx0 && it.fx < m.fx1 && it.fy > m.fy0 - h * 1.6 && it.fy < m.fy1 + h * 0.6 && /^[A-G]/.test(it.s.trim()));
    if (!chord && m.fx1 - m.fx0 < medW[m.sys] * 0.55) m.auto.ignore = true;
  });
  const ignored = [];
  M = M.filter((m, i) => {
    if (!(ed[m.id]?.ignore ?? m.auto.ignore)) return true;
    ignored.push(m);
    /* o :| do compasso ignorado passa para o anterior; o |: para o seguinte */
    const prev = M[i - 1], next = M[i + 1];
    if (m.auto.repEnd && prev) prev.auto.repEnd = true;
    if (m.auto.repStart && next) next.auto.repStart = true;
    return false;
  });
  /* textos e símbolos da partitura: casas "1." "2." "1.2", "3x", Segno, Coda, D.S./D.C., Fine */
  const near = (pi, fx, fy, above) => {
    let best = null, bd = 1e9;
    for (const m of M) {
      if (m.pi !== pi) continue;
      const h = m.fy1 - m.fy0, dy = above ? m.fy0 - fy : Math.min(Math.abs(m.fy0 - fy), Math.abs(fy - m.fy1));
      if (above ? (dy < -h * 0.3 || dy > h * 3.2) : dy > h * 3.2) continue;
      const dx = fx < m.fx0 ? m.fx0 - fx : fx > m.fx1 ? fx - m.fx1 : 0;
      const score = dx * 4 + Math.max(0, dy);
      if (score < bd) { bd = score; best = m; }
    }
    return best;
  };
  /* "1" e "2" sem ponto só valem como casa logo no começo de um colchete comprido (senão é dedilhado, tercina, número de compasso) */
  const noColchete = it => /^\s*[1-4]\s*$/.test(it.s) && !(S.items || []).some(o => o !== it && o.pi === it.pi && o.f === it.f && Math.abs(o.fy - it.fy) < 0.006 && o.x < it.x && it.x - o.x - o.w < it.h * 0.6)
    /* número dentro de outra pauta (o 4 de "Bm7/4" na pauta de baixo do piano) é de um acorde */
    && !(S.pages[it.pi].staves?.staves || []).some(st => it.fy * S.pages[it.pi].staves.H > st.top && it.fy * S.pages[it.pi].staves.H < st.bot) && sys.some(({ pi, st, W, H }) => pi === it.pi && (st.brk || []).some(b => {
    const dx = it.fx * W - b.x0, dy = it.fy * H - b.y; return dx > -2 && dx < st.sp * 3.5 && dy > -st.sp && dy < st.sp * 3 && b.x1 - b.x0 > st.sp * 6;
  }));
  for (const it of S.items || []) {
    let m;
    if (VOLTA.test(it.s) && (/[.,]/.test(it.s) || noColchete(it)) && (m = near(it.pi, it.fx + 0.005, it.fy, true))) { m.auto.volta = it.s.replace(/[^\d]+/g, ',').replace(/^,|,$/g, ''); m.voltaFx = it.fx; }
    const t = it.s.match(TIMES);
    if (t && (m = near(it.pi, it.fx, it.fy, true))) m.auto.hint = +(t[1] || t[2]);
  }
  /* junta palavras e símbolos da mesma altura em "frases" (ex.: Ao 𝄋 c/ Repet e 𝄌) */
  const toks = [];
  for (const it of S.items || []) if (/\p{L}/u.test(it.s)) toks.push({ pi: it.pi, x: it.fx, x1: it.fx + Math.max(0.01, it.w ? it.w / S.pages[it.pi].w : it.s.length * 0.008), y: it.fy, s: it.s, h: 0.012 });
  S.pages.forEach((p, pi) => (p.staves?.syms || []).forEach(sy => toks.push({ pi, x: sy.x0, x1: sy.x1, y: (sy.y0 + sy.y1) / 2, s: sy.type === 'segno' ? ' § ' : ' ⊕ ', sym: sy.type, h: sy.y1 - sy.y0 })));
  toks.sort((a, b) => a.pi - b.pi || a.y - b.y || a.x - b.x);
  const lines = [];
  for (const t of toks) {
    const l = lines.find(l => l.pi === t.pi && Math.abs(l.y - t.y) < Math.max(l.h, t.h) * 0.7 && t.x - l.x1 < 0.06 && l.x - t.x1 < 0.06);
    if (l) { l.t.push(t); l.x = Math.min(l.x, t.x); l.x1 = Math.max(l.x1, t.x1); l.h = Math.max(l.h, t.h); }
    else lines.push({ pi: t.pi, y: t.y, x: t.x, x1: t.x1, h: t.h, t: [t] });
  }
  const loose = [];
  for (const l of lines) {
    l.t.sort((a, b) => a.x - b.x);
    const tx = l.t.map(t => t.s).join(' ').replace(/\s+/g, ' ').trim();
    const words = l.t.some(t => !t.sym);
    if (!words) { loose.push(...l.t); continue; }
    /* piano: o "To Coda" em cima de um sistema costuma ficar mais perto da pauta de baixo do anterior */
    const cima = /\bto\s+coda/i.test(tx) && near(l.pi, l.x1, l.y, true), m = cima && cima.fyp < cima.fy1 ? cima : near(l.pi, l.x1, l.y, false); if (!m) continue;
    const ds = /§/.test(tx) && /\b(ao|al|dal|d\.?\s?s\.?|volta|vai)\b/i.test(tx) || /\bD\.?\s?S\.?(\s|$)|dal\s+segno/i.test(tx);
    const dc = !ds && /\bD\.?\s?C\.?(\s|$)|da\s+capo|ao\s+in[ií]cio|do\s+in[ií]cio/i.test(tx);
    if (ds) m.auto.ds = true;
    if (dc) m.auto.dc = true;
    if ((ds || dc) && /c\/\s*rep|com\s+rep|con\s+rep|with\s+rep/i.test(tx)) m.auto.dsRep = true;
    if (!ds && !dc) {
      if (/^\s*(fine|fim)\s*$/i.test(tx)) m.auto.fine = true;
      else if (/⊕|coda/i.test(tx) && /\b(to|para|ao|vai|al)\b/i.test(tx)) m.auto.toCoda = true;
      else if (/(^|\s)e\s+⊕/i.test(tx)) { /* 2ª linha da ordem "Ao 𝄋 2x / e ⊕": só cita a Coda, não marca o lugar dela */ }
      else if (/⊕|^\s*coda\s*$/i.test(tx)) loose.push({ pi: l.pi, x: l.x, x1: l.x1, y: l.y, sym: 'coda', h: l.h, txt: true });
      else if (/§/.test(tx)) loose.push(...l.t.filter(t => t.sym === 'segno'));
    }
  }
  /* símbolos soltos acima da pauta: Segno marca onde a volta começa; Coda: o 1º é "pula daqui", o último é "a Coda começa aqui" */
  const inM = (sy) => {
    const m = near(sy.pi, (sy.x + sy.x1) / 2, sy.y, true) || near(sy.pi, (sy.x + sy.x1) / 2, sy.y, false);
    if (!m) return null;
    const cx = (sy.x + sy.x1) / 2, i = M.indexOf(m);
    const atStart = cx < m.fx0 + (m.fx1 - m.fx0) * 0.25;
    return { m, i, atStart, sysStart: !M[i - 1] || M[i - 1].sys !== m.sys };
  };
  for (const sy of loose.filter(t => t.sym === 'segno')) {
    const r = inM(sy); if (!r) continue;
    /* desenhado em cima da barra, um pouco antes dela: vale para o compasso que começa ali */
    const cx = (sy.x + sy.x1) / 2, next = M[r.i + 1], perto = next && next.sys === r.m.sys && next.fx0 - cx < (sy.x1 - sy.x) * 2.2 && next.fx0 - cx < cx - r.m.fx0;
    (perto ? next : r.m).auto.segno = true;
  }
  const codas = loose.filter(t => t.sym === 'coda').map(inM).filter(Boolean).sort((a, b) => a.i - b.i);
  codas.forEach((c, k) => {
    const dest = codas.length > 1 ? k === codas.length - 1 : c.sysStart && c.atStart;
    if (dest) c.m.auto.coda = true;
    else if (c.atStart && c.i > 0) M[c.i - 1].auto.toCoda = true;
    else c.m.auto.toCoda = true;
  });
  const KEYS = ['repStart', 'repEnd', 'times', 'volta', 'segno', 'ds', 'dc', 'dsRep', 'fine', 'toCoda', 'coda'];
  for (const m of M) for (const k of KEYS) m[k] = ed[m.id]?.[k] ?? m.auto[k] ?? (k === 'volta' ? '' : k === 'times' ? 0 : false);
  /* área de cada casa: se há um ritornelo fechando depois, vai até ele; a última casa vai até o fim do colchete desenhado (ou da linha) */
  let cur = null, last = false, endFx = 1, vid = 0;
  for (let i = 0; i < M.length; i++) {
    const m = M[i], prev = M[i - 1];
    if (m.volta) {
      cur = m.volta.split(',').map(Number).filter(Boolean); vid++;
      last = true;
      /* casa que começa com |: abre um ritornelo novo: o :| seguinte é desse ritornelo, então a casa vai só até o fim do colchete */
      if (!m.repStart) for (let j = i; j < M.length && !(j > i && (M[j].repStart || M[j].volta)); j++) if (M[j].repEnd) { last = false; break; }
      m.lastVol = !M.slice(i + 1).some((x, j) => x.volta && !M.slice(i + 1, i + 1 + j).some(y => y.repStart));
      const bk = (sysBrk[m.sys] || []).filter(b => b.x0 < m.fx0 + (m.fx1 - m.fx0) * 0.5 && b.x1 > m.fx0).sort((a, b) => Math.abs(a.x0 - m.fx0) - Math.abs(b.x0 - m.fx0))[0];
      endFx = bk ? bk.x1 : 2;
      m.volStart = true;
    } else if (cur && (m.repStart || prev?.repEnd || (last && prev && m.sys !== prev.sys) || (last && m.fx0 >= endFx - 0.01))) cur = null;
    else if (cur) m.lastVol = prev.lastVol;
    m.vol = cur; m.vid = cur ? vid : 0;
  }
  /* seções de ritornelo e quantas vezes cada uma toca */
  let start = 0;
  for (let i = 0; i < M.length; i++) {
    if (M[i].repStart) start = i;
    if (!M[i].repEnd) continue;
    M[i].secStart = start;
    let times = M[i].times || Math.max(0, ...M.slice(start, i + 1).map(x => x.auto.hint || 0));
    if (!times) {
      let mx = 0;
      for (let j = start; j < M.length && !(j > i && M[j].repStart); j++) if (M[j].vol) mx = Math.max(mx, ...M[j].vol);
      times = Math.max(2, mx);
    }
    M[i].nTimes = times;
    start = i + 1;
  }
  /* ordem em que os compassos são tocados */
  const order = [], cnt = new Map(), segno = M.findIndex(m => m.segno), coda = M.findIndex(m => m.coda);
  let i = 0, pass = 1, jumped = false, withRep = false, back = false, steps = 0, ignoreVid = 0;
  while (i < M.length && steps++ < 20000) {
    const m = M[i];
    /* casa que começa junto com um novo ritornelo: vale só para a repetição anterior */
    if (back && m.repStart && m.volStart) ignoreVid = m.vid;
    if (m.vid !== ignoreVid) ignoreVid = 0;
    const volOk = !m.vol || ignoreVid || (jumped && !withRep ? m.lastVol : m.vol.includes(pass));
    if (m.repStart && !back) pass = 1;
    back = false;
    if (!volOk) { i++; continue; }
    order.push(i);
    if (jumped && m.fine) break;
    if (jumped && m.toCoda && coda > i) { i = coda; jumped = 'coda'; withRep = true; continue; }
    if (m.repEnd && (!jumped || withRep)) {
      const c = cnt.get(i) || 1;
      if (c < m.nTimes) { cnt.set(i, c + 1); pass = c + 1; i = m.secStart; back = true; continue; }
    }
    if ((m.dc || m.ds) && !jumped) {
      jumped = true; withRep = !!m.dsRep; if (withRep) cnt.clear();
      i = m.ds && segno >= 0 ? segno : 0; pass = 1; continue;
    }
    i++;
  }
  /* fórmula de compasso escrita no começo da 1ª pauta (ex.: 2 sobre 4) */
  let sigAuto = '', sigSrc = '';
  const m0 = M[0];
  if (m0) {
    const h = m0.fy1 - m0.fy0;
    /* fontes musicais (Bravura, Leland…) guardam os números da fórmula em códigos especiais: U+E080…E089, e U+E08A = C (4/4), U+E08B = C cortado (2/2) */
    const near = (S.items || []).filter(it => it.pi === m0.pi && it.fx < m0.fx1 && it.fy > m0.fy0 - h * 0.4 && it.fy < m0.fy1 + h * 0.4)
      .map(it => ({ fy: it.fy, fx: it.fx, s: musTxt(it.s) }));
    /* só números soltos (o "= 96" do andamento fica de fora) */
    const nums = near.map(it => ({ fy: it.fy, fx: it.fx, n: !it.s.includes('=') && (it.s.match(/(?:^|[^\d])(\d{1,2})\s*$/) || [])[1] })).filter(x => x.n).sort((a, b) => a.fy - b.fy);
    for (let i = 0; i < nums.length && !sigAuto; i++) for (let j = i + 1; j < nums.length && !sigAuto; j++)
      if ([2, 4, 8, 16].includes(+nums[j].n) && +nums[i].n >= 1 && +nums[i].n <= 16 && nums[j].fy - nums[i].fy > h * 0.2 && nums[j].fy - nums[i].fy < h * 0.8 && Math.abs(nums[j].fx - nums[i].fx) < 0.05) sigAuto = nums[i].n + '/' + nums[j].n;
    if (!sigAuto && near.some(it => it.s.includes('\uE08B'))) sigAuto = '2/2';
    if (!sigAuto && near.some(it => it.s.includes('\uE08A'))) sigAuto = '4/4';
    if (sigAuto) sigSrc = 'texto';
    /* sem texto: lê o desenho no começo da 1ª pauta */
    if (!sigAuto) { const ts = sys[m0.sys]?.st.ts || sys.find(x => x.pi === m0.pi)?.st.ts; if (ts) { sigAuto = ts; sigSrc = 'desenho'; } }
  }
  S.score = { M, order, sigAuto, sigSrc, ignored, tempoTxt: scoreTempo() };
  return S.score;
}
/* ordem de execução em texto curto, para a ajuda: "1–8, 1–6, 9–16" */
export function orderText(sc) {
  const out = [];
  let a = null, b = null;
  for (const i of sc.order) {
    if (a !== null && i === b + 1) { b = i; continue; }
    if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1));
    a = b = i;
  }
  if (a !== null) out.push(a === b ? String(a + 1) : (a + 1) + '–' + (b + 1));
  return out.join(', ');
}

