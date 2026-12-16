// Afinador pelo microfone: o microfone é trocado por um oscilador (um "som de corda" com a frequência que o teste quiser).
import { test, expect, VOLTOU, abrirExemplo, audio } from './fixtures.mjs';

test.use({ storage: VOLTOU });

/* getUserMedia falso: devolve o som de um oscilador. window.__mic.freq(f) muda a nota, __mic.silencio() cala,
   __mic.pedidos conta os pedidos e __mic.ativas() diz quantas trilhas do microfone continuam ligadas */
async function microfoneFalso(page, { negar = false } = {}) {
  await page.addInitScript(negar => {
    const trilhas = [];
    let osc, ganho;
    window.__mic = {
      pedidos: 0,
      freq(f) { osc.frequency.value = f; ganho.gain.value = 0.4; },
      silencio() { ganho.gain.value = 0; },
      ativas: () => trilhas.filter(t => t.readyState === 'live').length
    };
    /* Wake Lock falso: __tela.ativa diz se a tela está sendo mantida acesa */
    const tela = window.__tela = { pedidos: 0, ativa: false };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      tela.pedidos++; tela.ativa = true;
      const l = new EventTarget(); l.release = async () => { tela.ativa = false; l.dispatchEvent(new Event('release')); }; return l;
    } } });
    navigator.mediaDevices.getUserMedia = async () => {
      window.__mic.pedidos++;
      if (negar) throw new DOMException('negado', 'NotAllowedError');
      const ctx = new AudioContext();
      osc = ctx.createOscillator(); ganho = ctx.createGain(); ganho.gain.value = 0;
      osc.type = 'sawtooth'; /* cheio de harmônicos, como uma corda */
      const dest = ctx.createMediaStreamDestination();
      osc.connect(ganho).connect(dest); osc.start();
      trilhas.push(...dest.stream.getTracks());
      return dest.stream;
    };
  }, negar);
}

test('acha a corda, mostra se está baixa, alta ou afinada, e desliga o microfone ao fechar', async ({ page }) => {
  await microfoneFalso(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__mic.pedidos)).toBe(0); /* só pede ao abrir */
  await page.locator('#afBtn').click();
  const af = page.locator('#afin');
  await expect(af).toBeVisible();
  await expect(page.locator('#afInst')).toHaveValue('violao');
  await expect(page.locator('#afCordas button')).toHaveCount(6);
  await expect(page.locator('#afMsg')).toHaveText('Toque uma corda');

  /* Lá (5ª corda) certinho */
  await page.evaluate(() => window.__mic.freq(110));
  await expect(page.locator('#afNome')).toHaveText('A');
  await expect(page.locator('#afMsg')).toHaveText('Corda 5ª (A): afinada ✓');
  await expect(page.locator('#afCordas button').nth(1)).toHaveClass(/alvo/);
  await expect(page.locator('#afCordas button').nth(1)).toHaveClass(/ok/);
  await expect(page.locator('.afSeg')).toHaveCount(21);   /* escala de 21 gomos de 5 cents: o do meio é o afinado */
  await expect(page.locator('.afSeg.alto, .afSeg.baixo')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__tela.ativa)).toBe(true); /* tela não apaga */

  /* Mi grave um pouco baixo */
  await page.evaluate(() => window.__mic.freq(80.5));
  await expect(page.locator('#afMsg')).toHaveText('Corda 6ª (E): baixa, aperte um pouco');
  await expect(page.locator('#afCents')).toHaveText(/^−[34]\d cents$/);
  /* ~−40 cents: os gomos azuis do −5 até o −40 (7 ou mais); nenhum vermelho */
  await expect.poll(() => page.locator('.afSeg.baixo').count()).toBeGreaterThanOrEqual(7);
  await expect(page.locator('.afSeg.alto')).toHaveCount(0);

  /* Si um pouco alto */
  await page.evaluate(() => window.__mic.freq(251.25));
  await expect(page.locator('#afMsg')).toHaveText('Corda 2ª (B): alta, afrouxe um pouco');
  /* 251,25 Hz é +30 cents do Si (bem no meio do gomo, longe das divisas): acendem os 6 vermelhos (+5 a +30) */
  await expect(page.locator('.afSeg.alto')).toHaveCount(6);
  await expect(page.locator('.afSeg.baixo')).toHaveCount(0);

  /* silêncio: a última nota fica um pouco e depois volta a esperar */
  await page.evaluate(() => window.__mic.silencio());
  await expect(page.locator('#afNome')).toHaveText('–', { timeout: 5000 });

  await page.locator('#afX').click();
  await expect(af).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__mic.ativas())).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__tela.ativa)).toBe(false); /* e solta a tela ao fechar */
});

