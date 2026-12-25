// Roteiro das cifras com letra: Marcar dentro do Roteiro e várias repetições (A, B, C…).
import { test, expect, VOLTOU, MP3, audio, pdfDeTexto } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const NOME = 'Cifra de Teste.pdf';
/* 9 linhas no Roteiro: o título e 8 versos (acordes + letra viram uma linha só) */
const LETRA = ['Cifra de teste do roteiro'];
for (const v of ['Abro a janela devagar', 'Vejo a rua clarear', 'Pego o meu violao', 'Canto junto o refrao', 'Passa o dia sem parar', 'Volta a noite pra ficar', 'Toco agora mais uma vez', 'Fecho a conta de uma vez']) LETRA.push('C   G7   Am   F', v);

async function abrir(page, pdf = pdfDeTexto(LETRA)) {
  await page.locator('#pdfInput').setInputFiles({ name: NOME, mimeType: 'application/pdf', buffer: pdf });
  await expect(page.locator('#pdfName')).toHaveText(NOME.replace(/\.pdf$/, ''));
  /* o Marcar sai do cabeçalho quando o app vê que é cifra com letra */
  await expect(page.locator('#markBtn')).toBeHidden();
  await expect(page.locator('#roteiro')).toBeVisible();
  /* o MP3 vem depois da cifra: abrir a cifra busca a música no YouTube e trocaria de aba */
  await page.locator('#fInput').setInputFiles({ name: 'Cifra de Teste.mp3', mimeType: 'audio/mpeg', buffer: await readFile(MP3) });
  await expect.poll(() => page.evaluate(() => document.getElementById('audio').duration > 0)).toBe(true);
}
const linha = (page, n) => page.locator('.sheet .lnum').nth(n - 1);
const guardado = (page, k) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), k + NOME);
const info = page => page.locator('#syncInfo');
async function repetir(page, a, b) {
  await page.locator('#rotAdd').click();
  await linha(page, a).click();
  await linha(page, b).click();
}

test.use({ storage: VOLTOU });
test.beforeEach(async ({ page }) => { await page.goto('/'); });

test('várias repetições, cada uma com início, fim e quantidade, e ficam guardadas', async ({ page }) => {
  await abrir(page);
  await expect(page.locator('#rotBar')).toBeHidden();
  await page.locator('#roteiro').click();
  await expect(page.locator('#rotBar')).toBeVisible();
  await expect(page.locator('.sheet .lnum')).toHaveCount(9);

  await page.locator('#rotAdd').click();
  await expect(page.locator('#rotMsg')).toHaveText('Clique na primeira linha do trecho.');
  await linha(page, 2).click();
  await expect(page.locator('#rotMsg')).toContainText('Começa na linha 2');
  await linha(page, 3).click();
  await expect(info(page)).toContainText('Ordem tocada (11 linhas): 1–3, 2–9');

  await repetir(page, 7, 6); /* de trás para a frente também vale */
  const reps = page.locator('#rotReps .rep');
  await expect(reps.locator('b')).toHaveText(['A', 'B']);
  await reps.nth(1).locator('[data-k=mais]').click();
  await expect(reps.locator('output')).toHaveText(['2x', '3x']);
  await expect(info(page)).toContainText('Ordem tocada (15 linhas): 1–3, 2–7, 6–7, 6–9');
  await expect(page.locator('.sheet .repfx')).toHaveCount(2);

  /* mudar o fim da B pela barra e já clicar num botão: os dois valem */
  await reps.nth(1).locator('[data-k=b]').fill('8');
  /* a cifra é redesenhada no meio da digitação (o teclado do tablet abre, por exemplo): o número digitado fica */
  await page.evaluate(async () => (await import('/js/app.js')).drawMarks());
  await reps.nth(1).locator('[data-k=menos]').click();
  await expect(info(page)).toContainText('Ordem tocada (14 linhas): 1–3, 2–8, 6–9');
  expect(await guardado(page, 'ce_lscore:')).toEqual({ reps: [{ a: 'L1', b: 'L2', n: 2 }, { a: 'L5', b: 'L7', n: 2 }] });

  await page.reload();
  await abrir(page);
  await page.locator('#roteiro').click();
  await expect(reps.locator('b')).toHaveText(['A', 'B']);

  await reps.nth(0).locator('[data-k=apagar]').click();
  await expect(reps).toHaveCount(1);
  await expect(info(page)).toContainText('Ordem tocada (12 linhas): 1–8, 6–9');
  await reps.nth(0).locator('[data-k=apagar]').click();
  expect(await guardado(page, 'ce_lscore:')).toBe(null);
});

