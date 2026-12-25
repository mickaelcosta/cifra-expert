// Tabs do Guitar Pro e MusicXML: entram na árvore junto com os PDFs, com ícone próprio, e abrem no centro
// desenhadas pelo alphaTab (js/tab.js), com faixas, som do próprio arquivo, zoom e memória por cifra.
import { test, expect, VOLTOU, enviarPasta, PDF, GP, MUSICXML } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

test.use({ storage: VOLTOU });

const abrirGp = async (page, name = 'Tab de Teste.gp') =>
  page.locator('#pdfInput').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: await readFile(GP) });
/* a tab terminou de ser desenhada (o alphaTab desenha em SVG) */
const desenhada = page => expect(page.locator('.tabsheet[data-pronto="1"] .tabarea svg').first()).toBeVisible({ timeout: 30_000 });

test('"Abrir arquivo" abre uma tab do Guitar Pro: desenho, faixas, som e árvore', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#pickBtn')).toHaveText('Abrir arquivo ou pasta');
  await abrirGp(page);
  await expect(page.locator('#pdfName')).toHaveText('Tab de Teste');
  await desenhada(page);
  await expect(page.locator('#tabbar')).toBeVisible();
  await expect(page.locator('#pdfbar')).toBeHidden();
  await expect(page.locator('#tabTitle')).toHaveText('Tab de Teste · Cifra Expert');
  await expect(page.locator('#tabTrack option')).toHaveText(['Cavaquinho', 'Baixo']);
  /* entra na árvore ("Enviadas pelo app") com o ícone de tab */
  const item = page.locator('#tree button.f', { hasText: 'Tab de Teste' });
  await expect(item).toHaveClass(/\btab\b/);
  await expect(item).toHaveClass(/\bon\b/);
  /* o som do próprio arquivo: o play libera quando o som carrega, e o tempo anda */
  await expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 30_000 });
  await page.locator('#tabPlay').click();
  await expect(page.locator('#tabPlay')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#tabTime')).toHaveText(/^0:0[1-9] \/ 0:\d\d$/, { timeout: 15_000 });
  /* tocando, a tab entra no modo estudo e o botão de tocar passa a ser o do menu flutuante */
  await expect(page.locator('html')).toHaveClass(/\bestudo\b/);
  await page.locator('#zPlay').click();
  await expect(page.locator('#tabPlay')).toHaveAttribute('aria-pressed', 'false');
});

test('a faixa e o zoom escolhidos voltam quando a tab é aberta de novo', async ({ page }) => {
  await page.goto('/');
  await abrirGp(page);
  await desenhada(page);
  await page.locator('#tabTrack').selectOption({ label: 'Baixo' });
  await page.locator('#tabZoomIn').click();
  await expect(page.locator('#tabZoomPct')).toHaveText('110%');
  await page.reload();
  await page.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
  await page.locator('#tree button.f', { hasText: 'Tab de Teste' }).click();
  await desenhada(page);
  await expect(page.locator('#tabTrack')).toHaveValue('1');
  await expect(page.locator('#tabZoomPct')).toHaveText('110%');
});

test('pasta com PDFs e tabs: ícones diferentes, busca e troca entre PDF e tab', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [
    ['Cifras/Choro/Carinhoso - Pixinguinha.pdf', PDF, 'application/pdf'],
    ['Cifras/Choro/Carinhoso - Pixinguinha.gp', GP, ''],
    ['Cifras/Estudos/Escala.musicxml', MUSICXML, ''],
    ['Cifras/Estudos/leia-me.txt', PDF, 'text/plain']
  ]);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 3 cifras');
  await page.locator('#treeFilter').fill('carinhoso');
  await expect(page.locator('#tree button.f')).toHaveCount(2);
  await expect(page.locator('#tree button.f.tab')).toHaveCount(1);
  await page.locator('#tree button.f.tab').click();
  await desenhada(page);
  /* do tab para o PDF: a barra da tab some e o PDF aparece */
  await page.locator('#tree button.f:not(.tab)').click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await expect(page.locator('#tabbar')).toBeHidden();
  await expect(page.locator('#pdfbar')).toBeVisible();
  await expect(page.locator('.tabsheet')).toHaveCount(0);
  /* MusicXML também abre */
  await page.locator('#treeFilter').fill('escala');
  await page.locator('#tree button.f.tab').click();
  await desenhada(page);
  await expect(page.locator('#tabTrack option')).toHaveText(['Flauta']);
  await expect(page.locator('#pdfbar')).toBeHidden();
});

test('tab solta na tela entra na árvore; excluir a tab aberta volta à tela inicial', async ({ page }) => {
  await page.goto('/');
  const b64 = (await readFile(GP)).toString('base64');
  await page.evaluate(b64 => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'Solta.gp5x.gp', { type: '' }));
    document.getElementById('drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  await desenhada(page);
  await page.locator('#tree button.f.tab').click({ button: 'right' });
  await page.locator('#fxExcluir').click();
  await expect(page.locator('#delConfirm')).toBeVisible();
  await expect(page.locator('#delName')).toHaveText('Solta.gp5x');
  await page.locator('#delOk').click();
  await expect(page.locator('#drop')).toContainText('Abra sua primeira cifra');
  await expect(page.locator('#tabbar')).toBeHidden();
  await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
});

test('arquivo que não é tab de verdade mostra um aviso claro', async ({ page }) => {
  await page.goto('/');
  await page.locator('#pdfInput').setInputFiles({ name: 'Estragada.gp5', mimeType: '', buffer: Buffer.from('isto não é guitar pro') });
  await expect(page.locator('#view')).toContainText('Não deu para abrir a tablatura');
  await expect(page.locator('#tabbar')).toBeHidden();
});
