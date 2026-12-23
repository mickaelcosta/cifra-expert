// Grade de compassos desenhada em pixels, como uma cifra escaneada: usa as letras de js/leitor-modelos.js (nenhuma cifra de verdade).
import { deflateSync } from 'node:zlib';
import { MODELOS } from '../js/leitor-modelos.js';

const SP = 14, U = SP / 6; /* espaço entre as linhas da pauta e pixels por ponto */
/* desenha uma pauta com um compasso por item (chaves de MODELOS), as linhas atravessando as letras.
   Devolve { img: { W, H, d: tinta 0 a 255 }, cs: compassos no formato de lerAcordesDaImagem } */
export function pagina(comps, { W = 40 + comps.length * 200, H = 200, x = 20, y1 = 130 } = {}) {
  const d = new Uint8Array(W * H), y0 = y1 - 4 * SP, fim = x + comps.length * 200;
  const tinta = (x, y, v) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) d[y * W + x] = Math.max(d[y * W + x], v); };
  const barra = x => { for (let y = y0; y <= y1; y++) for (const e of [0, 1]) tinta(x + e, y, 255); };
  for (let k = 0; k < 5; k++) for (let i = x; i <= fim; i++) for (const e of [0, 1]) tinta(i, y0 + k * SP + e, 200);
  barra(fim);
  const cs = comps.map((c, i) => {
    const x0 = x + i * 200; barra(x0);
    let px = x0 + 30;
    for (const k of c) {
      const [, w, h, topo, txt] = MODELOS[k], f = U / 1.5, base = k === '%%' ? y1 : y1 - 6 * U;
      for (let y = 0; y < h * f; y++) for (let a = 0; a < w * f; a++) tinta(px + a, base + topo * f + y, parseInt(txt[Math.floor(y / f) * w + Math.floor(a / f)], 16) * 17);
      px += w * f + 2;
    }
    return { sys: 0, x0: x0 + 4, x1: x0 + 197, y0, y1 };
  });
  return { img: { W, H, d }, cs };
}
/* PDF de uma página A4 que é só essa imagem, sem texto nenhum */
export function pdfDeImagem({ W, H, d }) {
  const px = deflateSync(Buffer.from(d.map(v => 255 - v))), cont = 'q 595 0 0 842 0 0 cm /I Do Q';
  const objs = [['<</Type/Catalog/Pages 2 0 R>>'], ['<</Type/Pages/Kids[3 0 R]/Count 1>>'],
    ['<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>'],
    [`<</Length ${cont.length}>>stream\n${cont}\nendstream`],
    [`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/FlateDecode/Length ${px.length}>>stream\n`, px, '\nendstream']];
  const out = [Buffer.from('%PDF-1.4\n')], pos = []; let n = out[0].length;
  const poe = b => { b = Buffer.from(b); out.push(b); n += b.length; };
  objs.forEach((o, i) => { pos.push(n); poe(`${i + 1} 0 obj`); o.forEach(poe); poe('endobj\n'); });
  const x = n;
  poe(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return Buffer.concat(out);
}