test('repetição dentro de outra e depois de outra, cada uma independente', async ({ page }) => {
  await abrir(page);
  await page.locator('#roteiro').click();
  await repetir(page, 2, 5); await repetir(page, 3, 4); await repetir(page, 7, 8);
  const reps = page.locator('#rotReps .rep'), lugar = n => reps.nth(n).locator('[data-k=lugar]');
  await expect(reps.locator('b')).toHaveText(['A', 'B', 'C']);
  await expect(lugar(1).locator('option:checked')).toHaveText('dentro da A');
  await expect(lugar(2).locator('option:checked')).toHaveText('na ordem das linhas');
  /* a de dentro aparece com recuo */
  const x = n => reps.nth(n).evaluate(e => e.getBoundingClientRect().left);
  expect(await x(1)).toBeGreaterThan(await x(0) + 10);
  expect(await x(2)).toBe(await x(0));
  await reps.nth(1).locator('[data-k=mais]').click();
  await expect(info(page)).toContainText('Ordem tocada (23 linhas): 1–4, 3–4, 3–5, 2–4, 3–4, 3–8, 7–9');

  /* B passa a tocar depois da C; o trecho e as vezes dela continuam */
  await lugar(1).selectOption({ label: 'depois da C' });
  await expect(reps.locator('b')).toHaveText(['A', 'B', 'C']);
  await expect(lugar(2).locator('option:checked')).toHaveText('depois da B');
  await expect(info(page)).toContainText('Ordem tocada (21 linhas): 1–5, 2–8, 7–8, 3–4, 3–4, 3–4, 9');
  await expect(reps.locator('output')).toHaveText(['2x', '2x', '3x']);
  await reps.nth(2).locator('[data-k=menos]').click(); await reps.nth(2).locator('[data-k=menos]').click();
  await expect(info(page)).toContainText('7–8, 3–4, 9');
  await linha(page, 3).click();
  await expect(page.locator('.sheet .pop')).toContainText('Repetição C: linhas 3 a 4, 1 vez, depois da B');
  await page.keyboard.press('Escape');
  const salvo = { reps: [{ a: 'L1', b: 'L4', n: 2 }, { a: 'L6', b: 'L7', n: 2, depois: [{ a: 'L2', b: 'L3', n: 1 }] }] };
  expect(await guardado(page, 'ce_lscore:')).toEqual(salvo);
  await page.reload();
  await abrir(page);
  await page.locator('#roteiro').click();
  await expect(lugar(2).locator('option:checked')).toHaveText('depois da B');
});

test('com a música, a cifra anda pelas linhas na ordem da árvore', async ({ page }) => {
  await abrir(page);
  await page.locator('#roteiro').click();
  await repetir(page, 2, 5); await repetir(page, 3, 4); await repetir(page, 7, 8);
  await repetir(page, 3, 4); /* já repete: a nova, D, toca 1 vez depois da C */
  await expect(info(page)).toContainText('A nova repetição, D, toca depois da C.');
  const ordem = [1, 2, 3, 4, 3, 4, 5, 2, 3, 4, 3, 4, 5, 6, 7, 8, 7, 8, 3, 4, 9];
  const dur = await page.evaluate(() => document.getElementById('audio').duration);
  for (const k of [2, 4, 7, 10, 13, 16, 18, 20]) {
    await audio.irPara(page, (k + 0.5) / ordem.length * dur);
    /* linha em que o cursor está (com poll: ele só anda no quadro seguinte do laço frame()) */
    await expect.poll(() => page.evaluate(() => {
      const y = document.querySelector('.sheet .cursor').getBoundingClientRect().top;
      return [...document.querySelectorAll('.sheet .lnum')].findLastIndex(b => b.getBoundingClientRect().top <= y) + 1;
    }), { timeout: 3000 }).toBe(ordem[k]);
  }
});

