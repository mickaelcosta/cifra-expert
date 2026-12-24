// Campo harmônico: o diálogo com o campo do tom da cifra, o tom escolhido à mão e a cifra em graus.
import { test, expect, VOLTOU, pdfDeTexto } from './fixtures.mjs';

const LETRA = ['Musica de Teste'];
for (const v of ['Abro a janela devagar', 'Vejo a rua clarear', 'Pego o meu violao']) LETRA.push('C            G7', v, 'Am7        D/F#', v, 'Dm7    G7    C', v);
test.use({ storage: VOLTOU });
test.beforeEach(async ({ page }) => { await page.goto('/'); });

const res = page => page.locator('#chRes'), cartao = (page, ac) => page.locator(`.chLista [data-ir="${ac}"]`);
const guardado = page => page.evaluate(() => JSON.parse(localStorage.getItem('ce_cifra:Teste.pdf') || '{}').tom ?? null);
async function abrirLetra(page) {
  await page.locator('#pdfInput').setInputFiles({ name: 'Teste.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(LETRA) });
  await expect(page.locator('#pdfName')).toHaveText('Teste');
  await expect(page.locator('.acs [data-ac]')).toHaveCount(21);
}

test('sem cifra: consulta o campo de qualquer tom, com sétima ou em tríades', async ({ page }) => {
  await page.locator('#chBtn').click();
  await expect(res(page).locator('.chCampo b')).toHaveText(['C7M', 'Dm7', 'Em7', 'F7M', 'G7', 'Am7', 'Bm7(b5)']);
  await page.locator('#chTom').selectOption('Am');
  await expect(res(page).locator('h3')).toHaveText(['Menor natural', 'Menor harmônico']);
  await expect(res(page).locator('[data-ir=E7] i')).toHaveText('V7');
  await page.getByRole('button', { name: 'Tríades' }).click();
  await expect(res(page).locator('.chCampo b').first()).toHaveText('Am');
  /* o diagrama abre por cima e, ao fechar, o campo continua lá */
  await res(page).locator('[data-ir=Dm]').first().click();
  await expect(page.locator('#acRes h3')).toHaveText('Dm');
  await page.keyboard.press('Escape');
  await expect(page.locator('#acor')).toBeHidden();
  await expect(page.locator('#campo')).toBeVisible();
  await page.locator('#chX').click();
  await expect(page.locator('#campo')).toBeHidden();
});

test('com cifra: tom dela, acordes usados em destaque, graus e os de fora do campo', async ({ page }) => {
  await abrirLetra(page);
  await page.locator('#chBtn').click();
  await expect(page.locator('#chTom')).toHaveValue('C');
  await expect(page.locator('#chDe')).toContainText('calculado');
  await expect(page.locator('.chCampo:not(.chLista) .usa b')).toHaveText(['C7M', 'Dm7', 'G7', 'Am7']);
  await expect(page.locator('.chLista i')).toHaveText(['I', 'V7', 'VIm7', 'II/3ª', 'IIm7']);
  await expect(cartao(page, 'D/F#')).toHaveClass('fora');
  await expect(cartao(page, 'D/F#')).toContainText('fora do campo');
});

test('tom escolhido fica guardado, vale na cifra em texto e volta ao automático', async ({ page }) => {
  await abrirLetra(page);
  await page.locator('#chBtn').click();
  await page.locator('#chTom').selectOption('Am');
  await expect(cartao(page, 'C').locator('i')).toHaveText('bIII');
  await page.reload();
  await abrirLetra(page);
  await page.locator('#chBtn').click();
  await expect(page.locator('#chTom')).toHaveValue('Am');
  await page.getByRole('button', { name: 'Ver a cifra em graus' }).click();
  await expect(page.locator('.cxTom [data-a=original]')).toHaveText('Tom Am');
  await expect(page.locator('.cxFolha .cxA').first()).toContainText('bVII7');

  /* com a cifra em outro tom, o que se guarda continua sendo o original */
  await page.getByRole('button', { name: 'Subir meio tom' }).click();
  await page.locator('#chBtn').click();
  await expect(page.locator('#chTom')).toHaveValue('Bbm');
  await page.locator('#chTom').selectOption('Fm');
  expect(await guardado(page)).toBe('Em');
  await page.getByRole('button', { name: 'Voltar ao automático' }).click();
  await expect(page.locator('#chTom')).toHaveValue('Db');
  expect(await guardado(page)).toBeNull();
});

test('cifra em graus: não muda com o tom, o diagrama é o do acorde e editar o {key} corrige o tom', async ({ page }) => {
  await abrirLetra(page);
  await page.locator('#chBtn').click();
  await page.getByRole('button', { name: 'Ver a cifra em graus' }).click();
  const linha = page.locator('.cxFolha .cxA').first(), botao = page.getByRole('button', { name: 'Graus', exact: true });
  await expect(botao).toHaveAttribute('aria-pressed', 'true');
  await expect(linha.locator('[data-ac]')).toHaveText(['I', 'V7']);
  await page.getByRole('button', { name: 'Subir meio tom' }).click();
  await expect(linha.locator('[data-ac]')).toHaveText(['I', 'V7']);
  await linha.locator('[data-ac]').nth(1).click();
  await expect(page.locator('#apNome')).toHaveText('Ab7');
  await page.keyboard.press('Escape');
  await botao.click();
  await expect(linha.locator('[data-ac]')).toHaveText(['Db', 'Ab7']);
  await botao.click();

  await page.locator('#chBtn').click();
  await page.locator('#chTom').selectOption('Bbm');
  await page.locator('#chX').click();
  await page.locator('.cxPainel [data-a=editar]').click();
  await page.getByLabel('Texto da cifra').fill('{key: G}\n[C]Abro a [G7]janela\n');
  await expect(page.locator('.cxTom [data-a=original]')).toHaveText('Tom G');
  await page.locator('.cxPainel [data-a=editar]').click();
  await expect(linha.locator('[data-ac]')).toHaveText(['IV', 'I7']);
  expect(await guardado(page)).toBeNull();
});

test('PDF sem acordes: avisa e continua servindo para consulta', async ({ page }) => {
  await page.locator('#pdfInput').setInputFiles({ name: 'Carta.pdf', mimeType: 'application/pdf', buffer: pdfDeTexto(['Uma carta comum', 'sem nenhum acorde', 'so texto corrido']) });
  await expect(page.locator('#pdfName')).toHaveText('Carta');
  await page.locator('#chBtn').click();
  await expect(page.locator('#chDe')).toContainText('Não encontrei acordes', { timeout: 30_000 });
  await expect(page.locator('.chLista')).toHaveCount(0);
  await page.locator('#chTom').selectOption('F');
  await expect(res(page).locator('.chCampo b').first()).toHaveText('F7M');
});

test.describe('celular', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  test('o campo e a cifra em graus cabem na largura da tela', async ({ page }) => {
    await abrirLetra(page);
    await page.locator('#ferBtn').tap();
    await page.locator('#chBtn').tap();
    /* a letra do aparelho pode ser mais larga que a daqui: no GitHub é, e o cartão estourava */
    for (const [t, letra] of [['F#', ''], ['G#m', ''], ['F#', 'Verdana, DejaVu Sans'], ['G#m', 'Verdana, DejaVu Sans']]) {
      await page.evaluate(l => { document.body.style.fontFamily = l; document.getElementById('campo').style.fontFamily = l; document.getElementById('campo').style.letterSpacing = l ? '.04em' : ''; }, letra);
      await page.locator('#chTom').selectOption(t);
      expect(await page.evaluate(() => [...document.querySelectorAll('#chRolar, .chCampo button')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent))).toEqual([]);
    }
    await page.getByRole('button', { name: 'Ver a cifra em graus' }).tap();
    await expect(page.locator('.cxPainel')).toBeVisible();
    for (const b of await page.locator('.cxBar button:visible').all()) await expect(b).toBeInViewport({ ratio: 1 });
  });
});
