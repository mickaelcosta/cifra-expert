// Cifra arrastada para "Solte aqui o PDF da cifra" (ou aberta por "Abrir PDF"): entra na árvore e continua lá.
import { test, expect, VOLTOU, PDF } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

/* solta um PDF na área de soltar, como o navegador faz ao arrastar um arquivo */
async function soltar(page, nome) {
  const b64 = (await readFile(PDF)).toString('base64');
  await page.evaluate(([nome, b64]) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], nome, { type: 'application/pdf' }));
    document.getElementById('drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [nome, b64]);
}

test('PDF solto na tela aparece na árvore e continua lá depois de recarregar', async ({ page }) => {
  await page.goto('/');
  await soltar(page, 'Carinhoso - Pixinguinha.pdf');
  await expect(page.locator('#pdfName')).toHaveText('Carinhoso - Pixinguinha.pdf');
  await expect(page.locator('#side')).toBeVisible();
  const item = page.locator('#tree button.f', { hasText: 'Carinhoso - Pixinguinha' });
  await expect(item).toBeVisible();
  await expect(item).toHaveClass(/\bon\b/);
  await expect(page.locator('#tree summary')).toHaveText('Enviadas pelo app');

  await page.reload();
  await expect(page.locator('#side')).toBeVisible();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await expect(page.locator('#tree button.f', { hasText: 'Carinhoso - Pixinguinha' })).toBeVisible();
  await page.locator('#tree button.f', { hasText: 'Carinhoso - Pixinguinha' }).click();
  await expect(page.locator('#pdfName')).toHaveText('Carinhoso - Pixinguinha.pdf');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
});

test('"Abrir PDF" também põe a cifra na árvore, e a mesma cifra não aparece duas vezes', async ({ page }) => {
  await page.goto('/');
  const buffer = await readFile(PDF);
  await page.locator('#pdfInput').setInputFiles({ name: 'Espelho - João Nogueira.pdf', mimeType: 'application/pdf', buffer });
  await soltar(page, 'Carinhoso - Pixinguinha.pdf');
  await soltar(page, 'Espelho - João Nogueira.pdf');
  await expect(page.locator('#tree button.f')).toHaveText(['Carinhoso - Pixinguinha', 'Espelho - João Nogueira']);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 2 cifras');
  await page.reload();
  await expect(page.locator('#side')).toBeVisible();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await expect(page.locator('#tree button.f')).toHaveText(['Carinhoso - Pixinguinha', 'Espelho - João Nogueira']);
});
