// Botão "voltar 10 s" em cada player e no menu do modo estudo, e as setas do teclado pelo mesmo caminho.
import { test, expect, VOLTOU, FAKE_SP, abrirExemplo, audio } from './fixtures.mjs';

const seg = (page, id) => page.locator(id).textContent().then(t => t.split(':').reduce((a, b) => a * 60 + +b, 0));

test.describe('MP3', () => {
  test.use({ storage: VOLTOU });

  test('botão do player e do modo estudo voltam 10 s, sem passar do começo', async ({ page }) => {
    await page.goto('/');
    await abrirExemplo(page);
    await audio.pausar(page);
    await audio.irPara(page, 35);
    await expect(page.locator('html')).toHaveClass(/estudo/);
    await page.locator('#zBack').click();
    await expect.poll(() => audio.tempo(page)).toBeCloseTo(25, 0);
    await page.locator('#fBack').click();
    await page.locator('#fBack').click();
    await expect.poll(() => audio.tempo(page)).toBeCloseTo(5, 0);
    await page.locator('#fBack').click();
    await expect.poll(() => audio.tempo(page)).toBe(0);
  });

  test('sem música aberta, avisa em vez de não fazer nada', async ({ page }) => {
    await page.goto('/');
    await page.locator('#tabFile').click();
    await page.locator('#fBack').click();
    await expect(page.getByText('Escolha um arquivo de áudio primeiro.')).toBeVisible();
  });
});

test.describe('Spotify Premium', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'sim', ce_tab: 'prem', ce_tok: JSON.stringify({ a: 'tok', r: 'ref', x: 4102444800000 }) } });

  test('botão e seta voltam 10 s; dois toques seguidos voltam 20 s', async ({ page }) => {
    await page.route('https://sdk.scdn.co/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SP }));
    await page.route('https://api.spotify.com/**', r => r.fulfill({ json: { items: [] } }));
    await page.goto('/');
    await expect(page.locator('#devState')).toHaveText('Player conectado à sua conta.');
    await page.evaluate(async () => { __sp._load('spotify:track:X'); await __sp.pause(); await __sp.seek(100000); });
    await expect(page.locator('#pCur')).toHaveText('1:40');
    await page.locator('#pBack').click();
    await expect(page.locator('#pCur')).toHaveText('1:30');
    await page.waitForTimeout(1100);
    await page.locator('#pBack').evaluate(b => { b.click(); b.click(); });
    await expect(page.locator('#pCur')).toHaveText('1:10');
    await page.waitForTimeout(1100);
    /* o clique no botão já deixa as teclas com a música */
    await page.locator('#pBack').click();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#pCur')).toHaveText('0:50');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#pCur')).toHaveText('1:00');
  });
});

test.describe('YouTube', () => {
  test.use({ storage: { ...VOLTOU, ce_premium: 'nao', ce_tab: 'yt' } });

  test('o botão aparece com o vídeo, fora dele, e volta 10 s', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#yBack')).toBeHidden();
    await page.locator('#ytInput').fill('https://youtu.be/AAAAAAAAAAA');
    await page.locator('#ytInput').press('Enter');
    await expect(page.locator('#yBack')).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!window.__ytPlayers?.length)).toBe(true);
    await page.evaluate(() => { const p = __ytPlayers.at(-1); p.pauseVideo(); p.seekTo(60, true); });
    await expect.poll(() => seg(page, '#yCur')).toBe(60);
    await page.locator('#yBack').click();
    await expect.poll(() => page.evaluate(() => Math.round(__ytPlayers.at(-1).getCurrentTime()))).toBe(50);
    /* regra do YouTube: nada por cima do vídeo */
    const v = await page.locator('#ytBox').boundingBox(), b = await page.locator('#yBack').boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(v.y + v.height);
  });
});

test.describe('Link Spotify', () => {
  test.use({ storage: { ...VOLTOU, ce_tab: 'link' } });

  test('o botão fica embaixo do player oficial e volta 10 s; espaço e setas também comandam o player', async ({ page }) => {
    await page.route('https://open.spotify.com/embed/iframe-api/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: `
      window.__seek = [];
      setTimeout(() => onSpotifyIframeApiReady({ createController(el, o, cb) {
        cb({ addListener(e, f) { f({ data: { isPaused: true, position: 65000, duration: 227000 } }); }, loadUri() {}, togglePlay() { window.__toques = (window.__toques || 0) + 1; }, seek(s) { __seek.push(s); } });
      } }), 0);` }));
    await page.goto('/');
    await page.locator('#tabLink').click();
    await expect(page.locator('#eBack')).toBeHidden();
    await page.locator('#linkInput').fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    await page.locator('#linkInput').press('Enter');
    await page.locator('#eBack').click();
    expect(await page.evaluate(() => __seek)).toEqual([55]);
    await page.waitForTimeout(1100);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press(' ');
    expect(await page.evaluate(() => [__seek, window.__toques])).toEqual([[55, 75], 1]);
    const v = await page.locator('#embedBox').boundingBox(), b = await page.locator('#eBack').boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(v.y + v.height);
  });
});

for (const largura of [320, 360, 390]) test.describe(`celular de ${largura} px`, () => {
  test.use({ storage: VOLTOU, viewport: { width: largura, height: 740 }, hasTouch: true, isMobile: true });

  test('menu do modo estudo aberto: nenhum botão da última linha fica por cima do outro', async ({ page }) => {
    await page.goto('/');
    await abrirExemplo(page);
    await expect(page.locator('#zBack')).toBeVisible();
    await page.locator('#zMore').click();
    const x = await page.evaluate(() => ['zPlay', 'zBack', 'zMore', 'zAnot', 'zOut', 'zIn', 'zExit'].map(i => { const r = document.getElementById(i).getBoundingClientRect(); return [r.left, r.right]; }));
    for (let i = 1; i < x.length; i++) expect(x[i][0]).toBeGreaterThanOrEqual(x[i - 1][1]);
    expect(x.at(-1)[1]).toBeLessThanOrEqual(largura - 12);
  });
});

test.describe('tablet e computador', () => {
  test.use({ storage: VOLTOU });

  test('o botão não faz o menu do modo estudo ganhar mais uma linha em cima da cifra', async ({ page }) => {
    await page.goto('/');
    await abrirExemplo(page);
    for (const width of [768, 1024, 1180, 1280, 1400]) {
      await page.setViewportSize({ width, height: 850 });
      await page.locator('#zbar').hover();
      const [com, sem] = await page.evaluate(() => {
        const m = document.getElementById('zbar'), b = document.getElementById('zBack'), s = document.getElementById('zExit'), com = m.offsetHeight;
        b.style.display = 'none'; s.style.cssText = 'width:auto;padding:0 14px 0 10px;font-size:14px;gap:6px'; /* o menu de antes */
        const sem = m.offsetHeight; b.style.display = s.style.cssText = ''; return [com, sem];
      });
      expect(com, `largura ${width}`).toBeLessThanOrEqual(sem);
    }
  });
});
