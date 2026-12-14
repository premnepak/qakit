// @ts-check
const { test, expect } = require('./fixtures');
const http = require('http');

test.describe('Unified Network Intercept Log', () => {
  test('logs page-interceptor and DNR rules with filtering, inspector, pause, and clear', async ({ context, extensionId, popupPage }) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/api/echo') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ echoed: body }));
        });
        return;
      }
      if (req.url === '/api/slow') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ slow: true }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<!doctype html><html><body><h1>Intercept Log Test</h1></body></html>');
    });

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Seed 4 different rule types via unified rules API in popupPage
      await popupPage.waitForFunction(() => typeof window.qakitUnifiedRulesApi === 'object');
      await popupPage.evaluate(async (origin) => {
        const rules = [
          {
            id: 'ilog_mock_1',
            name: 'Mock Status Rule',
            type: 'mock-response',
            enabled: true,
            source: { urlPattern: `${origin}/api/mocked`, matchType: 'exact' },
            action: { responseStatus: 201, responseBody: JSON.stringify({ ok: true, mocked: 1 }), contentType: 'application/json' },
          },
          {
            id: 'ilog_reqbody_1',
            name: 'Override Echo Body',
            type: 'modify-request-body',
            enabled: true,
            source: { urlPattern: `${origin}/api/echo`, matchType: 'exact' },
            action: { body: JSON.stringify({ injected: true }) },
          },
          {
            id: 'ilog_delay_1',
            name: 'Slow Endpoint Delay',
            type: 'delay-request',
            enabled: true,
            source: { urlPattern: `${origin}/api/slow`, matchType: 'exact' },
            action: { delayMs: 80 },
          },
          {
            id: 'ilog_block_1',
            name: 'Block Tracker DNR',
            type: 'cancel-request',
            enabled: true,
            source: { urlPattern: `${origin}/blocked.js`, matchType: 'exact' },
            action: {},
          },
        ];
        for (const r of rules) {
          await window.qakitUnifiedRulesApi.upsert(r);
        }
      }, baseUrl);

      // Open target page and wait for network-interceptor.js + unified rules injection
      const appPage = await context.newPage();
      await appPage.goto(baseUrl, { waitUntil: 'load' });
      await appPage.waitForFunction(() =>
        window.__qNetInterceptorInstalled === true &&
        Array.isArray(window.__qUnifiedNetworkRules) &&
        window.__qUnifiedNetworkRules.length >= 3
      );

      await appPage.evaluate(async (origin) => {
        await fetch(`${origin}/api/mocked`);
        await fetch(`${origin}/api/echo`, { method: 'POST', body: '{"orig":1}' });
        await fetch(`${origin}/api/slow`);
        await fetch(`${origin}/blocked.js`).catch(() => {});
      }, baseUrl);

      // Open Workspace -> Intercept Log
      const wsPage = await context.newPage();
      await wsPage.goto(`chrome-extension://${extensionId}/workspace.html#intercept-log`);
      await expect(wsPage.getByTestId('ws-nav-intercept-log')).toHaveClass(/active/);

      const frame = wsPage.frameLocator('[data-testid="workspace-page"]');
      await expect(frame.getByTestId('panel-intercept-log')).toHaveClass(/active/);

      // Verify all 11 rule types exist in the filter dropdown
      const optionCount = await frame.getByTestId('ilog-type-filter').locator('option').count();
      expect(optionCount).toBe(12); // "All Rule Types (11)" + 11 rule types

      // Wait for all 4 intercepts to appear
      await expect(frame.getByTestId('ilog-row')).toHaveCount(4, { timeout: 5000 });
      const listText = await frame.getByTestId('ilog-list').innerText();
      expect(listText).toContain('Mock Status Rule');
      expect(listText).toContain('Override Echo Body');
      expect(listText).toContain('Slow Endpoint Delay');
      expect(listText).toContain('Block Tracker DNR');

      // Click the Mock Status Rule row and inspect Detail Drawer tabs
      await frame.getByTestId('ilog-row').filter({ hasText: 'Mock Status Rule' }).first().click();
      await expect(frame.getByTestId('ilog-detail')).toContainText('Mock Status Rule');
      await frame.getByTestId('ilog-detail').getByRole('tab', { name: 'Changes' }).click();
      await expect(frame.getByTestId('ilog-detail')).toContainText('Mocked 201');
      await frame.getByTestId('ilog-detail').getByRole('tab', { name: 'Payload' }).click();
      await expect(frame.getByTestId('ilog-payload-pre')).toContainText('"mocked": 1');

      // Filter by Blocked summary pill
      await frame.getByTestId('ilog-pill-blocked').click();
      await expect(frame.getByTestId('ilog-row')).toHaveCount(1);
      await expect(frame.getByTestId('ilog-row').first()).toContainText('Block Tracker DNR');

      // Reset via clicking Blocked pill again
      await frame.getByTestId('ilog-pill-blocked').click();
      await expect(frame.getByTestId('ilog-row')).toHaveCount(4);

      // Test Pause & Resume buffering
      await frame.getByTestId('ilog-pause-btn').click();
      await expect(frame.getByTestId('ilog-pause-btn')).toContainText('Resume');
      await appPage.evaluate(async (origin) => {
        await fetch(`${origin}/api/mocked`);
      }, baseUrl);
      await expect(frame.getByTestId('ilog-pause-btn')).toContainText('(+1)', { timeout: 4000 });
      await frame.getByTestId('ilog-pause-btn').click();
      await expect(frame.getByTestId('ilog-row')).toHaveCount(5);

      // Test Clear
      await frame.getByTestId('ilog-clear-btn').click();
      await expect(frame.getByTestId('ilog-empty')).toBeVisible();

      await wsPage.close();
      await appPage.close();
    } finally {
      server.close();
    }
  });
});
