// Rolagem automática: a cifra acompanha a música; BPM, "Toque", Marcar e liga/desliga.
import { test, expect, VOLTOU, abrirExemplo, esperarCompassos, audio } from './fixtures.mjs';

test.use({ storage: VOLTOU });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirExemplo(page);
  await esperarCompassos(page);
});

const topo = loc => loc.evaluate(el => parseFloat(el.style.top) || 0);
const rolado = page => page.locator('.sheet').evaluate(el => el.scrollTop);

test('a cifra rola com a música e o quadro segue o compasso', async ({ page }) => {
  const mbox = page.locator('.sheet .mbox');
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await expect(mbox).toBeVisible();
  await expect(page.locator('#syncInfo')).toContainText('Partitura: 50 compassos, 65 tocados com as repetições');
  await audio.pausar(page);
  await audio.irPara(page, 0);
  await expect.poll(() => topo(mbox)).toBeLessThan(400);
  const y0 = await topo(mbox);

  /* perto do fim: o quadro desce e a cifra rola até ele */
  await audio.irPara(page, 85);
  await audio.tocar(page);
  await expect.poll(() => topo(mbox)).toBeGreaterThan(y0 + 300);
  await expect.poll(() => rolado(page)).toBeGreaterThan(200);

  /* voltar ao começo leva a cifra de volta ao topo */
  await audio.irPara(page, 0);
  await expect.poll(() => rolado(page)).toBeLessThan(50);
});

test('desligar a rolagem automática para de seguir a música', async ({ page }) => {
  const btn = page.locator('#scrollOn');
  await page.locator('#zbar').hover(); /* com o mouse longe o menu do modo estudo se recolhe */
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.sheet .mbox')).toBeHidden();
  await expect(page.locator('#syncInfo')).toHaveText('Rolagem automática desligada.');
  await audio.irPara(page, 85);
  await page.waitForTimeout(800);
  expect(await rolado(page)).toBeLessThan(5);
  /* fica lembrado */
  expect(await page.evaluate(() => localStorage.getItem('ce_scroll'))).toBe('0');
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => rolado(page)).toBeGreaterThan(200);
});

test('rolar a cifra com o dedo/mouse pausa a rolagem por uns instantes', async ({ page }) => {
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await page.locator('.sheet').hover();
  await page.mouse.wheel(0, 300);
  await expect(page.locator('#syncInfo')).toHaveText('Você rolou a cifra. A rolagem automática volta em instantes.');
  await expect(page.locator('#syncInfo')).not.toHaveText(/Você rolou/, { timeout: 6000 });
});

test('BPM: automático da partitura, digitado, + e −, e fórmula de compasso', async ({ page }) => {
  const bpm = page.locator('#bpmIn'), info = page.locator('#syncInfo');
  await page.locator('#zbar').hover(); /* com o mouse longe o menu do modo estudo se recolhe */
  await expect(bpm).toHaveAttribute('placeholder', '80');
  await expect(page.locator('#bpmUnit')).toHaveText('BPM auto');
  await expect(info).toContainText('Andamento 80 BPM (automático, partitura) em 2/4');
  await expect(info).toContainText('cada compasso dura 1,50 s');

  await bpm.fill('100');
  await bpm.press('Enter');
  await expect(info).toContainText('Andamento 100 BPM em 2/4');
  await expect(info).toContainText('cada compasso dura 1,20 s');
  await expect(page.locator('#bpmUnit')).toHaveText('BPM');
  await page.locator('#bpmUp').click();
  await expect(bpm).toHaveValue('101');
  await page.locator('#bpmDown').click();
  await page.locator('#bpmDown').click();
  await expect(bpm).toHaveValue('99');
  expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Chorinho de Boas-Vindas.pdf'))).toBe('99');

  await page.locator('#sigIn').selectOption('4/4');
  await expect(info).toContainText('em 4/4');
  /* apagar o BPM volta ao automático */
  await bpm.fill('');
  await bpm.press('Enter');
  await expect(page.locator('#bpmUnit')).toHaveText('BPM auto');
});

test('"Toque" no ritmo descobre o BPM', async ({ page }) => {
  const tap = page.locator('#tapBtn');
  await page.locator('#zbar').hover(); /* com o mouse longe o menu do modo estudo se recolhe */
  for (let i = 0; i < 4; i++) { await tap.click(); await page.waitForTimeout(500); }
  await expect.poll(async () => +await page.locator('#bpmIn').inputValue()).toBeGreaterThan(90);
  await expect.poll(async () => +await page.locator('#bpmIn').inputValue()).toBeLessThan(130);
});

test('Marcar: clicar no compasso que está tocando salva uma marca', async ({ page }) => {
  await audio.irPara(page, 10);
  await page.locator('#zbar').hover(); /* com o mouse longe o menu do modo estudo se recolhe */
  await page.locator('#markBtn').click();
  await expect(page.locator('#markBtn')).toHaveAttribute('aria-pressed', 'true');
  const box = await page.locator('.sheet .mbox').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#syncInfo')).toContainText('Marca salva: compasso');
  await expect(page.locator('.sheet .mk')).toHaveCount(1);
  await expect(page.locator('#marksClr')).toBeVisible();
  const salvas = await page.evaluate(() => JSON.parse(localStorage.getItem('ce_marks:Chorinho de Boas-Vindas.pdf')));
  expect(salvas).toHaveLength(1);
  expect(salvas[0].mi).toBeTruthy();
  await page.locator('#marksClr').click();
  await expect(page.locator('.sheet .mk')).toHaveCount(0);
});
