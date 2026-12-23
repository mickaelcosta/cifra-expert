// Telas principais: boas-vindas, tela inicial, lista de cifras, Treino, botão do andamento, ajuda resumida e menu do modo estudo.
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

test.describe('primeiro acesso', () => {
  test.use({ storage: {} });
  test('boas-vindas: pergunta do Premium e onde estão as cifras', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#welcome h2')).toHaveText('Toque junto com a música');
    await page.locator('#wPremN').click();
    await expect(page.locator('#wPremN')).toHaveAttribute('aria-pressed', 'true');
    const escolha = page.waitForEvent('filechooser');
    await page.locator('#wDir').click();
    expect((await escolha).isMultiple()).toBe(true);
    await expect(page.locator('#welcome')).toBeHidden();
  });
});

test('lista: o tom vira etiqueta e continua valendo na busca', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [['Samba/Espelho - G.pdf', PDF, 'application/pdf'], ['Samba/Foi um Rio que Passou em Minha Vida - Dm.pdf', PDF, 'application/pdf']]);
  await expect(page.locator('#tree .nm')).toHaveText(['Espelho', 'Foi um Rio que Passou em Minha Vida']);
  await expect(page.locator('#tree .tom')).toHaveText(['G', 'Dm']);
  await page.locator('#treeFilter').fill('rio dm');
  await expect(page.locator('#tree button.f')).toHaveCount(1);
});

test('lista: sem tom no nome, a etiqueta vem da pasta "Tonalidade de A"', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [['Cifras/Tonalidade de A/Alvorada.pdf', PDF, 'application/pdf'], ['Cifras/Tonalidade de F#m/Cifra Club - Cartola - Acontece.pdf', PDF, 'application/pdf'], ['Cifras/Avulsas/Espelho.pdf', PDF, 'application/pdf']]);
  /* a busca abre as pastas: é onde a etiqueta mais ajuda, com tons diferentes juntos */
  await page.locator('#treeFilter').fill('a');
  await expect(page.locator('#tree button.f', { hasText: 'Alvorada' }).locator('.tom')).toHaveText('A');
  await expect(page.locator('#tree button.f', { hasText: 'Acontece' }).locator('.tom')).toHaveText('F#m');
  await page.locator('#treeFilter').fill('espelho');
  await expect(page.locator('#tree button.f')).toHaveCount(1);
  await expect(page.locator('#tree .tom')).toHaveCount(0);
});

test('Treino: Início e Fim marcam, depois abrem os ajustes', async ({ page }) => {
  await partitura(page);
  await audio.irPara(page, 10);
  await page.locator('#lpA').click();
  await expect(page.locator('#lpAt')).toHaveText('0:10');
  await expect(page.locator('#lpAj')).toBeVisible();
  /* fim antes do início: avisa em vez de não fazer nada */
  await audio.irPara(page, 5);
  await page.locator('#lpB').click();
  await expect(page.locator('#lpMsg')).toContainText('depois do início');
  await audio.irPara(page, 20);
  await page.locator('#lpB').click();
  await expect(page.locator('#lpBt')).toHaveText('0:20');
  await expect(page.locator('#lpOn')).toHaveText('Repetindo');
  /* com o início já marcado, tocar nele não troca o ponto */
  await page.locator('#lpA').click();
  await expect(page.locator('#lpAt')).toHaveText('0:10');
  await page.locator('#lpAj .nud[data-d="500"]').click();
  await page.locator('#lpAj .nud[data-d="500"]').click();
  await expect(page.locator('#lpAt')).toHaveText('0:11');
  await page.locator('#lpClr').click();
  await expect(page.locator('#lpAt')).toHaveText('—');
  await expect(page.locator('#lpAj')).toBeHidden();
});

test('YouTube: o Treino fica logo abaixo do vídeo e volta ao lugar nas outras abas', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tabYt').click();
  await expect(page.locator('#paneYt .study')).toHaveCount(0);
  await page.locator('#ytInput').fill('https://youtu.be/abcdefghijk');
  await page.locator('#ytForm button').click();
  await expect(page.locator('#ytBox')).toBeVisible();
  expect(await page.evaluate(() => [...document.querySelectorAll('#ytBox, .study, #ytResults')].map(e => e.id || 'treino'))).toEqual(['ytBox', 'treino', 'ytResults']);
  await page.locator('#tabFile').click();
  await expect(page.locator('.study')).toBeVisible();
  await expect(page.locator('#paneYt .study')).toHaveCount(0);
});
