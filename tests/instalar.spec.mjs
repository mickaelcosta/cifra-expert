// Convite para instalar o app: aparece só em tela de toque, com as instruções de cada aparelho.
import { test, expect, VOLTOU } from './fixtures.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const celular = ua => ({ userAgent: ua, viewport: { width: 393, height: 800 }, hasTouch: true, isMobile: true });

test.use({ convite: true, storage: VOLTOU });

test.describe('iPhone', () => {
  test.use(celular(IPHONE));
  test('mostra Compartilhar → Adicionar à Tela de Início; "Agora não" fecha e não volta logo', async ({ page }) => {
    await page.goto('/');
    const c = page.locator('#instalar');
    await expect(c).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#instPasso')).toContainText('Adicionar à Tela de Início');
    await expect(page.locator('#instSim')).toBeHidden();
    await page.locator('#instNao').click();
    await expect(c).toBeHidden();
    await page.reload();
    await page.waitForTimeout(3500);
    await expect(c).toBeHidden();
  });
});

test.describe('Android', () => {
  test.use(celular(ANDROID));
  test('sem a janela do Chrome, ensina pelo menu ⋮; com ela, o botão Instalar abre a instalação', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#instalar')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#instPasso')).toContainText('Instalar app');
    /* o Chrome avisa que pode instalar: simula o evento */
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = () => { window.__abriu = true; };
      e.userChoice = Promise.resolve({ outcome: 'accepted' });
      dispatchEvent(e);
    });
    await page.locator('#instSim').click();
    expect(await page.evaluate(() => window.__abriu)).toBe(true);
    await expect(page.locator('#instalar')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('ce_instalar'))).toBe('ok');
  });
});

test('no computador (mouse) não aparece', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'o projeto tablet é tela de toque');
  await page.goto('/');
  await page.waitForTimeout(3500);
  await expect(page.locator('#instalar')).toBeHidden();
});

test.describe('primeiro acesso', () => {
  test.use({ ...celular(IPHONE), storage: {} });
  test('espera as boas-vindas fecharem', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#welcome')).toBeVisible();
    await page.waitForTimeout(3000);
    await expect(page.locator('#instalar')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#instalar')).toBeVisible({ timeout: 4000 });
  });
});
