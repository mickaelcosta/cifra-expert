// App instalável (PWA): manifesto, ícones, service worker, abrir sem internet e receber a versão nova.
// Aqui o service worker fica ligado (nos outros testes ele é bloqueado, ver playwright.config.mjs). As rotas
// falsas ficam no contexto, e não na página, porque só elas pegam também o que o service worker busca.
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { PDF } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const pdfBuild = name => require.resolve('pdfjs-dist/build/' + name);
const js = body => ({ status: 200, contentType: 'text/javascript', body });

const test = base.extend({
  serviceWorkers: 'allow',
  page: async ({ context, page }, use) => {
    const [pdfJs, pdfWorker] = await Promise.all([readFile(pdfBuild('pdf.min.js'), 'utf8'), readFile(pdfBuild('pdf.worker.min.js'), 'utf8')]);
    await context.route(u => !/^http:\/\/localhost[:/]/.test(u.href), route => {
      const url = route.request().url();
      /* o cdnjs de verdade manda Access-Control-Allow-Origin: o service worker guarda o pdf.js pedindo em modo CORS */
      const cors = { 'access-control-allow-origin': '*' };
      if (url.includes('/pdf.js/3.11.174/pdf.min.js')) return route.fulfill({ ...js(pdfJs), headers: cors });
      if (url.includes('/pdf.js/3.11.174/pdf.worker.min.js')) return route.fulfill({ ...js(pdfWorker), headers: cors });
      if (url.startsWith('https://fonts.')) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      return route.abort();
    });
    await page.addInitScript(() => localStorage.setItem('ce_welcome', '1'));
    await use(page);
  }
});

/* espera o service worker controlar a página e ter guardado o app (página, app.js e o pdf.js) */
async function esperarGuardado(page) {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  /* expect.poll, e não waitForFunction: com função async ele não repete até dar certo, e o teste ficava sem internet
     antes de todos os arquivos estarem guardados. Confere todos os js e css: sem um módulo o app não inicia. */
  await expect.poll(() => page.evaluate(async () => {
    const daqui = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.startsWith(location.origin) && /\.(js|css)$/.test(u));
    const faltam = [];
    for (const u of [new URL('./', location).href, new URL('js/app.js', location).href, ...daqui,
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js']) if (!await caches.match(u)) faltam.push(u);
    return faltam;
  }), { timeout: 15_000 }).toEqual([]);
}

test.describe('app instalável (PWA)', () => {
  test('tem manifesto com nome, ícones e tela cheia', async ({ page, request }) => {
    await page.goto('./');
    const href = await page.locator('link[rel=manifest]').getAttribute('href');
    const m = await (await request.get(href)).json();
    expect(m).toMatchObject({ name: 'Cifra Expert', display: 'standalone', start_url: './', scope: './' });
    const tamanhos = m.icons.filter(i => i.type === 'image/png').map(i => i.sizes + ' ' + i.purpose);
    expect(tamanhos).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
    /* cada ícone existe e tem o tamanho que o manifesto diz (o Chrome recusa instalar se não tiver) */
    const icones = [...m.icons.filter(i => i.type === 'image/png').map(i => [i.src, i.sizes]),
      [await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), '180x180']];
    for (const [src, sizes] of icones) {
      const real = await page.evaluate(src => new Promise((ok, no) => {
        const im = new Image(); im.onload = () => ok(im.naturalWidth + 'x' + im.naturalHeight); im.onerror = no; im.src = src;
      }), src);
      expect(real, src).toBe(sizes);
    }
  });

  test('abre sem internet e ainda abre um PDF do aparelho', async ({ page, context }) => {
    await page.goto('./');
    await esperarGuardado(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#dropDemo')).toBeVisible();
    await page.locator('#pdfInput').setInputFiles({ name: 'Cifra offline.pdf', mimeType: 'application/pdf', buffer: await readFile(PDF) });
    await expect(page.locator('#pdfName')).toHaveText('Cifra offline.pdf');
    await expect(page.locator('.sheet .pg canvas').first()).toBeVisible();
  });

  test('com internet, a versão publicada mais nova aparece já na primeira abertura', async ({ page, context }) => {
    await page.goto('./');
    await esperarGuardado(page);
    /* "publica" uma versão nova da página: o service worker não pode mostrar a guardada */
    const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
    await context.route(u => /^http:\/\/localhost:\d+\/(index\.html)?$/.test(u.href), route =>
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html.replace('<h1>Cifra Expert</h1>', '<h1>Cifra Expert</h1><b id="novaVersao">nova</b>') }));
    await page.reload();
    await expect(page.locator('#novaVersao')).toBeVisible();
    /* e a cópia guardada para usar sem internet passa a ser a nova */
    await expect.poll(() => page.evaluate(async () => (await (await caches.match(new URL('./', location).href)).text()).includes('novaVersao'))).toBe(true);
  });
});
