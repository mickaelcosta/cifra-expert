// Pastas de cifras enviadas ("Pasta de cifras…" ou arrastar): ficam guardadas no navegador, sem precisar de conta.
import { test, expect, VOLTOU, lixeira, enviarPasta, PDF, MP3 } from './fixtures.mjs';

test.use({ storage: VOLTOU });
const pdf = p => [p, PDF, 'application/pdf'];
const cifras = page => page.locator('#tree button.f');
const pasta = (page, nome) => page.locator('#tree > ul > li > details', { has: page.locator(`button.fx[data-pasta="${nome}"]`) });
/* o app grava no IndexedDB depois de mostrar a pasta: o aviso diz que terminou */
const guardada = page => expect(page.locator('#aviso, #status').filter({ hasText: 'guardada' })).toBeVisible();

test('a pasta continua na árvore ao recarregar, com subpastas e o MP3 de mesmo nome', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [pdf('Samba/G/Espelho.pdf'), pdf('Samba/Chorinho de Boas-Vindas.pdf'), ['Samba/Chorinho de Boas-Vindas.mp3', MP3, 'audio/mpeg'], pdf('Samba/._lixo.pdf')]);
  await guardada(page);
  await page.reload();
  await expect(page.locator('#side')).toBeVisible();
  await expect(cifras(page)).toHaveCount(2);
  await cifras(page).filter({ hasText: 'Chorinho' }).click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await expect(page.locator('#fTitle')).toHaveText('Chorinho de Boas-Vindas');
});

test('duas pastas ficam juntas; excluir uma pergunta antes e não mexe na outra', async ({ page }) => {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', [pdf('Samba/Espelho.pdf')]);
  await guardada(page);
  await enviarPasta(page, 'dirInput', [pdf('Choro/Carinhoso.pdf'), pdf('Choro/Lamentos.pdf')]);
  await expect(page.locator('#dirName')).toHaveText('Cifras · 3 cifras');
  await expect(pasta(page, 'Choro')).toHaveAttribute('open', '');
  await expect(page.locator('#aviso, #status').filter({ hasText: 'Choro' })).toBeVisible();

  await lixeira(page, page.locator('#tree button.fx[data-pasta="Choro"]'));
  await expect(page.locator('#delConfirmT')).toHaveText('Excluir esta pasta?');
  await page.keyboard.press('Escape');
  await expect(cifras(page)).toHaveCount(3);
  await lixeira(page, page.locator('#tree button.fx[data-pasta="Choro"]'));
  await page.locator('#delOk').click();
  await expect(cifras(page)).toHaveText(['Espelho']);
  await page.reload();
  await expect(cifras(page)).toHaveText(['Espelho']);
});

test('sem espaço para guardar, a pasta abre mesmo assim e o app avisa', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; });
  await enviarPasta(page, 'dirInput', [pdf('Samba/Espelho.pdf')]);
  await expect(page.locator('#aviso')).toContainText('Não deu para guardar a pasta');
  await cifras(page).filter({ hasText: 'Espelho' }).click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
});
