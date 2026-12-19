// @ts-check
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

const POPUP_URL = pathToFileURL(path.resolve(__dirname, '../src/popup.html')).href;

test.describe('Analytics Panel UI — Filtering, Pause/Resume, and JSON Highlighting', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__sentMessages = [];
      const mockEvents = [
        {
          seq: 1,
          tabId: 101,
          event: 'page_view',
          category: 'GA4',
          timestamp: Date.now(),
          url: 'https://www.example.com/deals?utm_source=google&utm_medium=cpc&utm_campaign=very_long_campaign_name_that_should_truncate_cleanly',
          data: {
            event: 'page_view',
            count: 3,
            active: true,
            extra: '{"nested":"ok"}',
          },
        },
        {
          seq: 2,
          tabId: 202,
          event: 'other_tab_event',
          category: 'GTM',
          timestamp: Date.now(),
          url: 'https://other.example.org/',
          data: { event: 'other_tab_event' },
        },
      ];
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
          get: id => Promise.resolve({ id, url: 'https://www.example.com/deals', title: 'Deals' }),
          query: () => Promise.resolve([{ id: 101, url: 'https://www.example.com/deals', title: 'Deals' }]),
          sendMessage: (_tabId, msg) => {
            window.__sentMessages.push({ target: 'tab', msg });
            return Promise.resolve();
          },
        },
        runtime: {
          id: 'mock-ext-id',
          getURL: p => p,
          getManifest: () => ({ version: '2.0.0' }),
          sendMessage: (msg, cb) => {
            window.__sentMessages.push({ target: 'runtime', msg });
            if (msg.action === 'GET_EVENTS' && typeof cb === 'function') {
              cb({ events: mockEvents, paused: false });
            }
            return Promise.resolve();
          },
          onMessage: { addListener: () => {} },
        },
      };
    });
  });

  test('filters events by top page selector target tab, toggles Pause/Resume, and color-codes JSON', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 750 });
    await page.goto(`${POPUP_URL}?workspace=panel&panel=ddl&target=101`);

    const entries = page.locator('#ddlList .ddl-entry');
    const allTabsToggle = page.getByTestId('ddl-all-tabs-toggle');

    // Default on page load: "All tabs" is checked and shows events from all tabs
    await expect(allTabsToggle).toBeChecked();
    await expect(entries).toHaveCount(2);
    await expect(page.locator('#ddlList')).toContainText('other_tab_event');

    // Unchecking "All tabs" (or selecting a page) filters to target tab 101 only
    await allTabsToggle.uncheck();
    await expect(entries).toHaveCount(1);
    await expect(entries.first()).toContainText('page_view');
    await expect(page.locator('#ddlList')).not.toContainText('other_tab_event');

    // Expand JSON on page_view and verify syntax color-coding + nested JSON parsing
    await entries.first().locator('.ddl-toggle').click();
    const fullPre = entries.first().locator('.ddl-full');
    await expect(fullPre).toBeVisible();
    await expect(fullPre.locator('.ddl-json-k').first()).toBeVisible();
    await expect(fullPre.locator('.ddl-json-s').first()).toBeVisible();
    await expect(fullPre.locator('.ddl-json-n').first()).toBeVisible();
    await expect(fullPre.locator('.ddl-json-bt').first()).toBeVisible();
    await expect(fullPre.locator('.ddl-json-brace').first()).toBeVisible();
    await expect(fullPre).toContainText('"nested"');

    // Re-checking "All tabs" shows all tabs again
    await allTabsToggle.check();
    await expect(entries).toHaveCount(2);

    // Pause and Resume toggle sends STATUS to background and updates label
    const pauseBtn = page.getByTestId('pause-btn');
    await expect(pauseBtn).toContainText('Pause');
    await pauseBtn.click();
    await expect(pauseBtn).toContainText('Resume');
    await pauseBtn.click();
    await expect(pauseBtn).toContainText('Pause');

    const statusMsgs = await page.evaluate(() =>
      window.__sentMessages.filter(m => m.target === 'runtime' && m.msg.action === 'STATUS').map(m => m.msg.paused)
    );
    expect(statusMsgs).toEqual([true, false]);
  });

  test('keeps Analytics header layout intact when an event name is very long', async ({ page }) => {
    const longEvent = 'https://www.freestylelibre.com.au/customer/account/login/referer/aHR0cHM6Ly93d3cuZnJlZXN0eWxlbGlicmUuY29tLmF1L2ZyZWVzdHlsZWxpYnJlMi10cmlhbC8%3D/';
    await page.addInitScript((evtName) => {
      const origSend = window.chrome.runtime.sendMessage;
      window.chrome.runtime.sendMessage = (msg, cb) => {
        if (msg.action === 'GET_EVENTS' && typeof cb === 'function') {
          cb({
            events: [
              {
                seq: 14,
                tabId: 101,
                event: evtName,
                category: 'Adobe',
                timestamp: Date.now(),
                url: 'https://www.freestylelibre.com.au/freestylelibre2-trial#trialnow-anchor',
                data: { linkName: evtName, linkType: 'o' },
              },
            ],
            paused: false,
          });
          return Promise.resolve();
        }
        return origSend(msg, cb);
      };
    }, longEvent);

    await page.setViewportSize({ width: 1100, height: 750 });
    await page.goto(`${POPUP_URL}?workspace=panel&panel=ddl&target=101`);

    const typeFilter = page.getByTestId('ddl-event-type-filter');
    await typeFilter.selectOption(longEvent);

    await expect(typeFilter).toHaveAttribute('title', longEvent);
    const box = await typeFilter.boundingBox();
    expect(box).not.toBeNull();
    expect(box.width).toBeLessThanOrEqual(220);

    // Header stays compact on a single row at 1100px width
    const headBox = await page.locator('.pt-ddl-head').boundingBox();
    const searchBox = await page.locator('.ddl-search-wrap').boundingBox();
    const platformBox = await page.getByTestId('ddl-platform-filter').boundingBox();
    expect(headBox.height).toBeLessThanOrEqual(64);
    expect(Math.abs(searchBox.y - box.y)).toBeLessThanOrEqual(4);
    expect(Math.abs(platformBox.y - box.y)).toBeLessThanOrEqual(4);
  });
});
