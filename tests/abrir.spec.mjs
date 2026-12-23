// Abrir cifras: boas-vindas, cifra de exemplo, arquivo PDF, pasta de cifras e busca na lista.
import { test, expect, VOLTOU, enviarPasta, PDF, MP3 } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const arq = async (name, url, mimeType) => ({ name, mimeType, buffer: await readFile(url) });

test('primeiro acesso: boas-vindas abre a cifra de exemplo com o áudio', async ({ page }) => {
  await page.goto('/');
  const wl = page.locator('#welcome');
  await expect(wl).toBeVisible();
  await page.locator('#wDemo').click();
  await expect(wl).toBeHidden();
  await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await expect(page.locator('#tabFile')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#fTitle')).toHaveText('Chorinho de Boas-Vindas');
  expect(await page.evaluate(() => localStorage.getItem('ce_welcome'))).toBe('1');
  /* a tela de boas-vindas não volta */
  await page.reload();
  await expect(page.locator('.app')).toBeVisible();
  await expect(wl).toBeHidden();
});

test('"Não tenho Premium" deixa o YouTube como aba padrão', async ({ page }) => {
  await page.goto('/');
  await page.locator('#wPremN').click();
  await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('#tabYt')).toHaveAttribute('aria-selected', 'true');
});

test.describe('quem já usa o app', () => {
  test.use({ storage: VOLTOU });

  test('abas de música na ordem certa', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[role=tab]')).toHaveText(['YouTube', 'Spotify', 'Áudio', 'Link Spotify']);
    /* uma linha só, também com a coluna da música na largura mínima */
    for (const w of [420, 280]) {
      await page.evaluate(w => document.querySelector('.app').style.setProperty('--mw', w + 'px'), w);
      expect(await page.locator('[role=tab]').evaluateAll(b => { const c = b[0].parentElement.getBoundingClientRect(); return b.every(x => { const r = x.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right && Math.abs(r.top - b[0].getBoundingClientRect().top) < 1; }); })).toBe(true);
    }
  });

  test('abre um arquivo PDF: páginas, título, zoom', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#welcome')).toBeHidden();
    await page.locator('#pdfInput').setInputFiles(await arq('Carinhoso - Pixinguinha.pdf', PDF, 'application/pdf'));
    await expect(page.locator('#pdfName')).toHaveText('Carinhoso - Pixinguinha');
    await expect(page.locator('#pdfbar')).toBeVisible();
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
    await expect(page.locator('#pgN')).toHaveText(/^\d+$/);
    const zoom = async () => parseInt(await page.locator('#zoomPct').inputValue());
    const z0 = await zoom();
    await page.locator('#zoomIn').click();
    await expect.poll(zoom).toBeGreaterThan(z0);
    const z1 = await zoom();
    await page.locator('#zoomOut').click();
    await expect.poll(zoom).toBeLessThan(z1);
    await page.locator('#zoomPct').fill('150%');
    await page.locator('#zoomPct').press('Enter');
    await expect(page.locator('#zoomPct')).toHaveValue('150%');
  });

  test('cifra de exemplo pelo menu "Abrir PDF ou pasta"', async ({ page }) => {
    await page.goto('/');
    await page.locator('#pickBtn').click();
    await expect(page.locator('#pickMenu')).toBeVisible();
    await page.locator('#pickDemo').click();
    await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas');
  });

  test('pasta de cifras: lista, busca sem acento e abre a cifra com o áudio do mesmo nome', async ({ page }) => {
    await page.goto('/');
    await enviarPasta(page, 'dirInput', [
      ['Cifras/Choro/Chorinho de Boas-Vindas.pdf', PDF, 'application/pdf'],
      ['Cifras/Choro/Chorinho de Boas-Vindas.mp3', MP3, 'audio/mpeg'],
      ['Cifras/Samba/Coração em Desalinho.pdf', PDF, 'application/pdf'],
      ['Cifras/Samba/Espelho - João Nogueira.pdf', PDF, 'application/pdf']
    ]);

    await expect(page.locator('#side')).toBeVisible();
    await expect(page.locator('#dirName')).toHaveText('Cifras · 3 cifras');
    const tree = page.locator('#tree button.f');
    await expect(tree).toHaveCount(3);
    /* subpastas começam fechadas */
    await expect(tree.filter({ visible: true })).toHaveCount(0);
    await page.locator('#tree summary', { hasText: 'Choro' }).click();
    await expect(tree.filter({ visible: true })).toHaveCount(1);

    /* busca: sem acento, sem maiúsculas, palavras em qualquer ordem, pasta conta */
    await page.locator('#treeFilter').fill('joao espelho');
    await expect(tree.filter({ visible: true })).toHaveCount(1);
    await expect(tree.filter({ visible: true })).toContainText('Espelho');
    await page.locator('#treeFilter').fill('coracao samba');
    await expect(tree.filter({ visible: true })).toHaveText(/Coração em Desalinho/);
    await page.locator('#treeFilter').fill('xyz');
    await expect(page.locator('#tree')).toContainText('Nenhuma cifra com “xyz”');
    await page.locator('#treeFilter').press('Escape');
    await expect(page.locator('#treeFilter')).toHaveValue('');
    await page.locator('#tree summary', { hasText: 'Choro' }).click();

    /* abrir a cifra traz o MP3 do mesmo nome para a aba Áudio */
    await tree.filter({ hasText: 'Chorinho' }).click();
    await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas');
    await expect(page.locator('#fTitle')).toHaveText('Chorinho de Boas-Vindas');
  });
});
