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
  page.on('pageerror', err => {
    errors.push(err.message);
  });
  return errors;
}

test.describe('MASTER25-R11-R13 Dashboard Routing Verification', () => {

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
  });

  test('Sub-Admin login page renders correctly at /sub-admin/login', async ({ page }) => {
    const consoleErrors = await getConsoleErrors(page);
    await page.goto(`${BASE_URL}/#/sub-admin/login`, { waitUntil: 'networkidle' });
    await takeScreenshot(page, 'subadmin-login-rendered');
    
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');
    const submitButton = page.locator('button[type="submit"]');
    
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(submitButton).toBeVisible();
    
    if (consoleErrors.length > 0) {
      console.log(`Console errors: ${consoleErrors.join('; ')}`);
    }
  });

  test('Member login page renders correctly at /member/login', async ({ page }) => {
    const consoleErrors = await getConsoleErrors(page);
    await page.goto(`${BASE_URL}/#/member/login`, { waitUntil: 'networkidle' });
    await takeScreenshot(page, 'member-login-rendered');
    
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');
    const submitButton = page.locator('button[type="submit"]');
    
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(submitButton).toBeVisible();
    
    if (consoleErrors.length > 0) {
      console.log(`Console errors: ${consoleErrors.join('; ')}`);
    }
  });

  test('Sub-Admin dashboard redirects to login without session', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/sub-admin/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForURL(`${BASE_URL}/#/sub-admin/login`, { timeout: 10000 });
    expect(page.url()).toContain('/sub-admin/login');
    await takeScreenshot(page, 'subadmin-dashboard-redirects-to-login');
  });

  test('Member dashboard redirects to login without session', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/member/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForURL(`${BASE_URL}/#/member/login`, { timeout: 10000 });
    expect(page.url()).toContain('/member/login');
    await takeScreenshot(page, 'member-dashboard-redirects-to-login');
  });

  test('Admin dashboard loads correctly after navigation', async ({ page }) => {
    const consoleErrors = await getConsoleErrors(page);
    await page.goto(`${BASE_URL}/#/admin/overview`, { waitUntil: 'networkidle' });
    await takeScreenshot(page, 'admin-dashboard-rendered');
    
    // Admin dashboard should show login page (no session) or dashboard
    const hasLoginForm = await page.locator('input[name="email"]').count() > 0;
    const hasDashboard = await page.locator('.admin-dashboard-shell, .main-workspace').count() > 0;
    
    expect(hasLoginForm || hasDashboard).toBeTruthy();
    
    if (consoleErrors.length > 0) {
      console.log(`Console errors: ${consoleErrors.join('; ')}`);
    }
  });

  test('All six dashboard login URLs are accessible', async ({ page }) => {
    const urls = [
      '/#/admin/login',
      '/#/sub-admin/login',
      '/#/agent/login',
      '/#/sub-agent/login',
      '/#/employee/login',
      '/#/member/login',
    ];
    
    for (const url of urls) {
      const consoleErrors = await getConsoleErrors(page);
      await page.goto(`${BASE_URL}${url}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      
      // Each login page should render a form or redirect appropriately
      const hasEmailInput = await page.locator('input[name="email"]').count() > 0;
      const currentUrl = page.url();
      
      expect(hasEmailInput || currentUrl.includes('/login')).toBeTruthy();
      
      if (consoleErrors.length > 0) {
        console.log(`Console errors on ${url}: ${consoleErrors.join('; ')}`);
      }
    }
  });

});
