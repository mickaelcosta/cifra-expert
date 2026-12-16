// Testes unitários do afinador (js/afinacao.js): npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AFINACOES, midiDe, freqDe, notaDe, cordaPerto, detectar, mediana, suavizar, mola, SALTO } from '../../js/afinacao.js';

/* som de corda falso: nota + harmônicos (o 2º mais forte que a nota, como na corda grave do violão) + um pouco de ruído */
function corda(freq, { taxa = 48000, n = 4096, harm = [0.6, 1, 0.5, 0.3], ruido = 0.02, amp = 0.3 } = {}) {
  const x = new Float32Array(n);
  let semente = 1;
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    let v = 0;
    harm.forEach((a, k) => { v += a * Math.sin(2 * Math.PI * freq * (k + 1) * i / taxa + k); });
    x[i] = amp * v / harm.length + ruido * rnd();
  }
  return x;
}
const cents = (f, alvo) => 1200 * Math.log2(f / alvo);

test('nomes das notas e frequências', () => {
  assert.equal(midiDe('A4'), 69);
  assert.equal(midiDe('E2'), 40);
  assert.equal(midiDe('C#3'), 49);
  assert.ok(Math.abs(freqDe('E2') - 82.41) < 0.01);
  assert.ok(Math.abs(freqDe('A4', 442) - 442) < 1e-9);
  const n = notaDe(113);
  assert.equal(n.nome, 'A'); assert.equal(n.oitava, 2); assert.equal(n.solfejo, 'Lá');
  assert.ok(n.cents > 40 && n.cents < 50);
  assert.equal(notaDe(261.63).nome, 'C');
  assert.ok(notaDe(108).cents < 0);
});

test('afinações dos instrumentos do card', () => {
  assert.deepEqual(AFINACOES.cavaquinho.cordas.map(c => c[0]), ['D', 'G', 'B', 'D']);
  assert.deepEqual(AFINACOES.violao.cordas.map(c => c[0]), ['E', 'A', 'D', 'G', 'B', 'E']);
  assert.deepEqual(AFINACOES.bandolim.cordas.map(c => c[0]), ['G', 'D', 'A', 'E']);
  for (const a of Object.values(AFINACOES)) for (const c of a.cordas) assert.ok(!Number.isNaN(midiDe(c)), c);
});

test('corda mais perto, medida em cents', () => {
  const v = AFINACOES.violao.cordas;
  assert.equal(cordaPerto(80, v), 0);          /* E2 um pouco baixo */
  assert.equal(cordaPerto(112, v), 1);         /* A2 um pouco alto */
  assert.equal(cordaPerto(330, v), 5);         /* E4 */
  assert.equal(cordaPerto(300, AFINACOES.cavaquinho.cordas), 0); /* D4 */
});

test('acha a nota de cada corda dos instrumentos, com menos de 2 cents de erro', () => {
  for (const taxa of [44100, 48000]) for (const inst of ['violao7', 'cavaquinho', 'bandolim']) {
    for (const nota of AFINACOES[inst].cordas) {
      const f = freqDe(nota);
      const r = detectar(corda(f, { taxa }), taxa);
      assert.ok(r, `${nota} @${taxa}`);
      assert.ok(Math.abs(cents(r.freq, f)) < 2, `${nota} @${taxa}: ${r.freq.toFixed(2)} Hz`);
    }
  }
});

test('corda desafinada: mostra quantos cents', () => {
  const f = freqDe('A2') * 2 ** (-23 / 1200);
  const r = detectar(corda(f), 48000);
  const n = notaDe(r.freq);
  assert.equal(n.nome, 'A');
  assert.ok(Math.abs(n.cents + 23) < 2, String(n.cents));
});

test('sem som ou só ruído: nada', () => {
  assert.equal(detectar(new Float32Array(4096), 48000), null);
  let s = 7; const ruido = Float32Array.from({ length: 4096 }, () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4);
  assert.equal(detectar(ruido, 48000), null);
});

test('mediana', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 2, 100]), 3);
});

test('suavizar: segue a nota aos poucos e ignora saltos de mais de 10 cents que não se confirmam', () => {
  let e = suavizar({ f: 0, longe: 0, conta: 0 }, 110);
  assert.equal(e.f, 110);
  e = suavizar(e, 110.5);                                /* +7,9 cents: anda só uma parte */
  assert.ok(e.f > 110 && e.f < 110.5, String(e.f));
  for (let i = 0; i < 30; i++) e = suavizar(e, 110.5);
  assert.ok(Math.abs(e.f - 110.5) < 0.01);               /* chega lá */
  const antes = e.f;
  /* palhetada: 5 leituras a +20 cents e volta; a agulha não se mexe */
  for (let i = 0; i < 5; i++) { e = suavizar(e, antes * 2 ** (20 / 1200)); assert.equal(e.f, antes); }
  e = suavizar(e, antes);
  assert.equal(e.conta, 0);
  /* leituras longe que não concordam entre si (oitava, ruído) também não */
  for (const f of [221, 147, 300, 98, 221, 147]) { e = suavizar(e, f); assert.equal(e.f, antes); }
  e = suavizar(e, antes);                                /* uma leitura perto zera a espera */
  /* 6 seguidas concordando longe: trocou de corda, vai direto para lá */
  for (let i = 0; i < 5; i++) e = suavizar(e, 147 + i * 0.05);
  assert.equal(e.f, antes);
  e = suavizar(e, 147.2);
  assert.equal(e.f, 147.2);
  assert.equal(SALTO, 10);
});

test('mola: a agulha desliza até o alvo, passa um pouco e assenta', () => {
  let a = { pos: 0, vel: 0 }, maior = 0;
  const caminho = [];
  for (let i = 0; i < 90; i++) { a = mola(a, 30, 1 / 60); caminho.push(a.pos); maior = Math.max(maior, a.pos); }
  assert.ok(caminho[1] > 0 && caminho[1] < 15, 'não salta direto: ' + caminho[1]);   /* não salta */
  assert.ok(maior > 30 && maior < 34, 'balanço leve: ' + maior);
  assert.ok(Math.abs(a.pos - 30) < 0.3, 'assenta: ' + a.pos);
  /* quadro muito lento (aba em segundo plano) não faz a agulha disparar */
  const b = mola({ pos: 0, vel: 0 }, 30, 5);
  assert.ok(b.pos > 0 && b.pos < 40, String(b.pos));
});
