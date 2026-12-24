// Erros achados no teste geral do app (dezembro de 2026): cada teste falhava antes da correção.
import { test, expect, VOLTOU, PDF, MP3, GP, FAKE_SP, enviarPasta, pdfDeTexto, abrirExemplo, audio } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const pdf = await readFile(PDF), mp3 = await readFile(MP3), gp = await readFile(GP);
const LETRA = pdfDeTexto(['Titulo da Cancao', 'C G Am', 'Primeira linha da letra cantada', 'F G C', 'Segunda linha da letra cantada', 'C G Am', 'Terceira linha da letra cantada', 'F G C', 'Quarta linha da letra cantada', 'Quinta linha da letra cantada']);
const abrir = (page, name, buffer = pdf) => page.locator('#pdfInput').setInputFiles({ name, mimeType: 'application/pdf', buffer });
const abrirTab = page => page.locator('#pdfInput').setInputFiles({ name: 'x.gp', mimeType: '', buffer: gp });
const musicas = (page, ...nomes) => enviarPasta(page, 'fDir', nomes.map(n => ['Musicas/' + n, MP3, 'audio/mpeg']));
const memoria = (page, nome) => page.evaluate(n => JSON.parse(localStorage.getItem('ce_cifra:' + n) || '{}'), nome);
const tocarYt = page => page.evaluate(() => window.__ytPlayers.at(-1).playVideo());
/* nenhum erro solto na página durante o teste */
const erros = page => { const l = []; page.on('pageerror', e => l.push(e.message)); return l; };

