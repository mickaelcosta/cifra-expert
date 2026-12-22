// Barreiras de segurança: PDF aberto sem eval (CVE-2024-4367 do pdf.js), política de conteúdo (CSP) e hash dos scripts de CDN.
import { test, expect, VOLTOU, abrirExemplo } from './fixtures.mjs';

test.use({ storage: VOLTOU });

test('o PDF é aberto sem eval, e os scripts de CDN levam o hash', async ({ page }) => {
  /* anota as opções que o app passa ao pdf.js */
  await page.addInitScript(() => {
    let lib;
    Object.defineProperty(window, 'pdfjsLib', { configurable: true, get: () => lib, set: v => {
      lib = new Proxy(v, { get: (o, k) => k === 'getDocument' ? op => { (window.__pdfOp ||= []).push(op.isEvalSupported); return o.getDocument(op); } : o[k] });
    } });
  });
  await page.goto('/');
  await abrirExemplo(page);
  expect(await page.evaluate(() => window.__pdfOp)).toEqual([false]);
  expect(await page.evaluate(() => document.querySelector('script[src*="pdf.min.js"]').integrity)).toMatch(/^sha512-/);
});

test('a política de conteúdo barra eval e script escrito dentro da página', async ({ page }) => {
  await page.goto('/');
  const r = await page.evaluate(async () => {
    const d = document.createElement('div');
    d.innerHTML = '<img src="data:,x" onerror="window.__injetado = 1">';
    document.body.append(d);
    const s = document.createElement('script'); s.textContent = 'window.__injetado = 2'; document.body.append(s);
    await new Promise(ok => setTimeout(ok, 300));
    let evalRodou = true; try { new Function('return 1')(); } catch { evalRodou = false; }
    return { injetado: window.__injetado ?? null, evalRodou };
  });
  expect(r).toEqual({ injetado: null, evalRodou: false });
});
