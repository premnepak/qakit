// @ts-check
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

const POPUP_URL = pathToFileURL(path.resolve(__dirname, '../src/popup.html')).href;

test.describe('Page Metadata UI', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const store = { qa_tools_settings: { theme: 'light' } };
      const mockMeta = {
        title: 'QAKit <Test> Page Title',
        url: 'https://example.com/products/widget',
        desc: 'A concise meta description for testing SEO SERP previews.',
        keywords: 'qa, testing, seo',
        author: 'QAKit',
        ogTitle: 'QAKit Social Title',
        ogImage: 'https://example.com/og.png',
        ogType: 'website',
        canonical: 'https://example.com/products/widget',
        robots: 'index, follow',
        viewport: 'width=device-width, initial-scale=1',
        charset: 'UTF-8',
        lang: 'en',
        h1s: ['Main Product Heading'],
        links: 24,
        images: 8,
        scripts: 5,
        og: { title: 'QAKit Social Title', description: 'Social desc', image: 'https://example.com/og.png' },
        twitter: { card: 'summary_large_image', site: '@qakit' },
        jsonLd: [{ '@context': 'https://schema.org', '@type': 'Product', name: 'Widget' }],
        allMeta: [
          { name: 'description', content: 'A concise meta description for testing SEO SERP previews.' },
          { name: 'robots', content: 'index, follow' },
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
          },
          onChanged: { addListener: () => {} },
        },
        tabs: {
          get: id => Promise.resolve({ id, url: 'https://example.com/products/widget', title: 'Widget' }),
          query: () => Promise.resolve([{ id: 101, url: 'https://example.com/products/widget', title: 'Widget' }]),
          sendMessage: () => Promise.resolve(),
        },
        scripting: {
          executeScript: () => Promise.resolve([{ result: mockMeta }]),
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

  test('renders SERP & OG previews, stats strip, JSON-LD, and live filter', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(`${POPUP_URL}?workspace=panel&panel=pagetools&sub=meta&target=101`);

    const content = page.getByTestId('meta-content');
    await expect(page.getByTestId('panel-nav-pagetools')).toBeHidden();
    await expect(content).toContainText('Google Search');
    await expect(content).toContainText('Open Graph / Social');
    await expect(content.locator('.meta-serp-title').first()).toContainText('QAKit <Test> Page Title');
    await expect(content.locator('.meta-stat-tile')).toHaveCount(4);
    const issuesBar = content.getByTestId('meta-issues-bar');
    await expect(issuesBar).toBeVisible();
    await issuesBar.locator('summary').click();
    await expect(issuesBar).toContainText('Title too short');
    await expect(issuesBar).toContainText('Description too short');
    await expect(content).toContainText('Structured Data (JSON-LD)');

    // Copy & Export buttons are enabled after load
    await expect(page.getByTestId('meta-copy-btn')).toBeEnabled();
    await expect(page.getByTestId('meta-export-btn')).toBeEnabled();

    // Live filter narrows down tag rows while keeping page previews, stats & health fixed
    const summaryFixed = content.getByTestId('meta-summary-fixed');
    const summaryBoxBefore = await summaryFixed.boundingBox();
    await page.getByTestId('meta-search-input').fill('twitter:');
    const tagsScroll = content.getByTestId('meta-tags-scroll');
    await expect(tagsScroll).toContainText('Twitter Card');
    await expect(tagsScroll).not.toContainText('Core SEO');
    await expect(summaryFixed).toContainText('Google Search');
    await expect(summaryFixed).toContainText('Open Graph / Social');
    await expect(summaryFixed.locator('.meta-stat-tile')).toHaveCount(4);
    await expect(summaryFixed.getByTestId('meta-issues-bar')).toBeVisible();
    await expect(summaryFixed.getByTestId('meta-issues-bar')).toContainText('Title too short');

    // Clear filter and verify summary stays fixed when scrolling tags
    await page.getByTestId('meta-search-input').fill('');
    await tagsScroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const summaryBoxAfter = await summaryFixed.boundingBox();
    expect(summaryBoxAfter?.y).toBe(summaryBoxBefore?.y);
  });

  test('aligns row Copy button on the right in extension popup mode', async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 600 });
    await page.goto(`${POPUP_URL}`);
    await page.getByTestId('home-tile-metadata').click();

    const firstRow = page.getByTestId('meta-content-2').locator('.meta-row').first();
    await expect(firstRow).toBeVisible();
    const rowBox = await firstRow.boundingBox();
    const copyBox = await firstRow.locator('.meta-row-copy').boundingBox();
    expect(rowBox).not.toBeNull();
    expect(copyBox).not.toBeNull();
    // Copy button sits on the right side of the row, not wrapped to the left
    expect((copyBox?.x || 0)).toBeGreaterThan((rowBox?.x || 0) + (rowBox?.width || 0) * 0.6);
  });
});