test('cavaquinho e bandolim, corda escolhida à mão, Lá de referência e o que fica guardado', async ({ page }) => {
  await microfoneFalso(page);
  await page.goto('/');
  await page.locator('#afBtn').click();
  await page.locator('#afInst').selectOption('cavaquinho');
  await expect(page.locator('#afCordas button b')).toHaveText(['D', 'G', 'B', 'D']);
  await page.evaluate(() => window.__mic.freq(392)); /* Sol */
  await expect(page.locator('#afMsg')).toHaveText('Corda 3ª (G): afinada ✓');

  /* travar na 1ª (Ré agudo): o Sol fica "muito baixo" para ela */
  await page.locator('#afCordas button').nth(3).click();
  await expect(page.locator('#afCordas button').nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#afMsg')).toHaveText('Corda 1ª (D): muito baixa, aperte bem mais');
  await page.locator('#afCordas button').nth(3).click();
  await expect(page.locator('#afMsg')).toHaveText('Corda 3ª (G): afinada ✓');

  await page.locator('#afInst').selectOption('bandolim');
  await expect(page.locator('#afCordas button b')).toHaveText(['G', 'D', 'A', 'E']);
  await page.evaluate(() => window.__mic.freq(196)); /* Sol grave */
  await expect(page.locator('#afMsg')).toHaveText('Corda 4ª (G): afinada ✓');

  /* Lá 442: o mesmo Sol agora fica baixo */
  await page.locator('#afLaMais').click(); await page.locator('#afLaMais').click();
  await expect(page.locator('#afLa')).toHaveText('Lá 442 Hz');
  await expect(page.locator('#afMsg')).toHaveText('Corda 4ª (G): baixa, aperte um pouco');

  await page.locator('#afInst').selectOption('cromatico');
  await expect(page.locator('#afCordas')).toBeHidden();
  await page.evaluate(() => window.__mic.freq(466.16 * 442 / 440)); /* Lá♯ */
  await expect(page.locator('#afNome')).toHaveText('A♯');
  await expect(page.locator('#afMsg')).toHaveText('afinada ✓');

  await page.keyboard.press('Escape');
  await expect(page.locator('#afin')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__mic.ativas())).toBe(0);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('ce_afin')))).toEqual({ inst: 'cromatico', la: 442 });

  /* reabre do jeito que ficou */
  await page.reload();
  await page.locator('#afBtn').click();
  await expect(page.locator('#afInst')).toHaveValue('cromatico');
  await expect(page.locator('#afLa')).toHaveText('Lá 442 Hz');
});

test('microfone negado: explica como liberar', async ({ page }) => {
  await microfoneFalso(page, { negar: true });
  await page.goto('/');
  await page.locator('#afBtn').click();
  await expect(page.locator('#afMsg')).toContainText('não deixou usar o microfone');
});

test('abrir o afinador pausa a música', async ({ page }) => {
  await microfoneFalso(page);
  await page.goto('/');
  await abrirExemplo(page);
  await expect.poll(() => audio.tocando(page)).toBe(true);
  await page.keyboard.press('Escape'); /* sai do modo estudo, que esconde o cabeçalho */
  await page.locator('#afBtn').click();
  await expect.poll(() => audio.tocando(page)).toBe(false);
});
