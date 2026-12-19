// @ts-check
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

const POPUP_URL = pathToFileURL(path.resolve(__dirname, '../src/popup.html')).href;

test.describe('Page Audit UI — Dashboard & New Checks', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const store = { qa_tools_settings: { theme: 'light' } };
      const mockAuditPayload = {
        url: 'https://example.com/landing',
        title: 'Example Landing',
        links: [],
        brokenImages: [],
        spellWords: [],
        perf: { lcp: 1400, fcp: 900, cls: 0.04, ttfb: 180, domNodes: 320 },
        security: { isHTTPS: true, mixedContent: [], unsafeBlankLinks: [], missingHeaders: [] },
        a11y: [
          { type: 'warn', msg: 'Viewport disables pinch-to-zoom', detail: 'user-scalable=no' },
          { type: 'warn', msg: 'Missing DOCTYPE declaration', detail: 'Page may render in Quirks Mode' },
          { type: 'info', msg: 'Heading hierarchy skipped (H1→H3)', detail: 'Avoid skipping heading levels' },
          { type: 'info', msg: '2 image(s) missing width/height attributes', detail: 'Explicit dimensions prevent CLS' },
        ],
      };

      window.chrome = {
        storage: {
          local: {
            get: (keys, cb) => {
              const list = Array.isArray(keys) ? keys : (typeof keys === 'string' ? [keys] : Object.keys(store));
              const res = {};
              list.forEach(k => { if (k in store) res[k] = store[k]; });
              if (typeof cb === 'function') cb(res);
              return Promise.resolve(res);
            },
            set: obj => {
              Object.assign(store, obj || {});
              return Promise.resolve();
            },
            remove: () => Promise.resolve(),
          },
          onChanged: { addListener: () => {} },
        },
        tabs: {
          get: id => Promise.resolve({ id, url: 'https://example.com/landing', title: 'Example Landing' }),
          query: () => Promise.resolve([{ id: 101, url: 'https://example.com/landing', title: 'Example Landing' }]),
          sendMessage: () => Promise.resolve(),
        },
        cookies: {
          getAll: () => Promise.resolve([]),
        },
        scripting: {
          executeScript: () => Promise.resolve([{ result: mockAuditPayload }]),
        },
        runtime: {
          id: 'mock-ext-id',
          getURL: p => p,
          getManifest: () => ({ version: '2.0.0' }),
          sendMessage: (_msg, cb) => {
            if (typeof cb === 'function') cb({ events: [], paused: false });
            return Promise.resolve();
          },
          onMessage: { addListener: () => {} },
        },
      };
    });
  });

  test('renders modern score dashboard, CWV strip, and new A11y checks', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(`${POPUP_URL}?workspace=panel&panel=audit&target=101`);

    await expect(page.getByTestId('audit-scan-status')).toBeVisible();
    await page.getByTestId('audit-run-btn').click();

    const content = page.getByTestId('audit-content');
    await expect(content.locator('.audit-score-dashboard')).toBeVisible();
    await expect(content.locator('.audit-overall-card')).toBeVisible();
    await expect(content.locator('.audit-score-card')).toHaveCount(3);
    await expect(content.locator('.audit-cwv-pill')).toHaveCount(4);

    // Overview dashboard + summary chips stay fixed while scrolling details
    const overviewFixed = content.getByTestId('audit-overview-fixed');
    const overviewScroll = content.getByTestId('audit-overview-scroll');
    await expect(overviewFixed).toBeVisible();
    await expect(overviewScroll).toBeVisible();
    const fixedBefore = await overviewFixed.boundingBox();
    await overviewScroll.evaluate(el => { el.scrollTop = 200; });
    const fixedAfter = await overviewFixed.boundingBox();
    expect(fixedAfter?.y).toBe(fixedBefore?.y);

    // Switch to A11y tab and verify new checks appear
    await page.getByTestId('audit-subtab-a11y').click();
    const a11yPanel = page.getByTestId('audit-a11y-content');
    await expect(a11yPanel).toBeVisible();
    await expect(a11yPanel).toContainText('Viewport disables pinch-to-zoom');
    await expect(a11yPanel).toContainText('Missing DOCTYPE declaration');
    await expect(a11yPanel).toContainText('Heading hierarchy skipped');
    await expect(a11yPanel).toContainText('missing width/height');

    // Verify audit page header has a card border, full labels in workspace mode, and subtabs are prominent
    await expect(page.getByTestId('audit-subtab-perf').locator('.audit-label-ws')).toBeVisible();
    await expect(page.getByTestId('audit-subtab-perf').locator('.audit-label-ws')).toHaveText('Performance');
    await expect(page.getByTestId('audit-subtab-perf').locator('.audit-label-popup')).toBeHidden();
    await expect(content.locator('.audit-score-card').first()).toContainText('Performance');
    await expect(page.getByTestId('audit-subtab-a11y').locator('.audit-label-ws')).toBeVisible();
    await expect(page.getByTestId('audit-subtab-a11y').locator('.audit-label-ws')).toHaveText('Accessibility');
    await expect(page.getByTestId('audit-subtab-a11y').locator('.audit-label-popup')).toBeHidden();
    await expect(content.locator('.audit-score-card').nth(2)).toContainText('Accessibility');
    const headerBorder = await page.getByTestId('audit-page-header').evaluate(el => getComputedStyle(el).borderTopWidth);
    expect(headerBorder).toBe('1px');
    const tabBarBorder = await page.getByTestId('audit-subtab-bar').evaluate(el => getComputedStyle(el).borderTopWidth);
    expect(tabBarBorder).toBe('1px');
    const activeTabBg = await page.getByTestId('audit-subtab-a11y').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(activeTabBg).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('allows closing the Local AI Summary panel', async ({ page }) => {
    await page.addInitScript(() => {
      window.LanguageModel = {
        availability: () => Promise.resolve('available'),
        create: () => Promise.resolve({
          prompt: () => Promise.resolve('- Fix missing headers\n- Check contrast'),
          destroy: () => {},
        }),
      };
    });
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(`${POPUP_URL}?workspace=panel&panel=audit&target=101`);

    await page.getByTestId('audit-run-btn').click();
    const summaryBtn = page.locator('#auditAiSummaryBtn');
    await expect(summaryBtn).toBeVisible();
    await summaryBtn.click();

    const summaryOut = page.getByTestId('audit-ai-summary-out');
    await expect(summaryOut).toBeVisible();
    await expect(summaryOut).toContainText('Fix missing headers');

    await page.getByTestId('audit-ai-summary-close').click();
    await expect(summaryOut).toBeHidden();
  });
});
