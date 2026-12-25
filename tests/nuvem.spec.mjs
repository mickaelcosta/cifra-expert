// Conta e nuvem (js/nuvem.js): login, migração do que já estava no navegador, outro aparelho recebe, apagar chega
// aos outros e sair não apaga nada. O Supabase é falso (banco e arquivos em memória neste processo de teste).
import { test, expect, VOLTOU, lixeira, PDF, MP3, enviarPasta, prepararPagina } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const SUPA = 'https://teste.supabase.co';
const CFG = { ce_supa: JSON.stringify({ url: SUPA, key: 'chave-publica' }) };
const USER = { id: '11111111-2222-3333-4444-555555555555', email: 'mickael@teste.com' };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

/* Supabase falso: Auth (login devolve a sessão no #), PostgREST da tabela `dados` e o bucket `cifras` */
function supabaseFalso() {
  const sb = { dados: new Map(), arquivos: new Map(), otp: [], relogio: Date.parse('2026-12-17T12:00:00Z') };
  sb.rota = async route => {
    const q = route.request(), u = new URL(q.url()), p = u.pathname, m = q.method();
    const resp = (o = {}) => route.fulfill({ status: 200, ...o, headers: { ...CORS, ...o.headers } });
    if (m === 'OPTIONS') return resp({ status: 204 });
    if (p === '/auth/v1/authorize') return route.fulfill({ status: 302, headers: { location: u.searchParams.get('redirect_to') + '#access_token=A1&refresh_token=R1&expires_in=3600&token_type=bearer' } });
    if (p === '/auth/v1/user') return resp({ json: USER });
    if (p === '/auth/v1/otp') { sb.otp.push({ ...q.postDataJSON(), redirect: u.searchParams.get('redirect_to') }); return resp({ json: {} }); }
    if (p === '/auth/v1/logout') return resp({ status: 204 });
    if (p === '/auth/v1/token') return resp({ json: { access_token: 'A2', refresh_token: 'R2', expires_in: 3600, user: USER } });
    if (q.headers().authorization?.startsWith('Bearer A') !== true) return resp({ status: 401, json: {} });
    if (p === '/rest/v1/dados' && m === 'GET') {
      const gt = u.searchParams.get('atualizado')?.replace(/^gt\./, '');
      const linhas = [...sb.dados].map(([chave, v]) => ({ chave, ...v })).filter(l => !gt || l.atualizado > gt).sort((a, b) => a.atualizado < b.atualizado ? -1 : 1);
      return resp({ json: linhas.slice(+u.searchParams.get('offset') || 0, (+u.searchParams.get('offset') || 0) + (+u.searchParams.get('limit') || 1e9)) });
    }
    if (p === '/rest/v1/dados' && m === 'POST') {
      for (const l of q.postDataJSON()) {
        if (l.user_id !== USER.id) return resp({ status: 403, json: {} });
        sb.dados.set(l.chave, { valor: l.valor, atualizado: new Date(sb.relogio += 1000).toISOString() });
      }
      return resp({ status: 201 });
    }
    /* apagar a conta: como no esquema.sql, recusa enquanto houver arquivo */
    if (p === '/rest/v1/rpc/apagar_conta') {
      if (sb.semFuncao) return resp({ status: 404, json: {} });
      if (sb.arquivos.size) return resp({ status: 400, json: { code: 'P0001' } });
      sb.dados.clear(); sb.apagada = true;
      return resp({ status: 204 });
    }
    if (p === '/storage/v1/object/list/cifras') return resp({ json: [...sb.arquivos.keys()].filter(k => k.startsWith(q.postDataJSON().prefix + '/')).slice(0, 1).map(k => ({ name: k.split('/')[1] })) });
    if (p === '/storage/v1/object/cifras' && m === 'DELETE') { for (const k of q.postDataJSON().prefixes) sb.arquivos.delete(k); return resp({ json: [] }); }
    const arq = p.match(/^\/storage\/v1\/object\/(?:authenticated\/)?cifras\/(.+)$/)?.[1];
    if (arq) {
      if (!arq.startsWith(USER.id + '/')) return resp({ status: 403, json: {} });
      if (m === 'POST') { sb.arquivos.set(arq, q.postDataBuffer()); return resp({ json: { Key: 'cifras/' + arq } }); }
      if (m === 'DELETE') { sb.arquivos.delete(arq); return resp({ json: {} }); }
      return sb.arquivos.has(arq) ? resp({ body: sb.arquivos.get(arq), contentType: 'application/pdf' }) : resp({ status: 404, json: {} });
    }
    return resp({ status: 404, json: {} });
  };
  return sb;
}

