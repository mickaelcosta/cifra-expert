// Mover uma cifra de pasta na árvore: arrastar com o mouse, segurar e arrastar com o dedo, e o menu "Mover para outra pasta…".
import { test, expect, VOLTOU, lixeira, enviarPasta, PDF } from './fixtures.mjs';

test.use({ storage: VOLTOU });
const pdf = p => [p, PDF, 'application/pdf'];
const TONS = [pdf('Cavaquinho/Tonalidade de A/Espelho.pdf'), pdf('Cavaquinho/Tonalidade de A/Alvorada.pdf'), pdf('Cavaquinho/Tonalidade de G/Carinhoso.pdf')];
const linha = (page, nome) => page.locator('#tree button.f', { hasText: nome });
const pasta = (page, nome) => page.locator('#tree details').filter({ has: page.locator(':scope > summary', { hasText: nome }) }).last();
const titulo = (page, nome) => page.locator('#tree summary', { hasText: nome });
const aviso = page => page.locator('#aviso, #status').filter({ hasText: /foi para|Já existe|guardada/ });
const chaves = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ce_pasta:')));

async function abrir(page, lista = TONS) {
  await page.goto('/');
  await enviarPasta(page, 'dirInput', lista);
  await expect(aviso(page)).toContainText('guardada');
}
const meio = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function pegarComMouse(page, de, ate) {
  await page.mouse.move(...await meio(de));
  await page.mouse.down();
  await page.mouse.move(...await meio(ate), { steps: 6 });
}

test('arrastar uma cifra para outra subpasta: muda na lista, não abre a cifra e continua lá ao recarregar', async ({ page }) => {
  await abrir(page);
  await titulo(page, 'Tonalidade de A').click();
  await pegarComMouse(page, linha(page, 'Espelho'), titulo(page, 'Tonalidade de G'));
  await expect(titulo(page, 'Tonalidade de G')).toHaveClass(/alvo/);
  await expect(page.locator('.mvFantasma')).toContainText('Mover para Tonalidade de G');
  await page.mouse.up();
  await expect(page.locator('.mvFantasma')).toHaveCount(0);
  await expect(aviso(page)).toContainText('“Espelho” foi para “Tonalidade de G”');
  await expect(pasta(page, 'Tonalidade de G').locator('button.f .nm')).toHaveText(['Carinhoso', 'Espelho']);
  await expect(pasta(page, 'Tonalidade de A').locator('button.f .nm')).toHaveText(['Alvorada']);
  await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');

  await page.reload();
  await expect(pasta(page, 'Tonalidade de G').locator('button.f .nm')).toHaveText(['Carinhoso', 'Espelho']);
  /* reenviar a pasta do computador não duplica nem desfaz a mudança */
  await enviarPasta(page, 'dirInput', TONS);
  await expect(aviso(page)).toContainText('guardada');
  await expect(page.locator('#tree button.f')).toHaveCount(3);
  await expect(pasta(page, 'Tonalidade de G').locator('button.f .nm')).toHaveText(['Carinhoso', 'Espelho']);
});

test('a cifra aberta continua aberta e marcada depois de movida', async ({ page }) => {
  await abrir(page);
  await titulo(page, 'Tonalidade de A').click();
  await linha(page, 'Espelho').click();
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  await pegarComMouse(page, linha(page, 'Espelho'), titulo(page, 'Tonalidade de G'));
  await page.mouse.up();
  await expect(pasta(page, 'Tonalidade de G').locator('button.f.on')).toContainText('Espelho');
  await expect(page.locator('#pdfName')).toHaveText('Espelho');
  await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
});

test('Esc cancela, soltar fora ou na mesma pasta não faz nada, e parar numa pasta fechada abre ela', async ({ page }) => {
  await abrir(page);
  await titulo(page, 'Tonalidade de A').click();
  await pegarComMouse(page, linha(page, 'Espelho'), titulo(page, 'Tonalidade de G'));
  await expect(pasta(page, 'Tonalidade de G')).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await expect(page.locator('.mvFantasma')).toHaveCount(0);
  await expect(pasta(page, 'Tonalidade de G')).not.toHaveAttribute('open', '');
  await page.mouse.up();
  await pegarComMouse(page, linha(page, 'Espelho'), linha(page, 'Alvorada'));
  await page.mouse.up();
  await pegarComMouse(page, linha(page, 'Espelho'), page.locator('#view'));
  await page.mouse.up();
  await expect(page.locator('.mvFantasma')).toHaveCount(0);
  expect(await chaves(page)).toEqual([]);
  await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
});

test('com outra cifra de mesmo nome na pasta de destino, avisa e não move', async ({ page }) => {
  await abrir(page, [pdf('Samba/A/Espelho.pdf'), pdf('Samba/G/Espelho.pdf')]);
  await titulo(page, /^A$/).click();
  await pegarComMouse(page, linha(page, 'Espelho').first(), titulo(page, /^G$/));
  await page.mouse.up();
  await expect(aviso(page)).toContainText('Já existe uma cifra “Espelho” em “G”');
  expect(await chaves(page)).toEqual([]);
});

