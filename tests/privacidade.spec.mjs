// Páginas de privacidade, termos e Sobre, o aceite dos termos (js/termos.js) e as métricas de uso (js/metricas.js).
import { test, expect, VOLTOU, abrirExemplo, esperarCompassos, GP } from './fixtures.mjs';

const SUPA = 'https://teste.supabase.co';
const CFG = { ce_supa: JSON.stringify({ url: SUPA, key: 'chave-publica' }) };
const PAGINAS = ['sobre.html', 'privacidade.html', 'termos.html'];

/* guarda o que o app manda para a função `contar` */
async function ouvirMetricas(page) {
  const lista = [], cab = [];
  await page.route(SUPA + '/rest/v1/rpc/contar', route => {
    if (route.request().method() === 'POST') { const b = route.request().postDataJSON(); lista.push(b.p_evento + ':' + b.p_detalhe); cab.push(route.request().headers()); }
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
  });
  return { lista, cab };
}

test.describe('páginas', () => {
  for (const p of PAGINAS) test(p + ': abre, tem contato, links que existem e cabe no celular', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/' + p);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('footer a')).toHaveAttribute('href', 'https://github.com/mickaelcosta/cifra-expert/issues');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const href of await page.locator('a').evaluateAll(as => [...new Set(as.map(a => a.getAttribute('href')).filter(h => !/^(https:|mailto:)/.test(h)))]))
      expect((await page.request.get('/' + href)).status(), href).toBe(200);
  });

  test('a política tem o que as regras do YouTube, do Google e do Spotify exigem', async ({ page }) => {
    await page.goto('/privacidade.html');
    for (const u of ['https://policies.google.com/privacy', 'https://security.google.com/settings/security/permissions', 'https://developers.google.com/terms/api-services-user-data-policy'])
      await expect(page.locator(`a[href="${u}"]`).first()).toBeVisible();
    await expect(page.locator('main')).toContainText('Serviços de API do YouTube');
    await expect(page.locator('main')).toContainText('cookies');
    await page.goto('/termos.html');
    await expect(page.locator('a[href="https://www.youtube.com/t/terms"]')).toBeVisible();
    await expect(page.locator('main')).toContainText('terceiro beneficiário');
  });
});

test.describe('links e aceite no app', () => {
  test.describe('primeira visita', () => {
    test.use({ avisoTermos: true });
    test('as boas-vindas dizem que usar é concordar; fechar guarda o aceite e o aviso não aparece', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#welcome .wTermos a')).toHaveCount(2);
      await expect(page.locator('#termosAviso')).toBeHidden();
      await page.locator('#wClose').click();
      await expect.poll(() => page.evaluate(() => localStorage.getItem('ce_termos'))).toBeTruthy();
      await page.reload();
      await expect(page.locator('#dropFile')).toBeVisible();
      await expect(page.locator('#termosAviso')).toBeHidden();
    });
  });
  test.describe('quem já usava', () => {
    test.use({ avisoTermos: true, storage: VOLTOU });
    test('vê o aviso uma vez', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#termosAviso')).toBeVisible();
      await page.locator('#termosOk').click();
      await expect(page.locator('#termosAviso')).toBeHidden();
      await page.reload();
      await expect(page.locator('#dropFile')).toBeVisible();
      await expect(page.locator('#termosAviso')).toBeHidden();
    });
  });
  test.describe('com cifra aberta', () => {
    test.use({ storage: VOLTOU });
    test('os links estão na tela inicial e no menu de abrir', async ({ page }) => {
      await page.goto('/');
      for (const p of PAGINAS) await expect(page.locator(`#drop .legal a[href="${p}"]`)).toBeVisible();
      await abrirExemplo(page);
      /* a música do exemplo liga o modo estudo, que esconde o cabeçalho */
      await expect(page.locator('html.estudo')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await page.locator('#pickBtn').click();
      for (const p of PAGINAS) await expect(page.locator(`#pickMenu .legal a[href="${p}"]`)).toBeVisible();
    });
  });
});

test.describe('métricas', () => {
  test.use({ storage: { ...VOLTOU, ...CFG, ce_conta: JSON.stringify({ a: 'segredo', r: 'R', x: Date.now() + 9e6, email: 'a@b.com', id: 'u1' }) } });

  test('conta abertura (uma por dia), cifra, música e Roteiro, sem nome de nada nem a sessão da conta', async ({ page }) => {
    const { lista, cab } = await ouvirMetricas(page);
    await page.goto('/');
    await expect.poll(() => lista).toHaveLength(1);
    expect(lista[0]).toMatch(/^app:(computador|tablet)$/);
    await abrirExemplo(page);
    await expect.poll(() => lista).toContain('cifra:exemplo');
    await expect.poll(() => lista, { timeout: 20_000 }).toContain('musica:file');
    /* sai do modo estudo, que recolhe os botões */
    await page.keyboard.press('Escape');
    await esperarCompassos(page);
    /* duas vezes na mesma cifra: conta uma */
    for (let i = 0; i < 3; i++) await page.locator('#roteiro').click();
    await page.locator('#pdfInput').setInputFiles({ name: 'Segredo.gp', mimeType: 'application/octet-stream', buffer: await (await import('node:fs/promises')).readFile(GP) });
    await expect.poll(() => lista).toContain('cifra:tab');
    expect(lista.filter(x => x === 'roteiro:partitura')).toHaveLength(1);
    for (const h of cab) expect(h.authorization).toBeUndefined();
    const antes = lista.length;
    await page.reload();
    await expect(page.locator('#dropFile')).toBeVisible();
    await page.waitForTimeout(500);
    expect(lista).toHaveLength(antes);
  });

  test('desligar na página de privacidade para a contagem; ligar volta', async ({ page }) => {
    const { lista } = await ouvirMetricas(page);
    await page.goto('/privacidade.html');
    await expect(page.locator('#metEstado')).toContainText('ligada');
    await page.locator('#metBtn').click();
    await expect(page.locator('#metEstado')).toContainText('desligada');
    await page.goto('/');
    await abrirExemplo(page);
    await page.waitForTimeout(500);
    expect(lista).toEqual([]);
    await page.goto('/privacidade.html');
    await page.locator('#metBtn').click();
    await page.goto('/');
    await expect.poll(() => lista).toHaveLength(1);
  });

  test.describe('antes de ver os termos', () => {
    test.use({ avisoTermos: true });
    test('nada é contado até tocar em Entendi', async ({ page }) => {
      const { lista } = await ouvirMetricas(page);
      await page.goto('/');
      await expect(page.locator('#termosAviso')).toBeVisible();
      await page.waitForTimeout(500);
      expect(lista).toEqual([]);
      await page.locator('#termosOk').click();
      await expect.poll(() => lista).toHaveLength(1);
    });
  });
});

test('no localhost, sem outro projeto configurado, nada é contado', async ({ page }) => {
  const pedidos = [];
  page.on('request', r => { if (r.url().includes('supabase.co')) pedidos.push(r.url()); });
  await page.goto('/');
  await page.locator('#wClose').click();
  await page.waitForTimeout(500);
  expect(pedidos).toEqual([]);
});
