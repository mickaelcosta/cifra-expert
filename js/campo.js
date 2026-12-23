// Campo harmônico: os acordes de um tom, o grau de cada acorde (I, IIm7, V7) e quais acordes da cifra são do campo.
// Funções puras (sem DOM): dá para testar direto no Node (tests/unit). A tela fica em js/campo-harmonico.js.
import { lerAcorde } from './acordes.js';
import { graus } from './diagramas.js';
import { lugar, altura, simples, nome, lerTom, familia } from './transpor.js';

const mod = (a, b) => (a % b + b) % b;

/* ---------- Grau de um acorde ----------
   Contado sempre pela escala maior da tônica, como nos songbooks: em Am, C é bIII e G é bVII. */
const ROMANOS = ['I', 'V', 'II', 'VI', 'III', 'VII', 'IV']; /* na linha das quintas, a partir da tônica; o IV fica do outro lado dela */
/* a nota do baixo, contada a partir da nota do acorde (semitons → intervalo): D/F# em C é II/3ª, terça no baixo */
const NO_BAIXO = [1, 2, 2, 3, 3, 4, 5, 5, 6, 6, 7, 7];
export function grauDoAcorde(txt, tom) {
  const a = lerAcorde(txt), t = lerTom(tom);
  if (!a || !t) return txt;
  let d = lugar(a.nota) - t.p;
  while (d > 10) d -= 12;
  while (d < -6) d += 12;
  /* fora da escala vale o bemol (Eb7M em C é bIII7M, mesmo escrito D#); o sustenido fica para o diminuto de passagem
     (C#° é #I°) e para o #IV */
  if (d > 6 && familia(a.tipo) !== 'd') d -= 12;
  const sinal = d > 5 ? '#' : d < -1 ? 'b' : '', b = a.baixo && NO_BAIXO[mod(altura(lugar(a.baixo)) - altura(lugar(a.nota)), 12)];
  return sinal + ROMANOS[mod(d, 7)] + a.tipo + (b > 1 ? '/' + b + 'ª' : '');
}

/* ---------- O campo de um tom ----------
   [lugar na linha das quintas a partir da tônica, tríade, com sétima]. A tríade diminuta se escreve m(b5): na cifra
   brasileira B° já tem a sétima diminuta, que não é do campo maior. */
const MAIOR = [[0, '', '7M'], [2, 'm', 'm7'], [4, 'm', 'm7'], [-1, '', '7M'], [1, '', '7'], [3, 'm', 'm7'], [5, 'm(b5)', 'm7(b5)']];
const NATURAL = [[0, 'm', 'm7'], [2, 'm(b5)', 'm7(b5)'], [-3, '', '7M'], [-1, 'm', 'm7'], [1, 'm', 'm7'], [-4, '', '7M'], [-2, '', '7']];
/* o menor harmônico sobe a sétima da escala: é dele que vem o V7 dos tons menores */
const HARMONICO = [[0, 'm', 'm(7M)'], [2, 'm(b5)', 'm7(b5)'], [-3, '5+', '7M(#5)'], [-1, 'm', 'm7'], [1, '', '7'], [-4, '', '7M'], [5, 'm(b5)', '°']];
/* aqui E# e Cb ficam (o VII de F# é E#m7(b5)): num campo cada grau tem a sua letra. Só o dobrado (F##) é simplificado */
const nomeNoCampo = p => nome(p < -8 || p > 12 ? simples(p) : p);
export function campoHarmonico(tom) {
  const t = lerTom(tom); if (!t) return [];
  const linha = (titulo, L) => ({ titulo, acordes: L.map(([d, tri, tet]) => {
    const n = nomeNoCampo(t.p + d), um = tipo => ({ nome: n + tipo, grau: grauDoAcorde(n + tipo, tom) });
    return { alt: altura(t.p + d), sons: base(tet), triade: um(tri), tetrade: um(tet) };
  }) });
  return t.menor ? [linha('Menor natural', NATURAL), linha('Menor harmônico', HARMONICO)] : [linha('', MAIOR)];
}

/* ---------- Os acordes da cifra no campo ----------
   Um acorde é do campo quando a terça, a quinta e a sétima dele (as que ele tiver) são as do acorde daquele grau. Comparar com
   as notas da escala não basta: em Dm, o Bbm passaria, porque o Db soa igual ao C# do menor harmônico. Baixo, sexta e
   tensões não contam: G7(b9) continua sendo o V7 de C, e Am6 o Im de Am. */
const BASE = /^(1|b?3|[b#]?5|b?b?7)$/;
const base = tipo => graus(tipo).filter(x => BASE.test(x.g)).map(x => x.s);
const noCampo = (a, linha) => {
  const x = linha.acordes.find(x => x.alt === altura(lugar(a.nota)));
  return x && base(a.tipo).every(s => x.sons.includes(s)) ? x : null;
};
/* `acordes` na ordem da música → { campo: as linhas de campoHarmonico() com `vezes` em cada acorde,
   lista: [{ nome, grau, vezes, fora, prepara }] sem repetir }. `prepara` = grau do acorde que ele puxa: só quando ele é
   dominante (ou diminuto) e vem mesmo antes desse acorde em algum lugar da cifra. */
export function analisar(acordes, tom) {
  const campo = campoHarmonico(tom).map(l => ({ ...l, acordes: l.acordes.map(x => ({ ...x, vezes: 0 })) })), lista = new Map();
  const seq = acordes.map(n => ({ nome: n, a: lerAcorde(n) })).filter(x => x.a);
  seq.forEach(({ nome: n, a }, i) => {
    const alt = altura(lugar(a.nota)), onde = campo.map(l => noCampo(a, l)).filter(Boolean);
    for (const x of onde) x.vezes++;
    if (!lista.has(n)) lista.set(n, { nome: n, grau: grauDoAcorde(n, tom), vezes: 0, fora: !onde.length, prepara: '' });
    const r = lista.get(n), prox = seq[i + 1]; r.vezes++;
    if (r.fora && !r.prepara && prox) {
      const s = graus(a.tipo), tem = g => s.some(x => x.g === g), pulo = mod(altura(lugar(prox.a.nota)) - alt, 12);
      if (tem('b7') && !tem('b3') && pulo === 5 || tem('bb7') && pulo === 1) r.prepara = grauDoAcorde(prox.nome, tom);
    }
  });
  return { campo, lista: [...lista.values()] };
}
