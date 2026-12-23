// Telas principais: tela inicial, botão do andamento, ajuda resumida e menu do modo estudo.
import { test, expect, VOLTOU, abrirExemplo, abrirRitmo, esperarCompassos, audio, enviarPasta, PDF } from './fixtures.mjs';

test.use({ storage: VOLTOU });

const partitura = async page => {
  await page.goto('/');
  await abrirExemplo(page);
  await expect(page.locator('html')).toHaveClass(/estudo/); /* o Esc antes da música começar não sai de nada */
  await page.locator('#zExit').click();
  await esperarCompassos(page);
  await audio.pausar(page);
};

test('tela inicial: os botões abrem o arquivo, a pasta, o Drive e o exemplo', async ({ page }) => {
  await page.goto('/');
  for (const [botao, multiplo] of [['#dropFile', false], ['#dropDir', true]]) {
    const escolha = page.waitForEvent('filechooser');
    await page.locator(botao).click();
    expect((await escolha).isMultiple()).toBe(multiplo);
  }
  /* quem já tem cifras na lista não está abrindo a primeira */
  await expect(page.locator('#drop b')).toHaveText('Abra sua primeira cifra');
  await enviarPasta(page, 'dirInput', [['Samba/Espelho.pdf', PDF, 'application/pdf']]);
  await expect(page.locator('#drop b')).toHaveText('Abra uma cifra');
  await page.locator('#dropDemo').click();
  await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas');
});

test('botão do andamento: mostra o BPM, abre os ajustes e vira "Marcando"', async ({ page }) => {
  await partitura(page);
  const botao = page.locator('#ritmoBtn');
  await expect(botao).toHaveText('80 BPM');
  await expect(page.locator('#bpmUp')).toBeHidden();
  await abrirRitmo(page);
  await page.locator('#bpmUp').click();
  await expect(botao).toHaveText('81 BPM');
  await expect(page.locator('#bpmUp')).toBeVisible();
  await page.locator('#markBtn').click();
  await expect(page.locator('#ritmoPop')).toBeHidden();
  await expect(botao).toHaveText('Marcando');
  await botao.click();
  await expect(botao).toHaveText('81 BPM');
  await expect(page.locator('#markBtn')).toHaveAttribute('aria-pressed', 'false');
  /* clicar fora fecha */
  await abrirRitmo(page);
  await page.locator('.sheet').click({ position: { x: 5, y: 300 } });
  await expect(page.locator('#ritmoPop')).toBeHidden();
});

test('ajuda: uma linha, e "Como ajustar" abre o texto inteiro', async ({ page }) => {
  await partitura(page);
  await expect(page.locator('#syncCurto')).toHaveText('50 compassos, 80 BPM');
  await expect(page.locator('#syncInfo')).toBeHidden();
  await page.locator('#syncMais').click();
  await expect(page.locator('#syncInfo')).toBeVisible();
  await expect(page.locator('#syncInfo')).toContainText('Confira a ordem em “Roteiro”');
  await expect(page.locator('#syncCurto')).toBeHidden();
  await page.locator('#statusX').click();
  await expect(page.locator('#status')).toBeHidden();
  /* instruções do Roteiro não são resumidas */
  await page.locator('#roteiro').click();
  await expect(page.locator('#syncInfo')).toBeVisible();
});

test('modo estudo: o menu se recolhe com o mouse longe e abre ao passar o mouse', async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await expect(page.locator('html')).toHaveClass(/estudo/);
  await page.locator('#fTitle').hover();
  /* no toque não existe "passar o mouse": o menu só se recolhe pelo botão */
  if (!await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
    await page.waitForTimeout(3500);
    await expect(page.locator('#scrollOn')).toBeVisible();
    await page.locator('#zMore').click();
    await expect(page.locator('#scrollOn')).toBeHidden();
    return;
  }
  await expect(page.locator('#scrollOn')).toBeHidden();
  for (const id of ['#zPlay', '#zMore', '#zExit']) await expect(page.locator(id)).toBeVisible();
  await page.locator('#zbar').hover();
  await expect(page.locator('#scrollOn')).toBeVisible();
  await expect(page.locator('#bpmUp')).toBeVisible();
});
