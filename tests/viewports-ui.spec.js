// @ts-check
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

const POPUP_URL = pathToFileURL(path.resolve(__dirname, '../src/popup.html')).href;

test.describe('Viewports UI', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const store = { qa_tools_settings: { theme: 'light' } };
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
          get: id => Promise.resolve({ id, url: 'https://example.com', title: 'Example' }),
          query: () => Promise.resolve([{ id: 101, url: 'https://example.com', title: 'Example' }]),
          sendMessage: () => Promise.resolve(),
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

  test('renders device icons, rotates orientation, adds custom viewport, and resets defaults', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(`${POPUP_URL}?workspace=panel&panel=pagetools&sub=responsive&target=101`);

    const list = page.getByTestId('vp-preset-list');
    await expect(list.locator('.vp-item').first()).toBeVisible();
    const initialCount = await list.locator('.vp-item').count();
    expect(initialCount).toBeGreaterThan(2);

    // Device icon badge present and device name has generous width
    await expect(list.locator('.vp-dev-icon[data-dev="mobile"]').first()).toBeVisible();
    const nameBox = await list.locator('.vp-name-in').first().boundingBox();
    expect(nameBox?.width).toBeGreaterThan(120);

    // Rotate first viewport swaps W and H (and re-sorts by width)
    const firstItem = list.locator('.vp-item').first();
    const wBefore = await firstItem.locator('.vp-dim-in').nth(0).inputValue();
    const hBefore = await firstItem.locator('.vp-dim-in').nth(1).inputValue();
    await firstItem.locator('.vp-item-rotate').click();
    const rotatedRow = list.locator('.vp-item').filter({ has: page.locator(`input.vp-dim-in[value="${hBefore}"]`) }).first();
    await expect(list.locator('.vp-item')).toHaveCount(initialCount);
    const hasSwapped = await list.locator('.vp-item').evaluateAll((rows, [w, h]) =>
      rows.some(r => {
        const ins = r.querySelectorAll('.vp-dim-in');
        return ins[0]?.value === h && ins[1]?.value === w;
      }), [wBefore, hBefore]
    );
    expect(hasSwapped).toBe(true);

    // Add custom viewport
    await page.getByTestId('vp-new-name').fill('Custom QA');
    await page.getByTestId('vp-new-w').fill('412');
    await page.getByTestId('vp-new-h').fill('915');
    await page.getByTestId('vp-add-btn').click();
    await expect(list.locator('.vp-item')).toHaveCount(initialCount + 1);

    // Reset restores defaults
    await page.getByTestId('vp-reset-btn').click();
    await expect(list.locator('.vp-item')).toHaveCount(initialCount);
  });
});
