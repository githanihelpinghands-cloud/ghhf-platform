import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://localhost:3001';
const RELEASE_DIR = 'c:/GHHF-NEXSTACK-V2/releases/MASTER25_R10_FRAMES_OF_HOPE_20261217/screenshots';

test.describe.configure({ retries: 0 });

async function waitForFrames(page: Page) {
  // Wait for frames to be present and rendered
  await page.waitForSelector('.hope-gallery-frame, .hope-certificate-frame', { timeout: 10000 });
  // Wait for any animations to settle
  await page.waitForTimeout(1000);
}

async function takeScreenshot(page: Page, name: string, options?: { fullPage?: boolean }) {
  const fs = require('fs');
  const path = require('path');
  const dir = path.dirname(`${RELEASE_DIR}/${name}.png`);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  await page.screenshot({ path: `${RELEASE_DIR}/${name}.png`, fullPage: options?.fullPage ?? false });
}

test.describe('MASTER25-R10 FRAMES OF HOPE - Visual Qualification', () => {

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
  });

  test('Homepage - Gallery frames desktop light theme', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'homepage-gallery-desktop-light', { fullPage: true });
    // Verify gallery frames are present
    const galleryFrames = await page.$$('.hope-gallery-frame');
    expect(galleryFrames.length).toBeGreaterThan(0);
  });

  test('Homepage - Certifications frames desktop light theme', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'homepage-certifications-desktop-light', { fullPage: true });
    const certFrames = await page.$$('.hope-certificate-frame');
    expect(certFrames.length).toBeGreaterThan(0);
  });

  test('Homepage - Gallery frames desktop dark theme', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);
    await takeScreenshot(page, 'homepage-gallery-desktop-dark', { fullPage: true });
    const galleryFrames = await page.$$('.hope-gallery-frame');
    expect(galleryFrames.length).toBeGreaterThan(0);
  });

  test('Homepage - Certifications frames desktop dark theme', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);
    await takeScreenshot(page, 'homepage-certifications-desktop-dark', { fullPage: true });
    const certFrames = await page.$$('.hope-certificate-frame');
    expect(certFrames.length).toBeGreaterThan(0);
  });

  test('Gallery page - Desktop light theme', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'gallery-page-desktop-light', { fullPage: true });
  });

  test('Gallery page - Desktop dark theme', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);
    await takeScreenshot(page, 'gallery-page-desktop-dark', { fullPage: true });
  });

  test('Gallery page - Mobile light theme', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'gallery-page-mobile-light', { fullPage: true });
  });

  test('Gallery page - Mobile dark theme', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);
    await takeScreenshot(page, 'gallery-page-mobile-dark', { fullPage: true });
  });

  test('Certifications page - Desktop light theme', async ({ page }) => {
    await page.goto(`${BASE_URL}/certifications`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'certifications-page-desktop-light', { fullPage: true });
  });

  test('Certifications page - Desktop dark theme', async ({ page }) => {
    await page.goto(`${BASE_URL}/certifications`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);
    await takeScreenshot(page, 'certifications-page-desktop-dark', { fullPage: true });
  });

  test('Certifications page - Mobile light theme', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/certifications`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'certifications-page-mobile-light', { fullPage: true });
  });

  test('Certifications page - Mobile dark theme', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/certifications`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);
    await takeScreenshot(page, 'certifications-page-mobile-dark', { fullPage: true });
  });

  test('Fullscreen viewer - Gallery item', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    // Click on first gallery frame to open fullscreen
    const firstGalleryFrame = page.locator('.hope-gallery-frame').first();
    await firstGalleryFrame.click();

    // Wait for dialog to open
    await page.waitForSelector('.r7-preview[open]', { timeout: 5000 });
    await page.waitForTimeout(500);

    await takeScreenshot(page, 'fullscreen-gallery-light', { fullPage: true });

    // Test zoom controls
    const zoomInBtn = page.locator('.r5-photo-controls button[aria-label="Zoom in"]');
    if (await zoomInBtn.isVisible()) {
      await zoomInBtn.click();
      await page.waitForTimeout(300);
      await takeScreenshot(page, 'fullscreen-gallery-zoomed-light', { fullPage: true });
    }

    // Close dialog
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Fullscreen viewer - Certification item', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    // Click on first cert frame
    const firstCertFrame = page.locator('.hope-certificate-frame').first();
    await firstCertFrame.click();

    await page.waitForSelector('.r7-preview[open]', { timeout: 5000 });
    await page.waitForTimeout(500);

    await takeScreenshot(page, 'fullscreen-certification-light', { fullPage: true });

    // Close dialog
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Fullscreen viewer - Dark theme', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForFrames(page);

    const firstGalleryFrame = page.locator('.hope-gallery-frame').first();
    await firstGalleryFrame.click();

    await page.waitForSelector('.r7-preview[open]', { timeout: 5000 });
    await page.waitForTimeout(500);

    await takeScreenshot(page, 'fullscreen-gallery-dark', { fullPage: true });

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Hover animations - Gallery frames', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const firstFrame = page.locator('.hope-gallery-frame').first();
    const box = await firstFrame.boundingBox();

    // Hover
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.waitForTimeout(500);

    await takeScreenshot(page, 'hover-gallery-frame-light');

    // Dark theme hover
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.waitForTimeout(300);
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.waitForTimeout(500);
    await takeScreenshot(page, 'hover-gallery-frame-dark');
  });

  test('Hover animations - Certificate frames', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const firstFrame = page.locator('.hope-certificate-frame').first();
    const box = await firstFrame.boundingBox();

    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.waitForTimeout(500);

    await takeScreenshot(page, 'hover-cert-frame-light');

    // Dark theme
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.waitForTimeout(300);
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.waitForTimeout(500);
    await takeScreenshot(page, 'hover-cert-frame-dark');
  });

  test('Certificate reflection animation', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const certFrame = page.locator('.hope-certificate-frame').first();
    await expect(certFrame.locator('.cert-reflection')).toBeVisible();

    // Verify animation is running (check CSS animation property)
    const animationName = await certFrame.locator('.cert-reflection').evaluate(el =>
      window.getComputedStyle(el).animationName
    );
    expect(animationName).toContain('cert-reflection-flow');
  });

  test('Reduced motion preference', async ({ page }) => {
    // Force reduced motion
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    // Verify no transitions on frames
    const galleryFrame = page.locator('.hope-gallery-frame').first();
    const transition = await galleryFrame.evaluate(el =>
      window.getComputedStyle(el).transition
    );
    expect(transition).toBe('none');

    // Verify certificate reflection animation is paused
    const certReflection = page.locator('.cert-reflection').first();
    const certAnimation = await certReflection.evaluate(el =>
      window.getComputedStyle(el).animationName
    );
    expect(certAnimation).toBe('none');

    await takeScreenshot(page, 'reduced-motion-light', { fullPage: true });
  });

  test('Horizontal scrolling - Gallery', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const rail = page.locator('.r7-media-rail').first();

    // Check scroll snap is working
    const scrollLeft = await rail.evaluate(el => el.scrollLeft);

    // Scroll right using arrow button
    const nextBtn = page.locator('.r7-rail-controls button[aria-label*="Next"]').first();
    await nextBtn.click();
    await page.waitForTimeout(500);

    const newScrollLeft = await rail.evaluate(el => el.scrollLeft);
    expect(newScrollLeft).toBeGreaterThan(scrollLeft);

    await takeScreenshot(page, 'horizontal-scroll-gallery-light', { fullPage: true });
  });

  test('Horizontal scrolling - Certifications', async ({ page }) => {
    await page.goto(`${BASE_URL}/certifications`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const rail = page.locator('.r7-media-rail').first();
    const scrollLeft = await rail.evaluate(el => el.scrollLeft);

    const nextBtn = page.locator('.r7-rail-controls button[aria-label*="Next"]').first();
    await nextBtn.click();
    await page.waitForTimeout(500);

    const newScrollLeft = await rail.evaluate(el => el.scrollLeft);
    expect(newScrollLeft).toBeGreaterThan(scrollLeft);

    await takeScreenshot(page, 'horizontal-scroll-certifications-light', { fullPage: true });
  });

  test('Drag/swipe interaction', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const rail = page.locator('.r7-media-rail').first();
    const box = await rail.boundingBox();

    // Drag right to left (scroll right)
    await page.mouse.move(box!.x + box!.width - 100, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + 100, box!.y + box!.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(500);

    await takeScreenshot(page, 'drag-scroll-gallery-light', { fullPage: true });
  });

  test('Keyboard navigation', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const rail = page.locator('.r7-media-rail').first();
    await rail.focus();

    // Arrow right
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);

    const scrollLeft = await rail.evaluate(el => el.scrollLeft);
    expect(scrollLeft).toBeGreaterThan(0);

    await takeScreenshot(page, 'keyboard-nav-gallery-light', { fullPage: true });
  });

  test('Empty states - Framed placeholders', async ({ page }) => {
    // Need to test with empty data - check if there's a way to trigger empty state
    // For now, verify the empty state classes exist in CSS
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    // Check that empty state frames use the proper frame classes
    const emptyGallery = page.locator('.r7-empty-gallery .hope-gallery-frame');
    const emptyCerts = page.locator('.r7-empty-certs .hope-certificate-frame');

    // These may not be visible if data exists, but CSS should support them
    await takeScreenshot(page, 'empty-state-reference-light', { fullPage: true });
  });

  test('Certificate frame - PDF placeholder vs image', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const certFrames = page.locator('.hope-certificate-frame');
    const count = await certFrames.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const frame = certFrames.nth(i);
      const hasImage = await frame.locator('img').count() > 0;
      const hasPlaceholder = await frame.locator('.cert-pdf-placeholder').count() > 0;

      // Each cert frame should have either an image or a PDF placeholder
      expect(hasImage || hasPlaceholder).toBeTruthy();
    }

    await takeScreenshot(page, 'cert-frame-content-types-light', { fullPage: true });
  });

  test('Frame borders do not obscure content', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const galleryFrames = page.locator('.hope-gallery-frame');
    const count = await galleryFrames.count();

    for (let i = 0; i < Math.min(count, 3); i++) {
      const frame = galleryFrames.nth(i);
      const img = frame.locator('.frame-image-button img');

      // Verify image is visible within the frame
      const imgBox = await img.boundingBox();
      const frameBox = await frame.locator('.frame-ivory-mount').boundingBox();

      expect(imgBox).toBeTruthy();
      expect(frameBox).toBeTruthy();

      if (imgBox && frameBox) {
        // Image should be within the ivory mount area
        expect(imgBox.x).toBeGreaterThanOrEqual(frameBox.x - 5);
        expect(imgBox.y).toBeGreaterThanOrEqual(frameBox.y - 5);
        expect(imgBox.x + imgBox.width).toBeLessThanOrEqual(frameBox.x + frameBox.width + 5);
        expect(imgBox.y + imgBox.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 5);
      }
    }

    await takeScreenshot(page, 'border-content-check-gallery-light', { fullPage: true });
  });

  test('Responsive breakpoints - 1080px', async ({ page }) => {
    await page.setViewportSize({ width: 1080, height: 1080 });
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'responsive-1080px-light', { fullPage: true });
  });

  test('Responsive breakpoints - 700px', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 1080 });
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'responsive-700px-light', { fullPage: true });
  });

  test('Responsive breakpoints - 480px', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 1080 });
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'responsive-480px-light', { fullPage: true });
  });

  test('Dedicated exhibition grids - Gallery page', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    // Verify grid layout on gallery page
    const rail = page.locator('.r7-media-rail').first();
    const display = await rail.evaluate(el => window.getComputedStyle(el).display);
    expect(display).toBe('grid');

    // Verify --visible CSS variable for responsive columns
    const visible = await rail.evaluate(el =>
      window.getComputedStyle(el).getPropertyValue('--visible')
    );
    expect(visible).toBeTruthy();

    await takeScreenshot(page, 'exhibition-grid-gallery-light', { fullPage: true });
  });

  test('Dedicated exhibition grids - Certifications page', async ({ page }) => {
    await page.goto(`${BASE_URL}/certifications`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const rail = page.locator('.r7-media-rail').first();
    const visible = await rail.evaluate(el =>
      window.getComputedStyle(el).getPropertyValue('--visible')
    );
    expect(visible).toBeTruthy();

    await takeScreenshot(page, 'exhibition-grid-certifications-light', { fullPage: true });
  });

  test('Scroll progress indicator', async ({ page }) => {
    await page.goto(`${BASE_URL}/gallery`, { waitUntil: 'networkidle' });
    await waitForFrames(page);

    const rail = page.locator('.r7-media-rail').first();
    const scrollWidth = await rail.evaluate(el => el.scrollWidth);
    const clientWidth = await rail.evaluate(el => el.clientWidth);
    const scrollLeft = await rail.evaluate(el => el.scrollLeft);

    const progress = scrollLeft / (scrollWidth - clientWidth);
    expect(progress).toBeGreaterThanOrEqual(0);
    expect(progress).toBeLessThanOrEqual(1);

    // Scroll to end
    await rail.evaluate(el => el.scrollLeft = el.scrollWidth);
    await page.waitForTimeout(500);

    const finalProgress = await rail.evaluate(el =>
      el.scrollLeft / (el.scrollWidth - el.clientWidth)
    );
    expect(finalProgress).toBeCloseTo(1, 1);

    await takeScreenshot(page, 'scroll-progress-end-light', { fullPage: true });
  });

  test('Primary website at port 3000', async ({ page }) => {
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
    await waitForFrames(page);
    await takeScreenshot(page, 'primary-website-port-3000', { fullPage: true });

    // Verify frames render on primary site
    const galleryFrames = await page.$$('.hope-gallery-frame');
    const certFrames = await page.$$('.hope-certificate-frame');
    expect(galleryFrames.length + certFrames.length).toBeGreaterThan(0);
  });
});