// Afinador: funções puras (sem DOM nem áudio) para achar a nota de um trecho de som e a corda mais perto.
// O afinador em si (microfone, tela) fica em js/afinador.js; isto aqui é testado em tests/unit/afinacao.test.mjs.

export const NOMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const SOLFEJO = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];

/* cordas da mais grave para a mais aguda, em notação de cifra com oitava (A4 = Lá de 440 Hz) */
export const AFINACOES = {
  violao: { nome: 'Violão', cordas: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  violao7: { nome: 'Violão 7 cordas', cordas: ['C2', 'E2', 'A2', 'D3', 'G3', 'B3', 'E4'] },
  cavaquinho: { nome: 'Cavaquinho', cordas: ['D4', 'G4', 'B4', 'D5'] },
  bandolim: { nome: 'Bandolim', cordas: ['G3', 'D4', 'A4', 'E5'] },
  cromatico: { nome: 'Qualquer nota', cordas: [] }
};

/* 'E2' → número MIDI (40); aceita sustenido (#) */
export function midiDe(nota) {
  const m = /^([A-G]#?)(-?\d)$/.exec(nota);
  if (!m) return NaN;
  return NOMES.indexOf(m[1]) + 12 * (+m[2] + 1);
}
export const freqDoMidi = (midi, la = 440) => la * 2 ** ((midi - 69) / 12);
export const freqDe = (nota, la = 440) => freqDoMidi(midiDe(nota), la);
export const centsEntre = (f, alvo) => 1200 * Math.log2(f / alvo);

/* a nota (semitom) mais perto da frequência e quantos cents ela está acima (+) ou abaixo (−) */
export function notaDe(freq, la = 440) {
  const midi = Math.round(69 + 12 * Math.log2(freq / la));
  const i = ((midi % 12) + 12) % 12;
  return { midi, nome: NOMES[i], solfejo: SOLFEJO[i], oitava: Math.floor(midi / 12) - 1, cents: centsEntre(freq, freqDoMidi(midi, la)) };
}

/* índice da corda mais perto (em cents, não em Hz: uma corda grave e uma aguda ficam à mesma "distância" por semitom) */
export function cordaPerto(freq, cordas, la = 440) {
  let melhor = -1, d = Infinity;
  cordas.forEach((c, i) => { const x = Math.abs(centsEntre(freq, freqDe(c, la))); if (x < d) { d = x; melhor = i; } });
  return melhor;
}

/* ---------- Detecção da frequência (método de McLeod, "NSDF") ----------
   A autocorrelação normalizada compara o som com ele mesmo deslocado: o primeiro pico alto marca o período.
   Pegamos o primeiro pico com pelo menos LIMIAR do maior, e não o maior de todos, porque o maior costuma ser
   o dobro do período (uma oitava abaixo); e a corda grave do violão tem o 2º harmônico mais forte que a nota,
   mas o som só se repete de verdade no período da nota, então o pico certo continua sendo o primeiro.
   Retorna { freq, clareza } (clareza 0–1: quanto o som é uma nota limpa) ou null para silêncio/ruído. */
const LIMIAR = 0.9;
export function detectar(sinal, taxa, { min = 60, max = 1400, silencio = 0.008, clarezaMin = 0.6 } = {}) {
  let x = sinal, sr = taxa;
  /* com 44,1/48 kHz, metade das amostras basta (a nota mais aguda é ~1,3 kHz) e a conta fica 4× mais leve no celular;
     a média de cada par também serve de filtro contra os chiados agudos */
  if (sr >= 32000) {
    const y = new Float32Array(x.length >> 1);
    for (let i = 0; i < y.length; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2;
    x = y; sr /= 2;
  }
  const n = x.length;
  let soma = 0, media = 0;
  for (let i = 0; i < n; i++) media += x[i];
  media /= n;
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) { s[i] = x[i] - media; soma += s[i] * s[i]; }
  if (Math.sqrt(soma / n) < silencio) return null;

  const tMin = Math.max(2, Math.floor(sr / max)), tMax = Math.min(Math.ceil(sr / min), (n >> 1));
  const nsdf = new Float32Array(tMax + 2);
  for (let t = 0; t <= tMax + 1; t++) {
    let acf = 0, m = 0;
    for (let j = 0, f = n - t; j < f; j++) { acf += s[j] * s[j + t]; m += s[j] * s[j] + s[j + t] * s[j + t]; }
    nsdf[t] = m > 0 ? 2 * acf / m : 0;
  }
  /* picos: o maior valor de cada trecho positivo, depois do primeiro (que é o próprio som sem deslocar) */
  const picos = [];
  let t = 1;
  while (t <= tMax && nsdf[t] > 0) t++;
  while (t <= tMax) {
    if (nsdf[t] <= 0) { t++; continue; }
    let p = t;
    while (t <= tMax && nsdf[t] > 0) { if (nsdf[t] > nsdf[p]) p = t; t++; }
    if (p >= tMin && p < tMax + 1) picos.push(p);
  }
  if (!picos.length) return null;
  const maior = Math.max(...picos.map(p => nsdf[p]));
  const p = picos.find(q => nsdf[q] >= LIMIAR * maior);
  if (nsdf[p] < clarezaMin) return null;
  /* parábola pelos 3 pontos em volta do pico: acha o período com fração de amostra (precisão de ~1 cent) */
  const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1], d = a - 2 * b + c;
  const ajuste = d ? (a - c) / (2 * d) : 0;
  return { freq: sr / (p + ajuste), clareza: b };
}

/* mediana das últimas leituras: tira os saltos de uma leitura errada sem atrasar a agulha */
export function mediana(v) {
  const o = [...v].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/* ---------- Movimento da agulha ----------
   suavizar: segue a nota aos poucos (média exponencial em cents, a cada leitura) em vez de pular de leitura em leitura.
   Variação brusca de mais de SALTO (10 cents = 2 gomos da escala) é ignorada: é o ataque da palheta ou um harmônico
   passageiro, e faria a agulha pular sem controle. Só quando CONFIRMA leituras seguidas (~0,1 s) concordam entre si
   longe do valor atual é que a nota mudou de verdade (girou a tarraxa rápido, trocou de corda), e a agulha vai para lá.
   est = { f, longe, conta }: longe é a nota "em espera" e conta, quantas leituras seguidas concordaram com ela. */
export const SALTO = 10, CONFIRMA = 6;
export function suavizar(est, f, { peso = 0.5, salto = SALTO, confirma = CONFIRMA } = {}) {
  if (!est.f) return { f, longe: 0, conta: 0 };
  const d = centsEntre(f, est.f);
  if (Math.abs(d) > salto) {
    const junto = est.longe && Math.abs(centsEntre(f, est.longe)) <= salto;
    const conta = junto ? est.conta + 1 : 1;
    if (conta >= confirma) return { f, longe: 0, conta: 0 };
    return { f: est.f, longe: junto ? est.longe * 2 ** (0.5 * centsEntre(f, est.longe) / 1200) : f, conta };
  }
  return { f: est.f * 2 ** (peso * d / 1200), longe: 0, conta: 0 };
}

/* mola: a agulha é puxada para o alvo e freada pelo atrito, como um ponteiro analógico. Amortecimento um pouco
   abaixo do crítico (1) faz ela assentar com um balanço leve, sem tremer. Passos de até 8 ms para não "explodir"
   num quadro lento. est = { pos, vel }; dt em segundos. */
export function mola(est, alvo, dt, { rigidez = 400, amortecimento = 0.8 } = {}) {
  const atrito = 2 * amortecimento * Math.sqrt(rigidez);
  dt = Math.min(Math.max(dt, 0), 0.1);
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  let { pos, vel } = est;
  for (let i = 0; i < n; i++) { vel += (rigidez * (alvo - pos) - atrito * vel) * h; pos += vel * h; }
  return { pos, vel };
}