async function enviar(page, nome) {
  await page.locator('#pdfInput').setInputFiles({ name: nome, mimeType: 'application/pdf', buffer: await readFile(PDF) });
  await expect(page.locator('#pdfName')).toHaveText(nome.replace(/\.pdf$/, ''));
}
/* outro aparelho: outro contexto do navegador (localStorage e IndexedDB próprios), já com a conta conectada */
async function outroAparelho(browser, sb, extra = {}) {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  const sessao = { ce_conta: JSON.stringify({ a: 'A1', r: 'R1', x: Date.now() + 3600e3, email: USER.email, id: USER.id }) };
  await prepararPagina(page, { storage: { ...VOLTOU, ...CFG, ...sessao, ...extra } });
  await page.route(u => u.href.startsWith(SUPA), sb.rota);
  return page;
}

test('sem entrar, o botão mostra "Entrar" e nada vai para a nuvem', async ({ page }) => {
  const pedidos = [];
  page.on('request', r => { if (r.url().includes('supabase.co')) pedidos.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('#contaBtn')).toHaveText('Entrar');
  await page.evaluate(() => localStorage.setItem('ce_bpm:X.pdf', '90'));
  await page.reload();
  await expect(page.locator('#contaBtn')).toHaveText('Entrar');
  expect(pedidos).toEqual([]);
});

test.describe('com a nuvem', () => {
  test.use({ storage: { ...VOLTOU, ...CFG } });

  test('entrar com Google leva o que já estava no navegador; outro aparelho recebe; apagar chega lá; sair não apaga nada', async ({ page, browser }) => {
    const sb = supabaseFalso();
    await page.route(u => u.href.startsWith(SUPA), sb.rota);
    await page.goto('/');
    /* antes de entrar: uma cifra enviada e um BPM guardado, só neste navegador */
    await enviar(page, 'Carinhoso - Pixinguinha.pdf');
    await page.evaluate(() => localStorage.setItem('ce_bpm:Carinhoso - Pixinguinha.pdf', '92'));
    await expect(page.locator('#contaBtn')).toHaveText('Entrar');

    await page.locator('#contaBtn').click();
    await expect(page.locator('#conta')).toBeVisible();
    await page.locator('#contaGoogle').click();
    await expect(page.locator('#contaBtn')).toHaveText('Nuvem');
    await expect(page).toHaveURL(/\/$/); /* o token não fica no endereço */
    await expect.poll(() => sb.dados.get('up:Carinhoso - Pixinguinha.pdf')?.valor ?? null).not.toBeNull();
    await expect.poll(() => sb.dados.get('ce_bpm:Carinhoso - Pixinguinha.pdf')?.valor).toBe('92');
    expect(sb.arquivos.size).toBe(1);
    /* a árvore volta depois do login (página trocada), com a cifra enviada */
    await expect(page.locator('#tree button.f', { hasText: 'Carinhoso' })).toHaveCount(1);

    /* o outro aparelho recebe a cifra e a memória dela */
    const b = await outroAparelho(browser, sb);
    await b.goto('/');
    await expect(b.locator('#tree button.f', { hasText: 'Carinhoso' })).toHaveCount(1);
    expect(await b.evaluate(() => localStorage.getItem('ce_bpm:Carinhoso - Pixinguinha.pdf'))).not.toBeNull();
    await b.locator('#sideBtn').click();
    await b.locator('#tree summary', { hasText: 'Enviadas pelo app' }).click();
    await b.locator('#tree button.f', { hasText: 'Carinhoso' }).click();
    await expect(b.locator('.sheet .pg canvas').first()).toBeVisible();

    /* apagada no outro aparelho: some da nuvem e, ao sincronizar, daqui também */
    await b.locator('#tree button.f', { hasText: 'Carinhoso' }).click({ button: 'right' });
    await b.locator('#fxExcluir').click();
    await b.locator('#delOk').click();
    await expect.poll(() => sb.dados.get('up:Carinhoso - Pixinguinha.pdf')?.valor, { timeout: 10_000 }).toBeNull();
    expect(sb.arquivos.size).toBe(0);
    await page.locator('#contaBtn').click();
    await page.locator('#contaSync').click();
    await expect(page.locator('#tree button.f', { hasText: 'Carinhoso' })).toHaveCount(0);
    await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
    /* "também esquecer o que o app guardou dela" vem marcado para cifra enviada: a memória some nos dois */
    expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Carinhoso - Pixinguinha.pdf'))).toBeNull();
    await page.evaluate(() => localStorage.setItem('ce_bpm:Espelho.pdf', '70'));

    /* sair: a conta sai, o que está no aparelho fica */
    await page.locator('#contaSair').click();
    await expect(page.locator('#contaBtn')).toHaveText('Entrar');
    expect(await page.evaluate(() => localStorage.getItem('ce_conta'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('ce_bpm:Espelho.pdf'))).toBe('70');
    await b.context().close();
  });

  test('anotações: aparecem no outro aparelho com a cifra aberta, e as feitas nos dois ao mesmo tempo ficam', async ({ browser }) => {
    const sb = supabaseFalso(), nome = 'Espelho.pdf', K = 'ce_anot:' + nome;
    const a = await outroAparelho(browser, sb), b = await outroAparelho(browser, sb);
    for (const p of [a, b]) { await p.goto('/'); await enviar(p, nome); await expect(p.locator('.sheet .pg canvas').first()).toBeVisible(); await p.locator('#anotBtn').click(); }
    const riscar = async (p, fy) => {
      const r = await p.locator('.pg').first().boundingBox();
      await p.mouse.move(r.x + 100, r.y + r.height * fy); await p.mouse.down(); await p.mouse.move(r.x + 220, r.y + r.height * fy, { steps: 4 }); await p.mouse.up();
    };
    const sinc = p => p.evaluate(() => document.getElementById('contaSync').click());
    const naNuvem = () => JSON.parse(sb.dados.get(K)?.valor || '{"v":[]}').v.length;
    await riscar(a, 0.1);
    await expect.poll(naNuvem, { timeout: 10_000 }).toBe(1);
    await sinc(b);
    await expect(b.locator('.anots .an-c')).toHaveCount(1); /* sem reabrir a cifra */
    /* os dois mexem sem um saber do outro: b apaga o traço que veio de a, a faz outro, b faz um terceiro */
    await a.context().setOffline(true);
    await riscar(a, 0.2);
    await b.locator('#anLimpa').click(); await riscar(b, 0.3);
    await expect.poll(() => sb.dados.get(K).valor, { timeout: 10_000 }).toContain('"x":["');
    await expect.poll(naNuvem).toBe(1);
    await a.context().setOffline(false);
    await expect.poll(naNuvem, { timeout: 15_000 }).toBe(2);
    await expect(a.locator('.anots .an-c')).toHaveCount(2);
    await sinc(b);
    await expect(b.locator('.anots .an-c')).toHaveCount(2);
    await a.context().close(); await b.context().close();
  });

  test('entrar por e-mail manda o link para voltar a este endereço', async ({ page }) => {
    const sb = supabaseFalso();
    await page.route(u => u.href.startsWith(SUPA), sb.rota);
    await page.goto('/');
    await page.locator('#contaBtn').click();
    await page.locator('#contaEmailIn').fill('errado');
    await page.locator('#contaEmailIn').press('Enter');
    await expect(page.locator('#contaMsg')).toHaveText('Digite um e-mail válido.');
    await page.locator('#contaEmailIn').fill(USER.email);
    await page.getByRole('button', { name: 'Receber link' }).click();
    await expect(page.locator('#contaMsg')).toContainText('Abra o e-mail enviado para ' + USER.email);
    expect(sb.otp).toEqual([{ email: USER.email, create_user: true, redirect: new URL('/', page.url()).href }]);
    /* a volta pelo link do e-mail é igual à do Google: a sessão vem no # */
    await page.goto('about:blank');
    await page.goto('/#access_token=A1&refresh_token=R1&expires_in=3600&token_type=bearer&type=magiclink');
    await expect(page.locator('#contaBtn')).toHaveText('Nuvem');
    await page.locator('#contaBtn').click();
    await expect(page.locator('#contaEmail')).toHaveText(USER.email);
    await expect(page.locator('#contaEstado')).toContainText('Tudo guardado na nuvem');
  });

  test('link com a sessão de uma conta que não foi pedida aqui: pergunta antes, e cancelar não envia nada', async ({ page }) => {
    const sb = supabaseFalso(), link = '/#access_token=A1&refresh_token=R1&expires_in=3600&token_type=bearer';
    await page.route(u => u.href.startsWith(SUPA), sb.rota);
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('ce_bpm:X.pdf', '70'));
    await page.goto('about:blank');
    await page.goto(link);
    await expect(page.locator('#contaPedeEmail')).toHaveText(USER.email);
    await expect(page).toHaveURL(/\/$/);
    await page.locator('#contaPede').getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('#aviso')).toContainText('Nada foi enviado');
    await expect(page.locator('#contaBtn')).toHaveText('Entrar');
    expect(await page.evaluate(() => localStorage.getItem('ce_conta'))).toBeNull();
    expect(sb.dados.size).toBe(0);
    /* quem reconhece a conta (ex.: abriu o link do e-mail em outro navegador) entra normalmente */
    await page.goto('about:blank');
    await page.goto(link);
    await page.locator('#contaPedeOk').click();
    await expect(page.locator('#contaBtn')).toHaveText('Nuvem');
    await expect.poll(() => sb.dados.get('ce_bpm:X.pdf')?.valor).toBe('70');
  });

  test('correção da cifra em texto feita em outro aparelho aparece com o painel aberto, e o que se escreve depois não a apaga', async ({ browser }) => {
    const sb = supabaseFalso(), a = await outroAparelho(browser, sb);
    await a.goto('/'); await enviar(a, 'X.pdf');
    await a.locator('#txtBtn').click();
    await expect(a.locator('.cxPainel [data-a=editar]')).toBeEnabled({ timeout: 30_000 });
    await expect.poll(() => a.evaluate(() => localStorage.getItem('ce_nuvem_fila'))).toBeNull();
    sb.dados.set('ce_texto:X.pdf', { valor: '{title: Do tablet}\n[Am]oi', atualizado: new Date(sb.relogio += 60000).toISOString() });
    await a.evaluate(() => dispatchEvent(new Event('online')));
    await expect(a.locator('.cxFolha h2')).toHaveText('Do tablet');
    await a.locator('.cxPainel [data-a=editar]').click();
    await expect(a.getByLabel('Texto da cifra')).toHaveValue('{title: Do tablet}\n[Am]oi');
    await a.context().close();
  });

  test('apagar conta: pergunta, apaga arquivos e dados da nuvem, sai e deixa as cifras no aparelho', async ({ browser }) => {
    const sb = supabaseFalso();
    const p = await outroAparelho(browser, sb);
    await p.goto('/');
    await enviar(p, 'Um.pdf'); await enviar(p, 'Dois.pdf');
    await expect.poll(() => sb.arquivos.size).toBe(2);
    await p.locator('#contaBtn').click();

    /* cancelar não faz nada */
    await p.locator('#contaApagar').click();
    await p.locator('#contaApagaPede button', { hasText: 'Cancelar' }).click();
    expect(sb.arquivos.size).toBe(2);

    /* o servidor sem a função (esquema.sql antigo): avisa e não apaga nada */
    sb.semFuncao = true;
    await p.locator('#contaApagar').click();
    await p.locator('#contaApagaOk').click();
    await expect(p.locator('#contaMsg')).toContainText('Não deu para apagar');
    expect(sb.arquivos.size).toBe(2);
    await expect(p.locator('#contaBtn')).toHaveText('Nuvem');

    sb.semFuncao = false;
    await p.locator('#contaApagar').click();
    await p.locator('#contaApagaOk').click();
    await expect(p.locator('#contaBtn')).toHaveText('Entrar');
    expect(sb.apagada).toBe(true);
    expect(sb.arquivos.size).toBe(0);
    await expect(p.locator('#tree button.f')).toHaveCount(2);
    await p.context().close();
  });

  test('sessão recusada pelo Supabase: sai da conta e avisa, sem apagar nada', async ({ browser }) => {
    const sb = supabaseFalso();
    const b = await outroAparelho(browser, sb, { ce_conta: JSON.stringify({ a: 'velho', r: 'R0', x: 0, email: USER.email, id: USER.id }), 'ce_bpm:X.pdf': '70' });
    await b.route(SUPA + '/auth/v1/token**', r => r.fulfill({ status: 400, headers: CORS, json: { error: 'invalid_grant' } }));
    await b.goto('/');
    await expect(b.locator('#contaBtn')).toHaveText('Entrar');
    await expect(b.locator('#aviso')).toContainText('Sua sessão na nuvem terminou');
    /* sair não é um erro: o botão não pode ficar com a borda vermelha de "não deu para guardar" */
    await expect(b.locator('#contaBtn')).not.toHaveClass(/erro/);
    expect(await b.evaluate(() => localStorage.getItem('ce_bpm:X.pdf'))).toBe('70');
    await b.context().close();
  });

  const PASTA = [
    ['Cavaquinho/G/Espelho.pdf', PDF, 'application/pdf'],
    ['Cavaquinho/C/Coração em Desalinho.pdf', PDF, 'application/pdf'],
    ['Cavaquinho/C/Coração em Desalinho.mp3', MP3, 'audio/mpeg']
  ];
  const cifras = p => p.locator('#tree button.f');

  test('pasta enviada vai para a conta com as subpastas (sem os MP3); outro aparelho recebe, e excluir a pasta lá tira daqui', async ({ browser }) => {
    const sb = supabaseFalso();
    const a = await outroAparelho(browser, sb), b = await outroAparelho(browser, sb);
    await a.goto('/');
    await enviarPasta(a, 'dirInput', PASTA);
    await expect.poll(() => [...sb.dados.keys()].filter(k => k.startsWith('up:')).sort()).toEqual(['up:Cavaquinho/C/Coração em Desalinho.pdf', 'up:Cavaquinho/G/Espelho.pdf']);
    expect(sb.arquivos.size).toBe(2);
    await expect.poll(() => a.evaluate(() => localStorage.getItem('ce_nuvem_fila'))).toBeNull();

    /* reenviar a mesma pasta não sobe tudo de novo: só a cifra nova */
    const envios = [];
    a.on('request', r => { if (r.method() === 'POST' && r.url().includes('/storage/')) envios.push(r.url()); });
    await enviarPasta(a, 'dirInput', [...PASTA, ['Cavaquinho/G/Nova.pdf', PDF, 'application/pdf']]);
    await expect.poll(() => sb.dados.has('up:Cavaquinho/G/Nova.pdf')).toBe(true);
    expect(envios).toHaveLength(1);

    await b.goto('/');
    await expect(cifras(b)).toHaveCount(3);
    await b.locator('#sideBtn').click();
    await b.locator('#tree summary', { hasText: /^G$/ }).click();
    await cifras(b).filter({ hasText: 'Espelho' }).click();
    await expect(b.locator('#pdfName')).toHaveText('Espelho');
    await expect(b.locator('.sheet .pg canvas').first()).toBeVisible();

    await lixeira(b, b.locator('#tree button.fx[data-pasta="Cavaquinho"]'));
    await expect(b.locator('#delWhat')).toContainText('3 cifras');
    await b.locator('#delOk').click();
    await expect(cifras(b)).toHaveCount(0);
    await expect(b.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
    await expect.poll(() => sb.arquivos.size, { timeout: 10_000 }).toBe(0);
    await a.locator('#contaBtn').click();
    await a.locator('#contaSync').click();
    await expect(cifras(a)).toHaveCount(0);
    await a.context().close(); await b.context().close();
  });

  test('cifra movida de pasta em um aparelho aparece na pasta nova no outro, sem subir o arquivo de novo', async ({ browser }) => {
    const sb = supabaseFalso();
    const a = await outroAparelho(browser, sb), b = await outroAparelho(browser, sb);
    await a.goto('/');
    await enviarPasta(a, 'dirInput', PASTA);
    await expect.poll(() => a.evaluate(() => localStorage.getItem('ce_nuvem_fila'))).toBeNull();
    await expect.poll(() => sb.arquivos.size).toBe(2);
    await b.goto('/');
    await expect(cifras(b)).toHaveCount(2);

    const envios = [];
    a.on('request', r => { if (r.method() === 'POST' && r.url().includes('/storage/')) envios.push(r.url()); });
    await a.locator('#tree summary', { hasText: /^G$/ }).click();
    await cifras(a).filter({ hasText: 'Espelho' }).click({ button: 'right' });
    await a.locator('#fxMover').click();
    await a.locator('#mvLista button', { hasText: /^C$/ }).click();
    await expect.poll(() => sb.dados.get('ce_pasta:Cavaquinho/G/Espelho.pdf')?.valor).toBe('Cavaquinho/C');
    expect(envios).toHaveLength(0);

    await b.locator('#contaBtn').click();
    await b.locator('#contaSync').click();
    await expect(b.locator('#tree summary', { hasText: /^G$/ })).toHaveCount(0);
    await expect(cifras(b)).toHaveCount(2);
    await a.context().close(); await b.context().close();
  });

  test('download interrompido no meio: na próxima vez o app busca as cifras que faltaram', async ({ browser }) => {
    const sb = supabaseFalso();
    const a = await outroAparelho(browser, sb), b = await outroAparelho(browser, sb);
    await a.goto('/');
    await enviarPasta(a, 'dirInput', PASTA);
    await expect.poll(() => sb.arquivos.size).toBe(2);
    await expect.poll(() => a.evaluate(() => localStorage.getItem('ce_nuvem_fila'))).toBeNull();
    let falhar = true;
    await b.route(SUPA + '/storage/**', r => falhar && r.request().method() === 'GET' ? r.fulfill({ status: 500, headers: CORS, json: {} }) : r.fallback());
    await b.goto('/');
    await expect(b.locator('#contaBtn')).toHaveClass(/erro/);
    await expect(cifras(b)).toHaveCount(0);
    falhar = false;
    await b.reload();
    await expect(cifras(b)).toHaveCount(2);
    await a.context().close(); await b.context().close();
  });

  test('um arquivo que a nuvem recusa não segura os outros', async ({ browser }) => {
    const sb = supabaseFalso();
    const a = await outroAparelho(browser, sb);
    let recusado = '';
    await a.route(SUPA + '/storage/**', r => {
      if (r.request().method() !== 'POST') return r.fallback();
      recusado ||= r.request().url();
      return r.request().url() === recusado ? r.fulfill({ status: 400, headers: CORS, json: {} }) : r.fallback();
    });
    await a.goto('/');
    await enviarPasta(a, 'dirInput', PASTA);
    await expect(a.locator('#contaBtn')).toHaveClass(/erro/);
    expect(sb.arquivos.size).toBe(1);
    expect(await a.evaluate(() => JSON.parse(localStorage.getItem('ce_nuvem_fila')).length)).toBe(1);
    await a.context().close();
  });
});