test('menu do clique direito: escolhe a pasta numa lista, o tom continua à vista e dá para voltar à pasta original', async ({ page }) => {
  await abrir(page, [pdf('Cavaquinho/Tonalidade de A/Espelho.pdf'), pdf('Cavaquinho/Para o show/Carinhoso.pdf')]);
  await titulo(page, 'Tonalidade de A').click();
  await linha(page, 'Espelho').click({ button: 'right' });
  await page.locator('#fxMover').click();
  await expect(page.locator('#mvLista button')).toHaveText(['Cavaquinho', 'Para o show', 'Tonalidade de A (está aqui)']);
  await page.locator('#mvLista button', { hasText: 'Para o show' }).click();
  await expect(pasta(page, 'Para o show').locator('button.f')).toHaveCount(2);
  /* o tom só estava no nome da pasta de origem */
  await expect(linha(page, 'Espelho').locator('.tom')).toHaveText('A');
  /* a pasta de origem ficou vazia e sumiu da árvore, mas continua na lista de destinos */
  await expect(titulo(page, 'Tonalidade de A')).toHaveCount(0);
  await titulo(page, 'Para o show').click();
  await linha(page, 'Espelho').click({ button: 'right' });
  await page.locator('#fxMover').click();
  await page.locator('#mvLista button', { hasText: 'pasta original' }).click();
  await expect(pasta(page, 'Tonalidade de A').locator('button.f')).toHaveCount(1);
  expect(await chaves(page)).toEqual([]);
});

test('excluir a pasta não leva junto a cifra que foi movida para outra', async ({ page }) => {
  await abrir(page, [pdf('Samba/Espelho.pdf'), pdf('Samba/Alvorada.pdf')]);
  await enviarPasta(page, 'dirInput', [pdf('Choro/Carinhoso.pdf')]);
  await expect(aviso(page)).toContainText('Choro');
  await titulo(page, 'Samba').click();
  await pegarComMouse(page, linha(page, 'Espelho'), titulo(page, 'Choro'));
  await page.mouse.up();
  await expect(pasta(page, 'Choro').locator('button.f')).toHaveCount(2);
  await lixeira(page, page.locator('#tree button.fx[data-pasta="Samba"]'));
  await expect(page.locator('#delWhat')).toContainText('1 cifra sai');
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f .nm')).toHaveText(['Carinhoso', 'Espelho']);
  await page.reload();
  await expect(page.locator('#tree button.f .nm')).toHaveText(['Carinhoso', 'Espelho']);
});

test('cifra do Google Drive também muda de pasta; ocultar e mostrar não perde o lugar', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => new Promise((ok, no) => {
    const r = indexedDB.open('cifra-expert', 2);
    r.onerror = no;
    r.onsuccess = () => {
      const t = r.result.transaction('tree', 'readwrite');
      t.objectStore('tree').put({ k: 'cur', src: 'drive', folder: { id: 'p1', name: 'Cifras' }, at: Date.now(), jump: false, side: true, items: [['A', 'Espelho'], ['G', 'Carinhoso']].map(([p, n], i) => ({ path: `Cifras/${p}/${n}.pdf`, name: n + '.pdf', drive: 'd' + i })) });
      t.oncomplete = ok;
    };
  }));
  await page.reload();
  await titulo(page, /^A$/).click();
  await pegarComMouse(page, linha(page, 'Espelho'), titulo(page, /^G$/));
  await page.mouse.up();
  await expect(pasta(page, /^G$/).locator('button.f')).toHaveCount(2);
  await page.reload();
  await expect(pasta(page, /^G$/).locator('button.f')).toHaveCount(2);
  await titulo(page, /^G$/).click();
  await linha(page, 'Espelho').focus();
  await page.keyboard.press('Delete');
  await page.locator('#delOk').click();
  await expect(page.locator('#tree button.f')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#tree button.f')).toHaveCount(1);
  await page.locator('#treeHid button').click();
  await expect(pasta(page, /^G$/).locator('button.f')).toHaveCount(2);
});

test.describe('com o dedo', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  async function dedo(page) {
    const c = await page.context().newCDPSession(page);
    return (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  }

  test('segurar e arrastar move; segurar e soltar abre o menu; arrastar sem segurar não move', async ({ page }) => {
    await abrir(page);
    await titulo(page, 'Tonalidade de A').tap();
    const toque = await dedo(page), a = await meio(linha(page, 'Espelho')), g = await meio(titulo(page, 'Tonalidade de G'));
    await toque('touchStart', ...a);
    for (let i = 1; i <= 5; i++) await toque('touchMove', a[0], a[1] + (g[1] - a[1]) * i / 5);
    await toque('touchEnd');
    expect(await chaves(page)).toEqual([]);

    await toque('touchStart', ...a);
    await expect(linha(page, 'Espelho')).toHaveClass(/pega/);
    await toque('touchEnd');
    await expect(page.locator('#fxPop')).toBeVisible();
    await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
    await page.locator('#fxMover').tap();
    await page.locator('#mvDlg button', { hasText: 'Cancelar' }).tap();

    await toque('touchStart', ...a);
    await expect(linha(page, 'Espelho')).toHaveClass(/pega/);
    for (let i = 1; i <= 5; i++) await toque('touchMove', a[0] + (g[0] - a[0]) * i / 5, a[1] + (g[1] - a[1]) * i / 5);
    await expect(titulo(page, 'Tonalidade de G')).toHaveClass(/alvo/);
    await toque('touchEnd');
    await expect(pasta(page, 'Tonalidade de G').locator('button.f .nm')).toHaveText(['Carinhoso', 'Espelho']);
    await expect(page.locator('#fxPop')).toBeHidden();
  });
});
