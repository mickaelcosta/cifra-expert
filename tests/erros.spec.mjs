// Monitoramento de erros (Sentry, js/erros.js): desligado sem DSN; com DSN carrega o SDK do CDN e envia erros de
// JavaScript (até os de antes do SDK chegar) e as falhas tratadas pelo app, com a versão e sem dados de login.
// O SDK do CDN é trocado por um Sentry falso que guarda em window.__sentry o que seria enviado.
import { test, expect, VOLTOU } from './fixtures.mjs';

const CDN = 'https://browser.sentry-cdn.com/';
const DSN = 'https://chave@o1.ingest.sentry.io/1';

/* imita a API do Sentry usada pelo app (init, setTag, withScope, captureException) e roda o beforeSend dele */
const FAKE_SENTRY = `
(() => {
  const S = window.__sentry = { opcoes: null, tags: {}, eventos: [] };
  window.Sentry = {
    init(o) { S.opcoes = { ...o, beforeSend: undefined, beforeBreadcrumb: undefined }; S.beforeSend = o.beforeSend;
      addEventListener('error', e => Sentry.captureException(e.error));
      addEventListener('unhandledrejection', e => Sentry.captureException(e.reason)); },
    setTag(k, v) { S.tags[k] = v; },
    withScope(fn) { const sc = { tags: {}, ctx: {} }; S.escopo = sc; fn({ setTag: (k, v) => { sc.tags[k] = v; }, setContext: (k, v) => { sc.ctx[k] = v; } }); S.escopo = null; },
    captureException(e) {
      const sc = S.escopo || { tags: {}, ctx: {} };
      const ev = S.beforeSend({ exception: { values: [{ value: String(e && e.message || e) }] }, tags: sc.tags, contexts: sc.ctx, request: { url: location.href } });
      if (ev) S.eventos.push({ msg: ev.exception.values[0].value, onde: ev.tags.onde, detalhe: ev.contexts.detalhe, url: ev.request.url });
    }
  };
})();`;

/* o arquivo falso não bate com o hash (integrity) do arquivo verdadeiro: no teste o hash é ignorado */
async function sentryFalso(page, { atraso = 0 } = {}) {
  await page.addInitScript(() => Object.defineProperty(HTMLScriptElement.prototype, 'integrity', { set() {}, get: () => '' }));
  const pedidos = [];
  await page.route(u => u.href.startsWith(CDN), async route => {
    pedidos.push(route.request().url());
    if (atraso) await new Promise(r => setTimeout(r, atraso));
    route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SENTRY });
  });
  return pedidos;
}

test.describe('sem DSN', () => {
  test.use({ storage: VOLTOU });
  test('o SDK nem é baixado', async ({ page }) => {
    const pedidos = await sentryFalso(page);
    await page.goto('/');
    await expect(page.locator('#dropDemo')).toBeVisible();
    await page.waitForTimeout(500);
    expect(pedidos).toEqual([]);
    expect(await page.evaluate(() => !!window.Sentry)).toBe(false);
  });
});

test.describe('com DSN', () => {
  test.use({ storage: { ...VOLTOU, ce_sentry_dsn: DSN } });

  test('carrega o SDK com a versão e envia erro solto, até o que veio antes do SDK chegar', async ({ page }) => {
    const pedidos = await sentryFalso(page, { atraso: 800 });
    await page.goto('/');
    /* erro de JavaScript antes do Sentry carregar: fica na fila */
    await page.evaluate(() => setTimeout(() => { throw new Error('quebrou cedo'); }));
    await expect.poll(() => page.evaluate(() => window.__sentry?.opcoes?.dsn)).toBe('https://chave@o1.ingest.sentry.io/1');
    expect(pedidos[0]).toContain('/bundle.min.js');
    const o = await page.evaluate(() => window.__sentry.opcoes);
    expect(o.release).toBe('cifra-expert@local');
    expect(o.environment).toBe('local');
    expect(o.sendDefaultPii).toBe(false);
    await expect.poll(() => page.evaluate(() => window.__sentry.eventos.map(e => e.msg))).toContain('quebrou cedo');
    /* depois de carregado, quem recebe é o próprio Sentry */
    await page.evaluate(() => setTimeout(() => { throw new Error('quebrou depois'); }));
    await expect.poll(() => page.evaluate(() => window.__sentry.eventos.map(e => e.msg))).toContain('quebrou depois');
  });

  test('falha tratada pelo app vai com a etiqueta de onde aconteceu', async ({ page }) => {
    await sentryFalso(page);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => !!window.__sentry?.opcoes)).toBe(true);
    await page.locator('#pdfInput').setInputFiles({ name: 'Estragado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('isto não é um PDF') });
    await expect(page.locator('#view')).toContainText('Não deu para abrir o PDF');
    await expect.poll(() => page.evaluate(() => window.__sentry.eventos.find(e => e.onde === 'abrir-pdf'))).toBeTruthy();
    /* o nome do arquivo (dado da pessoa) não vai junto */
    expect(JSON.stringify(await page.evaluate(() => window.__sentry.eventos))).not.toContain('Estragado');
  });

  test('tira o código do login do endereço e para depois de 20 envios', async ({ page }) => {
    await sentryFalso(page);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => !!window.__sentry?.opcoes)).toBe(true);
    await page.evaluate(() => history.replaceState(null, '', '?code=SEGREDO123&x=1&provider_refresh_token=SEGREDO456'));
    for (let i = 0; i < 25; i++) await page.evaluate(i => setTimeout(() => { throw new Error('repetido ' + i); }), i);
    await expect.poll(() => page.evaluate(() => window.__sentry.eventos.length)).toBe(20);
    await page.waitForTimeout(300);
    const ev = await page.evaluate(() => window.__sentry.eventos);
    expect(ev.length).toBe(20);
    expect(ev[0].url).toContain('code=…');
    expect(ev[0].url).not.toContain('SEGREDO456'); /* token do Google que volta no login da nuvem */
    expect(JSON.stringify(ev)).not.toContain('SEGREDO123');
  });

  test('sem internet não avisa falhas tratadas', async ({ page, context }) => {
    await sentryFalso(page);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => !!window.__sentry?.opcoes)).toBe(true);
    await context.setOffline(true);
    await page.locator('#pdfInput').setInputFiles({ name: 'Estragado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('isto não é um PDF') });
    await expect(page.locator('#view')).toContainText('Não deu para abrir o PDF');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__sentry.eventos.filter(e => e.onde === 'abrir-pdf').length)).toBe(0);
    await context.setOffline(false);
  });
});
