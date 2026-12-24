// Acordes na página do PDF: acha onde cada um está escrito e põe uma área invisível por cima, que mostra o diagrama ao
// passar o mouse ou tocar (js/dicionario.js). É a mesma leitura da cifra em texto, então vale também para cifra escaneada.
import { avisarErro } from './erros.js';
import { S } from './app.js';
import { lerCifra, avisoTom } from './cifra-texto.js';
import { converter } from './conversor.js';
import { acordesProntos } from './dicionario.js';
import { campoPronto } from './campo-harmonico.js';
import { escreverChordPro } from './chordpro.js';

/* s.acordes = [{ pi, x, x1, y, h, ac }] em pontos do PDF, na ordem da música; undefined enquanto lê */
export const acordesDaPagina = s => s.acordes ? s.acordes.map(a => a.ac) : null;

export async function acharAcordesDaPagina(s, rot) {
  if (!s.acordes) {
    if (s.lendoAcordes) return;
    s.lendoAcordes = true;
    let pontos = [], texto = '';
    try {
      const c = await lerCifra(s);
      if (!c) return;
      const r = converter(c.entrada);
      pontos = r.pontos;
      if (r.tipo) texto = escreverChordPro(r.modelo);
    } catch (e) { avisarErro('acordes-pdf', e); }
    if (S !== s) return;
    s.acordes = pontos;
    s.texto = texto; avisoTom(); /* a mesma conversão de TEXTO: o Campo harmônico tira daqui o tom e os acordes em ordem */
    porAreas(s, s.acRot ?? rot);
    acordesProntos(); campoPronto();
  } else porAreas(s, rot);
}
/* a página pode ter sido girada enquanto os acordes eram lidos */
export function girarAcordes(s, rot) { s.acRot = rot; if (s.acordes) porAreas(s, rot); }

/* em % da página, para acompanhar o zoom sem refazer nada */
function porAreas(s, rot) {
  if (s.acFeito === rot) return;
  s.acFeito = rot;
  s.pages.forEach((p, pi) => {
    p.el.querySelector('.acs')?.remove();
    const v = s.acordes.filter(a => a.pi === pi); if (!v.length) return;
    const box = document.createElement('div'); box.className = 'acs';
    for (const a of v) {
      const f = a.h * 0.2, r = [(a.x - f) / p.w, (a.y - a.h - f * 0.5) / p.h, (a.x1 + f) / p.w, (a.y + f * 1.2) / p.h];
      const [x0, y0, x1, y1] = rot === 90 ? [1 - r[3], r[0], 1 - r[1], r[2]] : rot === 180 ? [1 - r[2], 1 - r[3], 1 - r[0], 1 - r[1]] : rot === 270 ? [r[1], 1 - r[2], r[3], 1 - r[0]] : r;
      const e = document.createElement('span'); e.dataset.ac = a.ac;
      e.style.cssText = `left:${x0 * 100}%;top:${y0 * 100}%;width:${(x1 - x0) * 100}%;height:${(y1 - y0) * 100}%`;
      box.append(e);
    }
    p.el.append(box);
  });
}
