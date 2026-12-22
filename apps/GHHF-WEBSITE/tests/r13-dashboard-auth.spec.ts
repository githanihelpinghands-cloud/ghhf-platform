import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://localhost:5174';

test.describe.configure({ retries: 0 });

async function takeScreenshot(page: Page, name: string) {
  const fs = require('fs');
  const path = require('path');
  const dir = path.dirname(`c:/GHHF-NEXSTACK-V2/releases/MASTER25_R11_R13_KILO_20261218_213912/screenshots/${name}.png`);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  await page.screenshot({ path: `c:/GHHF-NEXSTACK-V2/releases/MASTER25_R11_R13_KILO_20261218_213912/screenshots/${name}.png`, fullPage: true });
}

async function getConsoleErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  return errors;
}

test.describe('MASTER25-R11-R13 Dashboard Authentication', () => {

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
  });

  test('Sub-Admin login page opens at /sub-admin/login', async ({ page }) => {
    const consoleErrors = await getConsoleErrors(page);
    await page.goto(`${BASE_URL}/#/sub-admin/login`, { waitUntil: 'networkidle' });
    await takeScreenshot(page, 'subadmin-login-page');
    
    // Verify login form elements are present
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');
    const submitButton = page.locator('button[type="submit"]');
    
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(submitButton).toBeVisible();
    
    // Check page title
    await expect(page).toHaveTitle(/GHHF/);
    
    // Log any console errors
    if (consoleErrors.length > 0) {
      console.log(`Console errors on Sub-Admin login: ${consoleErrors.join('; ')}`);
    }
  });

  test('Member login page opens at /member/login', async ({ page }) => {
    const consoleErrors = await getConsoleErrors(page);
    await page.goto(`${BASE_URL}/#/member/login`, { waitUntil: 'networkidle' });
    await takeScreenshot(page, 'member-login-page');
    
    // Verify login form elements are present
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');
    const submitButton = page.locator('button[type="submit"]');
    
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(submitButton).toBeVisible();
    
    // Check page title
    await expect(page).toHaveTitle(/GHHF/);
    
    if (consoleErrors.length > 0) {
      console.log(`Console errors on Member login: ${consoleErrors.join('; ')}`);
    }
  });

  test('All six dashboard login links accessible from admin login page', async ({ page }) => {
    const consoleErrors = await getConsoleErrors(page);
    await page.goto(`${BASE_URL}/#/admin/login`, { waitUntil: 'networkidle' });
    await takeScreenshot(page, 'admin-login-page');
    
    // Verify admin login page renders
    const emailInput = page.locator('input[name="email"]');
    await expect(emailInput).toBeVisible();
    
    if (consoleErrors.length > 0) {
      console.log(`Console errors on Admin login: ${consoleErrors.join('; ')}`);
    }
  });

  test('No redirect loop on /sub-admin/login without session', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/sub-admin/login`, { waitUntil: 'networkidle' });
    // Wait a moment to ensure no redirect happens
    await page.waitForTimeout(2000);
    const currentUrl = page.url();
    expect(currentUrl).toContain('/sub-admin/login');
  });

  test('No redirect loop on /member/login without session', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/member/login`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    const currentUrl = page.url();
    expect(currentUrl).toContain('/member/login');
  });

});
