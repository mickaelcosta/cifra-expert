// Excluir uma cifra da árvore: lixeira na linha, clique direito ou Delete, sempre com confirmação.
import { test, expect, VOLTOU, lixeira, enviarPasta, PDF, MP3 } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

async function enviar(page, nome) {
  await page.locator('#pdfInput').setInputFiles({ name: nome, mimeType: 'application/pdf', buffer: await readFile(PDF) });
  await expect(page.locator('#pdfName')).toHaveText(nome.replace(/\.pdf$/, ''));
}

test('cifra enviada pelo app: Cancelar não apaga; Excluir apaga de vez, com a memória dela', async ({ page }) => {
  await page.goto('/');
  await enviar(page, 'Espelho - João Nogueira.pdf');
  await enviar(page, 'Carinhoso - Pixinguinha.pdf');
  await page.evaluate(() => localStorage.setItem('ce_bpm:Carinhoso - Pixinguinha.pdf', '90'));
  const linha = page.locator('#tree li.fi', { hasText: 'Carinhoso' });

  await linha.hover();
  await lixeira(page, linha.locator('button.fx'));
  const d = page.locator('#delConfirm');
  await expect(d).toBeVisible();
  await expect(page.locator('#delName')).toHaveText('Carinhoso - Pixinguinha');
  await expect(page.locator('#delMemList')).toContainText('90 BPM');
  await expect(page.locator('#delMem')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await expect(page.locator('#tree button.f')).toHaveCount(2);

  await linha.hover();
  await lixeira(page, linha.locator('button.fx'));
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveText(['Espelho - João Nogueira']);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 1 cifra');
  expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Carinhoso - Pixinguinha.pdf'))).toBeNull();

  await page.reload();
  await expect(page.locator('#side')).toBeVisible();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await expect(page.locator('#tree button.f')).toHaveText(['Espelho - João Nogueira']);
});

test('excluir a cifra aberta fecha ela e volta para a tela inicial', async ({ page }) => {
  await page.goto('/');
  await enviar(page, 'Carinhoso - Pixinguinha.pdf');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await expect(page.locator('#pdfbar')).toBeVisible();
  await page.locator('#tree button.f', { hasText: 'Carinhoso' }).click({ button: 'right' });
  await page.locator('#fxExcluir').click();
  await page.locator('#delOk').click();
  await expect(page.locator('.sheet')).toHaveCount(0);
  await expect(page.locator('#drop')).toContainText('Abra sua primeira cifra');
  await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
  await expect(page.locator('#pdfbar')).toBeHidden();
  /* a tela inicial continua funcionando: a cifra de exemplo abre */
  await page.locator('#dropDemo').click();
  await expect(page.locator('#pdfName')).toHaveText('Chorinho de Boas-Vindas');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
});

test('excluir a cifra aberta enquanto a música toca para a música', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [
    ['Cifras/Chorinho de Boas-Vindas.pdf', PDF, 'application/pdf'],
    ['Cifras/Chorinho de Boas-Vindas.mp3', MP3, 'audio/mpeg']
  ]);
  await page.locator('#tree button.f', { hasText: 'Chorinho' }).click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await expect(page.locator('#fTitle')).toHaveText('Chorinho de Boas-Vindas');
  await page.locator('#tabFile').click();
  await page.evaluate(() => { const a = document.getElementById('audio'); a.muted = true; return a.play(); });
  await expect.poll(() => page.evaluate(() => !document.getElementById('audio').paused)).toBe(true);
  /* a música tocando abre o modo estudo, que esconde a lista: sai dele para chegar na cifra */
  await page.getByRole('button', { name: 'Sair do modo estudo' }).click();
  await page.locator('#tree button.f', { hasText: 'Chorinho' }).click({ button: 'right' });
  await page.locator('#fxExcluir').click();
  await page.locator('#delOk').click();
  await expect(page.locator('#drop')).toContainText('Abra sua primeira cifra');
  await expect.poll(() => page.evaluate(() => document.getElementById('audio').paused)).toBe(true);
});