test('B dentro da A, terminando na mesma linha: as voltas aparecem mesmo que a letra sincronizada não as tenha', async ({ page }) => {
  /* a letra encontrada tem cada verso uma vez só */
  const versos = LETRA.filter((l, i) => i && i % 2 === 0), lrc = { instrumental: false, syncedLyrics: versos.map((v, i) => `[00:${String(5 + i * 3).padStart(2, '0')}.00] ${v}`).join('\n') };
  await page.route('https://lrclib.net/**', r => r.fulfill({ json: r.request().url().includes('/search') ? [lrc] : lrc }));
  await abrir(page);
  await page.locator('#roteiro').click();
  await repetir(page, 2, 6); await repetir(page, 4, 6);
  await expect(info(page)).toContainText('Ordem tocada (20 linhas): 1–6, 4–6, 2–6, 4–9');
  await expect.poll(() => page.evaluate(async () => (await import('/js/app.js')).S.lyrState)).toBe('ok');
  /* segundos de cada linha na tela, na ordem tocada: nenhuma passa num piscar */
  const { ordem, menor } = await page.evaluate(async () => {
    const dur = document.getElementById('audio').duration * 1000, m = (await import('/js/roteiro-letra.js')).lineMap(dur), t = Array(m.K).fill(0);
    for (let x = 0; x < dur; x += 20) t[Math.floor(m.kAt(x))] += 0.02;
    return { ordem: m.lm.order.map(i => i + 1), menor: Math.min(...t) };
  });
  expect(ordem).toEqual([1, 2, 3, 4, 5, 6, 4, 5, 6, 2, 3, 4, 5, 6, 4, 5, 6, 7, 8, 9]);
  expect(menor).toBeGreaterThan(1);
});

test('mudar o trecho e, com o mesmo clique, as vezes: vale para a mesma repetição, mesmo que a ordem mude', async ({ page }) => {
  await abrir(page);
  await page.locator('#roteiro').click();
  await repetir(page, 2, 3); await repetir(page, 5, 6);
  const reps = page.locator('#rotReps .rep');
  /* A (2 a 3) vai para o fim da música e passa a ser a B; a outra não muda */
  await reps.nth(0).locator('[data-k=b]').fill('8');
  await reps.nth(0).locator('[data-k=b]').press('Tab');
  await reps.nth(0).locator('[data-k=a]').fill('7');
  await reps.nth(0).locator('[data-k=mais]').click();
  await expect.poll(async () => (await guardado(page, 'ce_lscore:')).reps.map(r => r.a + r.b)).toEqual(['L4L5', 'L6L7']);
  expect((await guardado(page, 'ce_lscore:')).reps[0].n).toBe(2);
});