test.describe('sem Premium', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'nao', ce_tab: 'yt' } });

  test('convite: enviar o PDF da música que está tocando abre a cifra', async ({ page }) => {
    await page.goto('/');
    await musicas(page, 'Musica Um.mp3');
    await page.locator('#aList button').click();
    await page.locator('#upInput').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf });
    await expect(page.locator('#pdfName')).toHaveText('Musica Um');
    await expect(page.locator('.pg canvas').first()).toBeVisible();
  });

  test('convite com uma tab aberta: a tab fecha', async ({ page }) => {
    await page.goto('/');
    await abrirTab(page);
    await expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 20_000 });
    await musicas(page, 'Musica Um.mp3');
    await page.locator('#aList button').click();
    await expect(page.locator('#upBtn')).toBeVisible();
    await expect(page.locator('#tabbar')).toBeHidden();
  });

  test('convite com um PDF aberto: as barras da cifra anterior somem', async ({ page }) => {
    const e = erros(page);
    await page.goto('/');
    await abrirExemplo(page);
    await musicas(page, 'Musica Um.mp3');
    await page.evaluate(() => document.querySelector('#aList button').click());
    await expect(page.locator('#upBtn')).toBeVisible();
    await expect(page.locator('#pdfbar')).toBeHidden();
    await expect(page.locator('#toggles')).toBeHidden();
    await page.evaluate(() => { for (const id of ['zoomIn', 'fitBtn', 'rotBtn', 'roteiro', 'markBtn']) document.getElementById(id).click(); });
    expect(e).toEqual([]);
  });

  test('PDF estragado depois de uma cifra boa: as barras da anterior somem e a música não vai para ela', async ({ page }) => {
    await page.goto('/');
    await abrir(page, 'Boa.pdf');
    await expect(page.locator('.pg canvas').first()).toBeVisible();
    await abrir(page, 'Ruim.pdf', Buffer.from('nao sou pdf'));
    await expect(page.locator('#view')).toContainText('Não deu para abrir o PDF');
    await expect(page.locator('#pdfbar')).toBeHidden();
    await tocarYt(page);
    await page.waitForTimeout(6500);
    expect((await memoria(page, 'Boa.pdf')).yt).toBeUndefined();
  });

  test('busca antiga que chega depois não troca a música da cifra nova', async ({ page }) => {
    await page.route('https://www.googleapis.com/youtube/v3/search**', async r => {
      const q = new URL(r.request().url()).searchParams.get('q'), lenta = /Lenta/.test(q);
      await new Promise(k => setTimeout(k, lenta ? 2000 : 50));
      await r.fulfill({ json: { items: [{ id: { videoId: lenta ? 'LENTALENTA1' : 'RAPIDARAPI1' }, snippet: { title: q, channelTitle: 'c', thumbnails: {} } }] } }).catch(() => {});
    });
    await page.goto('/');
    await abrir(page, 'Musica Lenta.pdf');
    await expect(page.locator('#yInfo')).toContainText('Musica Lenta');
    await abrir(page, 'Musica Rapida.pdf');
    await expect(page.locator('#yLogo')).toHaveAttribute('href', /RAPIDARAPI1/);
    await page.waitForTimeout(2500);
    await expect(page.locator('#yLogo')).toHaveAttribute('href', /RAPIDARAPI1/);
  });

  test('música que já tocava antes não vira a música da cifra nova', async ({ page }) => {
    let vazio = false;
    await page.route('https://www.googleapis.com/youtube/v3/search**', r => vazio ? r.fulfill({ json: { items: [] } }) : r.fallback());
    await page.goto('/');
    await abrir(page, 'Musica Um.pdf');
    await expect(page.locator('#yInfo')).toContainText('Encontrado');
    await tocarYt(page);
    await page.waitForTimeout(1500);
    vazio = true;
    await abrir(page, 'Musica Dois.pdf');
    await page.waitForTimeout(7000);
    expect(await memoria(page, 'Musica Dois.pdf')).toEqual({});
    /* pausar e tocar de novo com ela aberta é escolha da pessoa: aí sim fica guardada */
    await page.evaluate(() => window.__ytPlayers.at(-1).pauseVideo());
    await page.waitForTimeout(600);
    await tocarYt(page);
    await expect.poll(async () => Object.keys(await memoria(page, 'Musica Dois.pdf')).length, { timeout: 12_000 }).toBeGreaterThan(0);
  });

  test('o zoom guardado de uma cifra não passa para a próxima', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ce_cifra:A.pdf', JSON.stringify({ zoom: 200 })));
    await page.goto('/');
    await abrir(page, 'A.pdf');
    await expect(page.locator('#zoomPct')).toHaveValue('200%');
    await abrir(page, 'C.pdf');
    await expect(page.locator('#pdfName')).toHaveText('C');
    await expect(page.locator('#zoomPct')).not.toHaveValue('200%');
  });

  test('trecho A–B que vai até o fim do MP3 repete', async ({ page }) => {
    await page.goto('/');
    await page.locator('#fInput').setInputFiles({ name: 'm.mp3', mimeType: 'audio/mpeg', buffer: mp3 });
    await expect(page.locator('#fDur')).toHaveText('1:38');
    await audio.irPara(page, 94);
    await page.locator('#lpA').click();
    await audio.irPara(page, 97);
    await page.locator('#lpB').click();
    for (let i = 0; i < 8; i++) await page.locator('#lpAj .nud[data-d="500"]').click();
    await audio.irPara(page, 96);
    await page.locator('#fPlay').click();
    await page.waitForTimeout(4000);
    expect(await audio.tocando(page)).toBe(true);
    expect(await audio.tempo(page)).toBeLessThan(98);
  });

  test('o MP3 da pasta da cifra termina: a lista de músicas de antes não continua', async ({ page }) => {
    await page.goto('/');
    await musicas(page, '01 - Musica Um.mp3', '02 - Musica Dois.mp3');
    await enviarPasta(page, 'dirInput', [['C/Espelho.pdf', PDF, 'application/pdf'], ['C/Espelho.mp3', MP3, 'audio/mpeg']]);
    await page.locator('#aList button').first().click();
    await page.locator('#tree button.f', { hasText: 'Espelho' }).click();
    await expect(page.locator('#fTitle')).toHaveText('Espelho');
    await audio.irPara(page, 97);
    await audio.tocar(page);
    await page.waitForTimeout(3000);
    await expect(page.locator('#fTitle')).toHaveText('Espelho');
    await expect(page.locator('#pdfName')).toHaveText('Espelho');
  });

  test('Roteiro da letra com todas as linhas ignoradas não quebra a rolagem', async ({ page }) => {
    const e = erros(page);
    await page.goto('/');
    await abrir(page, 'L.pdf', LETRA);
    await expect(page.locator('#yInfo')).toContainText('Encontrado');
    await tocarYt(page);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__ytPlayers.at(-1).pauseVideo());
    await page.evaluate(() => document.getElementById('zExit').click());
    await page.locator('#roteiro').click();
    const n = await page.locator('.lnum').count();
    for (let i = 0; i < n; i++) {
      await page.locator('.lnum').nth(i).dispatchEvent('click');
      await page.locator('.pop input[data-k=ignore]').check();
      await page.locator('.pop [data-a=close]').click();
    }
    await page.waitForTimeout(600);
    expect(e).toEqual([]);
    await expect(page.locator('#syncInfo')).toContainText('Todas as linhas estão ignoradas');
  });

  test('afinador aberto por cima de uma tab: o espaço escolhe a corda, não toca a tab', async ({ page, context }) => {
    await context.grantPermissions(['microphone']);
    await page.goto('/');
    await abrirTab(page);
    await expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 20_000 });
    await page.locator('#afBtn').click();
    await page.locator('#afCordas button').first().focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#afCordas button').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tabPlay')).toHaveAttribute('aria-pressed', 'false');
  });

  test('soltar vários PDFs guarda todos e abre o primeiro', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(b => {
      const dt = new DataTransfer();
      for (const n of ['Um.pdf', 'Dois.pdf', 'Tres.pdf']) dt.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: 'application/pdf' }));
      document.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, pdf.toString('base64'));
    await expect(page.locator('#dirName')).toHaveText('Cifras · 3 cifras');
    await expect(page.locator('#pdfName')).toHaveText('Um');
    await expect(page.locator('#tree button.f.on')).toHaveText('Um');
  });

  test('abrir o exemplo desmarca a cifra anterior na árvore', async ({ page }) => {
    await page.goto('/');
    await abrir(page, 'Minha.pdf');
    await expect(page.locator('#tree button.f.on')).toHaveCount(1);
    await page.locator('#pickBtn').click();
    await page.locator('#pickDemo').click();
    await expect(page.locator('#pdfName')).toHaveText(/Chorinho/);
    await expect(page.locator('#tree button.f.on')).toHaveCount(0);
  });

  test.describe('Google Drive', () => {
    const PASTA = 'application/vnd.google-apps.folder';
    /* Drive falso; vale = validade do login em segundos (abaixo de 60 s o app já pede de novo) */
    async function drive(page, vale = 3600) {
      await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken(){setTimeout(()=>o.callback({access_token:'g',expires_in:${vale}}),50)}})}}}` }));
      await page.route('https://www.googleapis.com/drive/v3/**', r => {
        const u = new URL(r.request().url()), q = u.searchParams.get('q') || '';
        if (u.searchParams.get('alt') === 'media') return r.fulfill({ status: 200, body: pdf });
        if (q.startsWith('sharedWithMe')) return r.fulfill({ json: { files: [{ id: 's1', name: 'Compartilhada', mimeType: PASTA }] } });
        return r.fulfill({ json: { files: q.includes("'root'") && !q.includes('mimeType') ? [{ id: 'f1', name: 'AC/DC - Back in Black.pdf', mimeType: 'application/pdf' }] : [] } });
      });
      await page.goto('/');
      await page.locator('#pickBtn').click();
      await page.locator('#pickDrive').click();
      await page.locator('#gdUse').click();
      await expect(page.locator('#gdUse')).toHaveText('Abrir esta pasta');
    }

    test('barra no nome do arquivo não vira pasta', async ({ page }) => {
      await drive(page);
      await page.locator('#gdUse').click();
      await expect(page.locator('#tree button.f')).toHaveText('AC-DC - Back in Black');
      await expect(page.locator('#tree summary')).toHaveCount(0);
    });

    test('login vencido em “Compartilhados comigo”: dá para conectar de novo', async ({ page }) => {
      await drive(page, 62);
      await page.locator('#gdPick .roots button[data-root]').nth(1).click();
      await expect(page.locator('#gdUse')).toBeDisabled();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(3000);
      await page.locator('#pickBtn').click();
      await page.locator('#pickDrive').click();
      await expect(page.locator('#gdUse')).toHaveText('Conectar');
      await expect(page.locator('#gdUse')).toBeEnabled();
    });
  });
});

test.describe('Spotify Premium', () => {
  const tok = x => JSON.stringify({ a: 'tok', r: 'ref', x });
  const PREM = { ...VOLTOU, ce_premium: 'sim', ce_tab: 'prem' };
  const faixa = n => ({ uri: 'spotify:track:' + n.replace(/\W/g, ''), name: n, artists: [{ name: 'Art' }], album: { images: [] } });
  /* API falsa; busca(q) deixa o teste atrasar a resposta de uma busca */
  async function spotify(page, busca) {
    await page.route('https://sdk.scdn.co/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SP }));
    await page.route('https://api.spotify.com/**', async r => {
      const u = new URL(r.request().url());
      if (u.pathname.endsWith('/search')) {
        const q = u.searchParams.get('q'); await busca?.(q);
        return r.fulfill({ json: { tracks: { items: [faixa(/Lenta/.test(q) ? 'Lenta' : 'Rapida')] } } }).catch(() => {});
      }
      if (u.pathname.endsWith('/me/player/play')) { await r.fulfill({ status: 204 }); return page.evaluate(x => window.__sp._load(x), JSON.parse(r.request().postData()).uris[0]); }
      return r.fulfill({ json: { items: [] } });
    });
  }

  test.describe('conectado', () => {
    test.use({ storage: { ...PREM, ce_tok: tok(4102444800000) } });
    test('busca antiga que chega depois não troca a música da cifra nova', async ({ page }) => {
      await spotify(page, q => new Promise(k => setTimeout(k, /Lenta/.test(q) ? 2000 : 50)));
      await page.goto('/');
      await expect(page.locator('#devState')).toHaveText('Player conectado à sua conta.');
      await abrir(page, 'Musica Lenta.pdf');
      await expect(page.locator('#results')).toContainText('Musica Lenta');
      await abrir(page, 'Musica Rapida.pdf');
      await expect(page.locator('#pOpen')).toHaveAttribute('href', /Rapida/);
      await page.waitForTimeout(2500);
      await expect(page.locator('#pOpen')).toHaveAttribute('href', /Rapida/);
    });
  });

  test.describe('login vencido', () => {
    test.use({ storage: { ...PREM, ce_tok: tok(1000) } });
    test('sessão encerrada pelo Spotify: volta o botão de entrar, com o motivo', async ({ page }) => {
      await spotify(page);
      await page.route('https://accounts.spotify.com/api/token', r => r.fulfill({ status: 400, json: { error: 'invalid_grant', error_description: 'Refresh token revoked' } }));
      await page.route('https://sdk.scdn.co/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: `window.Spotify={Player:function(o){this.addListener=()=>{};this.setVolume=()=>Promise.resolve();this.connect=()=>{o.getOAuthToken(()=>{});return Promise.resolve(true)};this.disconnect=()=>{}}};setTimeout(()=>onSpotifyWebPlaybackSDKReady(),0)` }));
      await page.goto('/');
      await expect(page.locator('#appLoginBtn')).toBeVisible();
      await expect(page.locator('#premMsg')).toContainText('Entre de novo');
    });

    test('dois pedidos juntos renovam o login uma vez só', async ({ page }) => {
      let n = 0;
      await spotify(page);
      await page.route('https://accounts.spotify.com/api/token', async r => { n++; await new Promise(k => setTimeout(k, 300)); await r.fulfill({ json: { access_token: 'novo', refresh_token: 'ref2', expires_in: 3600 } }); });
      await page.goto('/');
      await expect(page.locator('#devState')).toHaveText('Player conectado à sua conta.');
      await page.evaluate(() => { document.getElementById('searchInput').value = 'abc'; document.querySelector('#searchForm button').click(); document.getElementById('plBtn').click(); });
      await expect(page.locator('#results')).toContainText('Rapida');
      expect(n).toBe(1);
    });
  });

  test.describe('sem entrar', () => {
    test.use({ storage: PREM });
    test('abrir uma cifra na aba Premium avisa que falta entrar', async ({ page }) => {
      await page.goto('/');
      await abrir(page, 'Outra Coisa.pdf');
      await expect(page.locator('#premMsg')).toContainText('entre no Spotify');
    });
  });
});

/* ---------- segundo teste geral (depois da cifra em texto, do dicionário, do metrônomo e das anotações) ---------- */
test.describe('funções novas juntas', () => {
  test.use({ storage: VOLTOU, hasTouch: true });
  const CIFRA = pdfDeTexto(['Musica de Teste', ...['Abro a janela devagar', 'Vejo a rua clarear', 'Pego o meu violao', 'Canto junto o refrao', 'Passa o dia sem parar', 'Volta a noite pra ficar'].flatMap(v => ['C            G7', v])]);
  const texto = async page => { await page.locator('#txtBtn').click(); await expect(page.locator('.cxPainel [data-a=editar]')).toBeEnabled({ timeout: 30_000 }); };
  const aberta = async (page, nome = 'Teste.pdf', buffer = CIFRA) => { await page.goto('/'); await abrir(page, nome, buffer); await expect(page.locator('#pdfName')).toHaveText(nome.replace('.pdf', '')); };
  const area = page => page.getByLabel('Texto da cifra');

  test('anotar com o dedo perto de um acorde não abre o diagrama por cima', async ({ page }) => {
    await aberta(page);
    const ac = page.locator('.acs [data-ac]').first();
    await expect(ac).toBeAttached({ timeout: 30_000 });
    await page.locator('#anotBtn').tap();
    const r = await ac.boundingBox();
    for (const [m, n] of [['Caneta', 1], ['Marca-texto', 2]]) {
      await page.locator('#anotBar').getByRole('button', { name: m, exact: true }).tap();
      await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
      await expect(page.locator('.anots path')).toHaveCount(n);
      await expect(page.locator('#acPop')).toBeHidden();
    }
    await page.locator('#anFim').tap();
    await page.touchscreen.tap(r.x + r.width / 2, (await ac.boundingBox()).y + r.height / 2);
    await expect(page.locator('#acPop')).toBeVisible(); /* sem anotar, continua abrindo */
  });

  test('Roteiro e Marcar com a cifra em texto aberta voltam para o PDF, onde eles funcionam', async ({ page }) => {
    await page.goto('/'); await abrirExemplo(page); await audio.pausar(page);
    await expect(page.locator('#roteiro')).toBeVisible({ timeout: 30_000 });
    if (await page.locator('html.estudo').count()) await page.locator('#zExit').click();
    await texto(page);
    await page.locator('#roteiro').click();
    await expect(page.locator('.cxPainel')).toHaveCount(0);
    await expect(page.locator('#roteiro')).toHaveAttribute('aria-pressed', 'true');
    await texto(page); /* e abrir o texto desliga o Roteiro, em vez de deixar o botão aceso sem nada na tela */
    await expect(page.locator('#roteiro')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#ritmoBtn').click(); await page.locator('#markBtn').click();
    await expect(page.locator('.cxPainel')).toHaveCount(0);
    await expect(page.locator('#ritmoBtn')).toHaveText('Marcando');
  });

  test('desfazer correções num PDF sem acordes volta ao aviso, e não ao modelo de exemplo', async ({ page }) => {
    await aberta(page, 'Sem.pdf', pdfDeTexto(['Titulo', 'so letra aqui', 'mais letra aqui sem acorde']));
    await texto(page);
    await page.locator('.cxPainel [data-a=editar]').click(); await area(page).fill('[C]oi');
    await page.locator('.cxPainel [data-a=editar]').click();
    await page.locator('.cxPainel [data-a=volta]').click(); await page.locator('.cxPainel [data-a=volta]').click();
    await expect(page.locator('.cxFolha')).toContainText('Não encontrei acordes escritos neste PDF');
    await expect(page.locator('.cxFolha')).not.toContainText('Escreva');
  });

  test('navegador sem espaço: avisa que a correção do texto não foi guardada', async ({ page }) => {
    await aberta(page); await texto(page);
    await page.evaluate(() => { let s = 'x'.repeat(1 << 20), i = 0; while (s.length) try { localStorage.setItem('lixo' + i++, s); } catch { s = s.slice(0, s.length >> 1); } });
    await page.locator('.cxPainel [data-a=editar]').click();
    await area(page).fill('[C]' + 'minha versao '.repeat(20));
    await expect(page.locator('.cxBar small')).toContainText('sem espaço');
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lixo')) localStorage.removeItem(k); });
    await area(page).press('End'); await area(page).pressSequentially('!');
    await expect(page.locator('.cxBar small')).toHaveText('Suas mudanças estão guardadas.');
  });

  test('Esc fecha os menus abertos, sem sair do que está por baixo', async ({ page }) => {
    await page.goto('/'); await abrirExemplo(page); await audio.pausar(page);
    if (await page.locator('html.estudo').count()) await page.locator('#zExit').click();
    for (const [b, p] of [['#ritmoBtn', '#ritmoPop'], ['#memBtn', '#memPop'], ['#pickBtn', '#pickMenu']]) {
      await page.locator(b).click(); await expect(page.locator(p)).toBeVisible();
      await page.keyboard.press('Escape'); await expect(page.locator(p)).toBeHidden();
      await expect(page.locator(b)).toBeFocused();
    }
  });

  test('soltar arquivo que o app não abre avisa; soltar duas pastas e um PDF guarda tudo', async ({ page }) => {
    await page.goto('/');
    const soltar = arqs => page.evaluate(([arqs, b]) => {
      const arq = n => new File([new Uint8Array(b)], n.split('/').pop(), { type: /pdf$/.test(n) ? 'application/pdf' : 'image/jpeg' });
      const items = Object.entries(arqs).map(([nome, dentro]) => dentro
        ? { getAsFile: () => null, webkitGetAsEntry: () => ({ isDirectory: true, createReader: () => { let l = dentro.map(n => ({ isFile: true, fullPath: '/' + nome + '/' + n, file: ok => ok(arq(n)) })); return { readEntries: ok => { ok(l); l = []; } }; } }) }
        : { getAsFile: () => arq(nome), webkitGetAsEntry: () => ({ isFile: true, isDirectory: false }) });
      const e = new DragEvent('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'dataTransfer', { value: { items, files: items.map(i => i.getAsFile()).filter(Boolean) } });
      document.dispatchEvent(e);
    }, [arqs, [...pdf]]);
    await soltar({ 'foto.jpg': null });
    await expect(page.locator('#aviso')).toContainText('não abre esse tipo de arquivo');
    await soltar({ Sambas: ['Um.pdf'], Choros: ['Dois.pdf'], 'Solta.pdf': null });
    await expect(page.locator('#pdfName')).toHaveText('Solta');
    await page.locator('#treeFilter').fill('o');
    await expect(page.locator('#side')).toContainText('3 cifras');
  });

  test('PDF estragado: o motivo aparece em português', async ({ page }) => {
    await page.goto('/'); await abrir(page, 'ruim.pdf', Buffer.from('nada'));
    await expect(page.locator('#view')).toContainText('O arquivo está estragado ou não é um PDF.');
  });
});