test('excluir outra cifra deixa a aberta na tela', async ({ page }) => {
  await page.goto('/');
  await enviar(page, 'Espelho - João Nogueira.pdf');
  await enviar(page, 'Carinhoso - Pixinguinha.pdf');
  await page.locator('#tree button.f', { hasText: 'Espelho' }).click({ button: 'right' });
  await page.locator('#fxExcluir').click();
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveText(['Carinhoso - Pixinguinha']);
  await expect(page.locator('#pdfName')).toHaveText('Carinhoso - Pixinguinha');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
});

test('clique direito pergunta; sem marcar a caixa, a memória fica', async ({ page }) => {
  await page.goto('/');
  await enviar(page, 'Carinhoso - Pixinguinha.pdf');
  await page.evaluate(() => localStorage.setItem('ce_bpm:Carinhoso - Pixinguinha.pdf', '90'));
  await page.locator('#tree button.f', { hasText: 'Carinhoso' }).click({ button: 'right' });
  await page.locator('#fxExcluir').click();
  await expect(page.locator('#delConfirm')).toBeVisible();
  await page.locator('#delMem').uncheck();
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Carinhoso - Pixinguinha.pdf'))).toBe('90');
});

test('cifra de uma pasta enviada: exclui só ela, a pasta continua aberta e nada volta ao recarregar', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [
    ['Cavaquinho/Samba/Coração em Desalinho.pdf', PDF, 'application/pdf'],
    ['Cavaquinho/Samba/Espelho - João Nogueira.pdf', PDF, 'application/pdf']
  ]);
  await expect(page.locator('#aviso')).toContainText('guardada');
  await expect(page.locator('#dirName')).toHaveText('Cifras · 2 cifras');
  await page.locator('#tree summary', { hasText: 'Samba' }).click();
  await page.locator('#tree button.f', { hasText: 'Espelho' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('#delWhat')).toContainText('O arquivo original, na sua pasta, continua lá');
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveText(['Coração em Desalinho']);
  await expect(page.locator('#tree button.f')).toBeVisible();
  await page.reload();
  await expect(page.locator('#tree button.f')).toHaveText(['Coração em Desalinho']);
});

test('cifra do Google Drive só sai da lista, continua oculta ao recarregar e "Mostrar" traz de volta', async ({ page }) => {
  await page.goto('/');
  /* a lista do Drive guardada no navegador, como fica depois de escolher a pasta */
  await page.evaluate(() => new Promise((ok, no) => {
    const r = indexedDB.open('cifra-expert', 2);
    r.onerror = no;
    r.onsuccess = () => {
      const t = r.result.transaction('tree', 'readwrite');
      t.objectStore('tree').put({ k: 'cur', src: 'drive', folder: { id: 'p1', name: 'Cifras' }, at: Date.now(), jump: false, side: true, items: ['Coração em Desalinho', 'Espelho - João Nogueira'].map((n, i) => ({ path: 'Cifras/Samba/' + n + '.pdf', name: n + '.pdf', drive: 'd' + i })) });
      t.oncomplete = ok;
    };
  }));
  await page.reload();
  await expect(page.locator('#dirName')).toHaveText('Cifras · 2 cifras');
  await page.locator('#tree summary', { hasText: 'Samba' }).click();
  await page.locator('#tree button.f', { hasText: 'Espelho' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('#delConfirm')).toBeVisible();
  await expect(page.locator('#delWhat')).toContainText('continua no seu Google Drive');
  await expect(page.locator('#delOk')).toHaveText('Tirar da lista');
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveText(['Coração em Desalinho']);
  await expect(page.locator('#treeHid')).toContainText('1 cifra oculta');

  await page.reload();
  await expect(page.locator('#dirName')).toHaveText('Cifras · 1 cifra');
  await page.locator('#treeHid button').click();
  await expect(page.locator('#treeHid')).toBeHidden();
  await expect(page.locator('#tree button.f')).toHaveCount(2);
  expect(await page.evaluate(() => localStorage.getItem('ce_ocultas'))).toBeNull();
});
