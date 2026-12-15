// Excluir uma cifra da árvore: lixeira na linha, clique direito ou Delete, sempre com confirmação.
import { test, expect, VOLTOU, enviarPasta, PDF } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

async function enviar(page, nome) {
  await page.locator('#pdfInput').setInputFiles({ name: nome, mimeType: 'application/pdf', buffer: await readFile(PDF) });
  await expect(page.locator('#pdfName')).toHaveText(nome);
}

test('cifra enviada pelo app: Cancelar não apaga; Excluir apaga de vez, com a memória dela', async ({ page }) => {
  await page.goto('/');
  await enviar(page, 'Espelho - João Nogueira.pdf');
  await enviar(page, 'Carinhoso - Pixinguinha.pdf');
  await page.evaluate(() => localStorage.setItem('ce_bpm:Carinhoso - Pixinguinha.pdf', '90'));
  const linha = page.locator('#tree li.fi', { hasText: 'Carinhoso' });

  await linha.hover();
  await linha.locator('button.fx').click();
  const d = page.locator('#delConfirm');
  await expect(d).toBeVisible();
  await expect(page.locator('#delName')).toHaveText('Carinhoso - Pixinguinha');
  await expect(page.locator('#delMemList')).toContainText('90 BPM');
  await expect(page.locator('#delMem')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await expect(page.locator('#tree button.f')).toHaveCount(2);

  await linha.hover();
  await linha.locator('button.fx').click();
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveText(['Espelho - João Nogueira']);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 1 cifra');
  expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Carinhoso - Pixinguinha.pdf'))).toBeNull();

  await page.reload();
  await expect(page.locator('#side')).toBeVisible();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await expect(page.locator('#tree button.f')).toHaveText(['Espelho - João Nogueira']);
});

test('clique direito pergunta; sem marcar a caixa, a memória fica', async ({ page }) => {
  await page.goto('/');
  await enviar(page, 'Carinhoso - Pixinguinha.pdf');
  await page.evaluate(() => localStorage.setItem('ce_bpm:Carinhoso - Pixinguinha.pdf', '90'));
  await page.locator('#tree button.f', { hasText: 'Carinhoso' }).click({ button: 'right' });
  await expect(page.locator('#delConfirm')).toBeVisible();
  await page.locator('#delMem').uncheck();
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Carinhoso - Pixinguinha.pdf'))).toBe('90');
});

test('cifra da pasta do aparelho só sai da lista, continua oculta ao reabrir a pasta e "Mostrar" traz de volta', async ({ page }) => {
  await page.goto('/');
  const pasta = [
    ['Cifras/Samba/Coração em Desalinho.pdf', PDF, 'application/pdf'],
    ['Cifras/Samba/Espelho - João Nogueira.pdf', PDF, 'application/pdf']
  ];
  await enviarPasta(page, 'dirInput', pasta);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 2 cifras');
  await page.locator('#tree summary', { hasText: 'Samba' }).click();
  const espelho = page.locator('#tree button.f', { hasText: 'Espelho' });
  await espelho.focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('#delConfirm')).toBeVisible();
  await expect(page.locator('#delWhat')).toContainText('continua na sua pasta');
  await expect(page.locator('#delOk')).toHaveText('Tirar da lista');
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveText(['Coração em Desalinho']);
  await expect(page.locator('#treeHid')).toContainText('1 cifra oculta');

  await page.reload();
  await enviarPasta(page, 'dirInput', pasta);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 1 cifra');
  await page.locator('#treeHid button').click();
  await expect(page.locator('#treeHid')).toBeHidden();
  await expect(page.locator('#tree button.f')).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.getItem('ce_ocultas'))).toBeNull();
});
