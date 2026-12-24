// Celular em pé e deitado: nenhum botão das barras pode ficar fora da tela ou embaixo de outro.
import { test, expect, VOLTOU, PDF, GP, abrirExemplo, esperarCompassos, audio } from './fixtures.mjs';
import { readFile } from 'node:fs/promises';

const pdf = await readFile(PDF), gp = await readFile(GP);
test.use({ storage: { ...VOLTOU, ce_premium: 'nao', ce_tab: 'yt' }, hasTouch: true, isMobile: true });

/* botões da barra que saem da tela pelos lados ou estão cobertos (o centro deles pertence a outro elemento) */
const ruins = (page, barra) => page.evaluate(b => {
  const W = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > W + 1) out.push('a página rola para o lado');
  for (const e of document.querySelectorAll(b + ' button,' + b + ' select,' + b + ' input')) {
    if (!e.checkVisibility()) continue;
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (r.left < -1 || r.right > W + 1) out.push(e.id + ' fora da tela');
    else if (t !== e && !e.contains(t)) out.push(e.id + ' coberto por ' + (t?.id || t?.className || t?.tagName));
  }
  return out;
}, barra);

for (const [nome, viewport] of [['em pé', { width: 390, height: 844 }], ['pequeno', { width: 360, height: 640 }], ['deitado', { width: 844, height: 390 }]]) {
  test.describe('celular ' + nome, () => {
    test.use({ viewport });

    test('partitura: todos os botões da barra do PDF dão para tocar', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      /* a música do exemplo liga o modo estudo, com o menu fechado no celular */
      await page.locator('#zExit').click();
      await esperarCompassos(page);
      await audio.pausar(page);
      await expect(page.locator('#pdfbar')).toBeVisible();
      /* a ajuda mais comprida do app não pode cobrir a barra, nem com letra mais larga (a fonte muda de aparelho para aparelho) */
      await page.addStyleTag({ content: '*{letter-spacing:1px}' });
      await page.locator('#syncMais').click();
      await expect(page.locator('#syncInfo')).toContainText('Confira a ordem em “Roteiro”');
      await expect(page.locator('#syncInfo')).toBeVisible();
      expect(await ruins(page, '#pdfbar')).toEqual([]);
      /* o que não cabe na barra fica no menu ⋮ */
      await page.locator('#maisBtn').click();
      expect(await ruins(page, '#maisPop')).toEqual([]);
      await page.locator('#memBtn').click();
      /* deitado a coluna rola; o que não pode é a janelinha sair pelos lados ou ficar cortada */
      await page.locator('#memForget').scrollIntoViewIfNeeded();
      await expect(page.locator('#memForget')).toBeInViewport({ ratio: 1 });
      expect(await ruins(page, '#memPop')).toEqual([]);
    });

    test('cabeçalho, botões e barra do PDF ocupam uma linha cada', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      await page.locator('#zExit').click();
      await esperarCompassos(page);
      expect(await page.evaluate(() => document.getElementById('view').getBoundingClientRect().top - document.querySelector('.score').getBoundingClientRect().top)).toBeLessThan(155);
      expect(await ruins(page, '.bar')).toEqual([]);
      await page.locator('#ritmoBtn').click();
      await page.locator('#metroBtn').click();
      expect(await ruins(page, '#ritmoPop')).toEqual([]);
      /* o rótulo da linha também liga: é um alvo bem maior que a chave */
      await page.locator('label[for=entradaBtn]').click();
      await expect(page.locator('#entradaBtn')).toHaveAttribute('aria-pressed', 'true');
    });

    test('ferramentas: um botão abre a lista com os nomes', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#afBtn')).toBeHidden();
      await page.locator('#ferBtn').click();
      expect(await ruins(page, '#ferPop')).toEqual([]);
      expect(await page.locator('#ferPop button').evaluateAll(b => b.filter(x => x.checkVisibility()).map(x => getComputedStyle(x, '::after').content))).toEqual(expect.arrayContaining(['"Afinador"', '"Dicionário de acordes"', '"Campo harmônico"']));
      await page.keyboard.press('Escape');
      await expect(page.locator('#ferPop')).toBeHidden();
      await expect(page.locator('#ferBtn')).toBeFocused();
      await page.locator('#ferBtn').click();
      await page.locator('#chBtn').click();
      await expect(page.locator('#campo')).toBeVisible();
      await expect(page.locator('#ferPop')).toBeHidden();
    });

    test('anotar no modo estudo recolhe o menu', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      await expect(page.locator('#zbar')).toBeVisible();
      if (await page.locator('#zbar.min').count()) await page.locator('#zMore').click();
      await page.locator('#zAnot').click();
      await expect(page.locator('#anotBar')).toBeVisible();
      await expect(page.locator('#zbar')).toHaveClass(/min/);
      await page.locator('#zMore').click();
      await expect(page.locator('#zAnot')).toHaveAttribute('aria-pressed', 'true');
    });

    test('menu do modo estudo com o metrônomo ligado: todos os botões dão para tocar', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      await expect(page.locator('#bpmIn')).toHaveAttribute('placeholder', '80', { timeout: 30_000 });
      await page.locator('#zMore').click();
      await page.locator('#metroBtn').click();
      await expect(page.locator('#metroVel')).toBeVisible();
      await page.addStyleTag({ content: '*{letter-spacing:.4px}' });
      expect(await ruins(page, '#zbar')).toEqual([]);
    });

    test('cifra em texto: botões à mão e o compasso que toca à vista, com e sem o modo estudo', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      await page.locator('#zExit').click();
      await esperarCompassos(page);
      await page.locator('#maisBtn').click();
      await expect(page.locator('#txtBtn')).toHaveText('TEXTO');
      await page.locator('#txtBtn').click();
      await expect(page.locator('.cxPainel [data-a=editar]')).toBeEnabled({ timeout: 30_000 });
      await audio.irPara(page, 80);
      await expect(page.locator('.cxOn')).toBeInViewport({ ratio: 1 });
      /* a fonte muda de aparelho para aparelho: vale também com letra mais larga */
      await page.addStyleTag({ content: '.cxBar *{letter-spacing:.6px}' });
      expect(await ruins(page, '.cxBar')).toEqual([]);
      expect(await ruins(page, '#pdfbar')).toEqual([]);
      /* sobra lugar para a cifra: uma linha só, e o recado some sozinho */
      expect((await page.locator('.cxBar').boundingBox()).height).toBeLessThan(56);
      await expect(page.locator('.cxBar small')).toBeHidden({ timeout: 8000 });
      for (const id of ['pgIn', 'thumbBtn', 'txtBtn']) await expect(page.locator('#' + id)).toBeHidden();
      await page.locator('#maisBtn').click();
      expect(await ruins(page, '#maisPop')).toEqual([]);
      const [arq] = await Promise.all([page.waitForEvent('download'), page.locator('#txtBaixar').click()]);
      expect(arq.suggestedFilename()).toMatch(/\.cho$/);
      /* editando, os botões que não valem ali saem, e continua uma linha */
      await page.locator('.cxPainel [data-a=editar]').click();
      expect(await ruins(page, '.cxBar')).toEqual([]);
      expect((await page.locator('.cxBar').boundingBox()).height).toBeLessThan(56);
      await page.locator('.cxPainel [data-a=editar]').click();
      await page.locator('#zHead').click();
      await expect(page.locator('.cxOn')).toBeInViewport({ ratio: 1 });
      expect(await ruins(page, '.cxBar')).toEqual([]);
      await page.locator('.cxPainel [data-a=fechar]').click();
      await expect(page.locator('.cxPainel')).toHaveCount(0);
    });

    test('o ajuste do compasso cabe inteiro na tela', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      await page.locator('#zExit').click();
      await esperarCompassos(page);
      await audio.pausar(page);
      await page.locator('#roteiro').click();
      /* o último compasso ficaria atrás da janela: a cifra rola até ele aparecer */
      await page.locator('.mnum').last().dispatchEvent('click');
      await expect(page.locator('.pop')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.pop [data-a=close]')).toBeInViewport({ ratio: 1 });
      const [m, j] = await page.evaluate(() => [document.querySelector('.mnum.sel').getBoundingClientRect().bottom, document.querySelector('.pop').getBoundingClientRect().top]);
      expect(m).toBeLessThanOrEqual(j);
      await page.locator('.pop [data-a=close]').click();
      await expect(page.locator('.pop')).toHaveCount(0);
    });

    test('o menu do + aparece por cima da lista de cifras', async ({ page }) => {
      await page.goto('/');
      await page.locator('#pdfInput').setInputFiles({ name: 'Espelho.pdf', mimeType: 'application/pdf', buffer: pdf });
      await expect(page.locator('.pg canvas').first()).toBeVisible();
      await page.locator('#sideBtn').click();
      await expect(page.locator('#side')).toBeVisible();
      await page.locator('#pickBtn').click();
      expect(await ruins(page, '#pickMenu')).toEqual([]);
    });

    test('abas da música em uma linha', async ({ page }) => {
      await page.goto('/');
      expect(await page.locator('[role=tab]').evaluateAll(b => new Set(b.map(x => Math.round(x.getBoundingClientRect().top))).size)).toBe(1);
      expect(await ruins(page, '.tabs')).toEqual([]);
    });

    test('tela inicial: os botões de abrir cabem no quadro', async ({ page }) => {
      await page.goto('/');
      expect(await ruins(page, '#drop')).toEqual([]);
    });

    test('tab: todos os botões da barra dão para tocar', async ({ page }) => {
      await page.goto('/');
      await page.locator('#pdfInput').setInputFiles({ name: 'x.gp', mimeType: '', buffer: gp });
      await expect(page.locator('#tabPlay')).toBeEnabled({ timeout: 30_000 });
      expect(await ruins(page, '#tabbar')).toEqual([]);
      await page.locator('#tabSom').selectOption('musica');
      expect(await ruins(page, '#tabbar')).toEqual([]);
    });

    test('a lista de cifras fecha ao abrir uma cifra e cobre a tela ao ser aberta', async ({ page }) => {
      await page.goto('/');
      await page.locator('#pdfInput').setInputFiles({ name: 'Espelho.pdf', mimeType: 'application/pdf', buffer: pdf });
      await expect(page.locator('.pg canvas').first()).toBeVisible();
      await expect(page.locator('#side')).toBeHidden();
      await page.locator('#sideBtn').click();
      const [l, v] = await page.evaluate(() => ['side', 'view'].map(i => document.getElementById(i).parentElement.clientWidth - (i === 'side' ? document.getElementById(i).offsetWidth : 0)));
      expect(l).toBeLessThan(60);
      expect(v).toBeGreaterThan(300);
      await page.locator('#tree button.f').click();
      await expect(page.locator('#side')).toBeHidden();
    });

    test('com a música tocando a cifra rola, e o menu do modo estudo abre o BPM e o Roteiro', async ({ page }) => {
      await page.goto('/');
      await abrirExemplo(page);
      const barra = () => page.locator('#zbar').evaluate(e => e.classList.contains('min'));
      if (await barra()) await page.locator('#zMore').click();
      await esperarCompassos(page);
      await page.locator('#zIn').click();
      await page.locator('#zIn').click();
      await audio.irPara(page, 60);
      await expect.poll(() => page.locator('.sheet').evaluate(e => e.scrollTop)).toBeGreaterThan(40);
      expect(await ruins(page, '#zbar')).toEqual([]);
      await audio.pausar(page);
      await page.locator('#bpmUp').click();
      await expect(page.locator('#bpmIn')).toHaveValue('81');
      await page.locator('#roteiro').click();
      await expect(page.locator('.mnum').first()).toBeAttached();
    });

    test('excluir uma cifra pela lista', async ({ page }) => {
      await page.goto('/');
      await page.locator('#pdfInput').setInputFiles({ name: 'Espelho.pdf', mimeType: 'application/pdf', buffer: pdf });
      await expect(page.locator('.pg canvas').first()).toBeVisible();
      await page.locator('#sideBtn').click();
      /* no celular a lixeira fica atrás do ⋮ */
      await page.locator('#tree .fx').last().click();
      await expect(page.locator('#delConfirm')).toBeHidden();
      await expect(page.locator('#fxPop')).toBeInViewport({ ratio: 1 });
      await page.locator('#fxPop button').click();
      await page.locator('#delOk').click();
      await expect(page.locator('#tree button.f')).toHaveCount(0);
      await expect(page.locator('#pdfName')).toHaveText('Nenhuma cifra aberta');
    });

    test('vídeo parado do YouTube não cobre a busca', async ({ page }) => {
      await page.goto('/');
      await page.locator('#pdfInput').setInputFiles({ name: 'Espelho.pdf', mimeType: 'application/pdf', buffer: pdf });
      await expect(page.locator('#yInfo')).toContainText('Encontrado');
      expect(await ruins(page, '#ytForm')).toEqual([]);
    });
  });
}