test('começar pelo quadro da linha; Esc cancela; trecho igual não duplica', async ({ page }) => {
  await abrir(page);
  await page.locator('#roteiro').click();
  await linha(page, 4).click();
  await page.locator('.sheet .pop [data-a=rep]').click();
  await expect(page.locator('#rotMsg')).toContainText('Começa na linha 4');
  await linha(page, 5).click();
  await expect(page.locator('#rotReps .rep')).toHaveCount(1);
  await linha(page, 4).click();
  await expect(page.locator('.sheet .pop')).toContainText('Repetição A: linhas 4 a 5, 2 vezes');
  await page.keyboard.press('Escape');
  await repetir(page, 4, 5);
  await expect(info(page)).toContainText('já é uma repetição');
  await expect(page.locator('#rotReps .rep')).toHaveCount(1);
  await page.locator('#rotAdd').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#rotNova')).toBeHidden();
  await expect(page.locator('#roteiro')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#rotBar')).toBeHidden();
});

test('Marcar dentro do Roteiro; a marca continua ao criar e ao apagar a repetição', async ({ page }) => {
  await abrir(page);
  await audio.irPara(page, 20);
  await page.locator('#roteiro').click();
  await page.locator('#rotMark').click();
  await expect(page.locator('#rotMark')).toHaveAttribute('aria-pressed', 'true');
  await linha(page, 5).click();
  await expect(page.locator('.sheet .pop')).toHaveCount(0);
  await expect(page.locator('.sheet .mk')).toHaveText('0:20');
  expect((await guardado(page, 'ce_marks:'))[0].pf).toBeGreaterThan(0);

  /* a cifra acompanha a música com o Marcar ligado: o cursor está na linha marcada.
     Com poll porque o cursor só anda no quadro seguinte do laço frame() */
  await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector('.sheet .cursor').getBoundingClientRect().top - document.querySelectorAll('.sheet .lnum')[4].getBoundingClientRect().top)), { timeout: 3000 }).toBeLessThan(8);

  /* criar repetição desliga o Marcar e a marca passa a ser da linha */
  await repetir(page, 6, 7);
  await expect(page.locator('#rotMark')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.sheet .mk')).toHaveText('0:20');
  expect((await guardado(page, 'ce_marks:'))[0].li).toBe('L4');
  await page.locator('#rotReps [data-k=apagar]').click();
  await expect(page.locator('.sheet .mk')).toHaveText('0:20');
  expect((await guardado(page, 'ce_marks:'))[0].pf).toBeGreaterThan(0);

  /* fechar o Roteiro desliga o Marcar */
  await page.locator('#rotMark').click();
  await page.locator('#roteiro').click();
  await expect(page.locator('#rotMark')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#rotBar')).toBeHidden();
});

test('repetição feita na versão anterior vira a repetição A', async ({ page }) => {
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ L1: { repStart: true }, L3: { repEnd: true, times: 3 } })), 'ce_lscore:' + NOME);
  await abrir(page);
  await page.locator('#roteiro').click();
  await expect(page.locator('#rotReps .rep b')).toHaveText(['A']);
  await expect(page.locator('#rotReps output')).toHaveText('3x');
  await expect(info(page)).toContainText('Ordem tocada (15 linhas): 1–4, 2–4, 2–9');
});

test('no modo estudo a barra do Roteiro continua à mão', async ({ page }) => {
  await abrir(page);
  await page.locator('#zHead').click();
  await page.locator('#roteiro').click();
  await expect(page.locator('#rotBar')).toBeVisible();
  await repetir(page, 2, 4);
  await expect(page.locator('#rotReps .rep')).toHaveCount(1);
});

/* desenhos dos acordes no pé da página: nomes, dedos (3 linhas) e, na segunda fileira, um acorde só com pestana (sem número) */
const DESENHOS = [[70, 230, 10, 'Am'], [170, 230, 10, 'E7'], [72, 212, 8, '1'], [172, 212, 8, '1'], [62, 200, 8, '2'], [182, 200, 8, '2'], [80, 188, 8, '3'], [70, 120, 10, 'A']];
test('os diagramas de acordes não contam como linhas, e o que foi guardado antes continua valendo', async ({ page }) => {
  /* de quando os desenhos contavam (linhas 10 a 14): repetição até um deles, uma marca e uma linha ignorada lá */
  await page.evaluate(n => localStorage.setItem('ce_lscore:' + n, JSON.stringify({ L10: { ignore: true }, reps: [{ a: 'L7', b: 'L12', n: 2 }] })), NOME);
  await abrir(page, pdfDeTexto(LETRA, DESENHOS));
  await page.locator('#roteiro').click();
  await expect(page.locator('.sheet .lnum')).toHaveCount(9);
  await expect(info(page)).toContainText('Ordem tocada (11 linhas): 1–9, 8–9');
});
test('com os diagramas no começo, a repetição e o pulo guardados continuam nas mesmas linhas', async ({ page }) => {
  /* desenhos em cima da música: L0 a L2; a última linha de dedos, colada no título, sempre contou junto com ele (L3).
     O pulo guardado diz 6 (L5) */
  const cima = [[70, 830, 10, 'Am'], [170, 830, 10, 'E7'], [72, 820, 8, '1'], [172, 820, 8, '1'], [62, 811, 8, '2'], [182, 811, 8, '2'], [80, 802, 8, '3']];
  await page.evaluate(n => localStorage.setItem('ce_lscore:' + n, JSON.stringify({ L7: { jump: 6 }, L6: { fine: true }, reps: [{ a: 'L4', b: 'L5', n: 2 }] })), NOME);
  await abrir(page, pdfDeTexto(LETRA, cima));
  await page.locator('#roteiro').click();
  await expect(page.locator('.sheet .lnum')).toHaveCount(9);
  /* repetição nas linhas 2 e 3; a 5 pula para a 3; a música acaba na 4 */
  await expect(page.locator('#rotReps [data-k=a]')).toHaveValue('2');
  await expect(page.locator('#rotReps [data-k=b]')).toHaveValue('3');
  await linha(page, 5).click();
  await expect(page.locator('.sheet .pop [data-k=jump]')).toHaveValue('3');
  await page.locator('.sheet .pop [data-k=jump]').fill('2');
  await page.locator('.sheet .pop [data-k=jump]').press('Tab');
  await expect(page.locator('.sheet .pop [data-k=jump]')).toHaveValue('2');
  expect((await guardado(page, 'ce_lscore:')).L7).toEqual({ jump: 5 });
});
test('sem Roteiro, a rolagem termina na última linha da música, e não nos diagramas', async ({ page }) => {
  await abrir(page, pdfDeTexto(LETRA, DESENHOS));
  const fim = await page.evaluate(async () => (await import('/js/tempo.js')).timeMap(180000).pts.at(-1).pf);
  expect(fim).toBeGreaterThan(0.6);
  expect(fim).toBeLessThan(0.73); /* os desenhos começam em (842 - 230 - 10) / 842 = 0,715 */
});
test('página com pouco texto e desenhos de acordes não é lida como escaneada', async ({ page }) => {
  let ocr = 0;
  page.on('request', r => { if (r.url().includes('tesseract')) ocr++; });
  /* menos de 120 letras na página: sem os desenhos, o app chamaria o OCR */
  const curta = ['Cifra curta', 'C   G7', 'Abro a janela', 'Am   F', 'Vejo a rua', 'C   G7', 'Fecho a conta'];
  await abrir(page, pdfDeTexto(curta, DESENHOS));
  await page.locator('#roteiro').click();
  await expect(page.locator('.sheet .lnum')).toHaveCount(4);
  expect(ocr).toBe(0);
});
test('com diagramas no começo, repetições dentro e depois de outra tocam nas linhas certas', async ({ page }) => {
  const cima = [[70, 830, 10, 'Am'], [170, 830, 10, 'E7'], [72, 820, 8, '1'], [172, 820, 8, '1'], [62, 811, 8, '2'], [182, 811, 8, '2'], [80, 802, 8, '3']];
  /* L3 é a linha 1. A de fora vai da linha 2 à 5, a de dentro da 3 à 4, e depois a linha 2 toca mais uma vez */
  await page.evaluate(n => localStorage.setItem('ce_lscore:' + n, JSON.stringify({ reps: [{ a: 'L4', b: 'L7', n: 2, dentro: [{ a: 'L5', b: 'L6', n: 2 }], depois: [{ a: 'L4', b: 'L4', n: 1 }] }] })), NOME);
  await abrir(page, pdfDeTexto(LETRA, cima));
  await page.locator('#roteiro').click();
  await expect(page.locator('.sheet .lnum')).toHaveCount(9);
  await expect(info(page)).toContainText('1–4, 3–5, 2–4, 3–5, 2, 6–9');
});
