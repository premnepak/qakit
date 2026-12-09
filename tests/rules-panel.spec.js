// @ts-check
const { test, expect } = require('./fixtures');
const { PopupPage } = require('./pages/popup-page');
const http = require('http');

async function openRulesPanel(popup, restored = false) {
  if (!restored) await popup.homeTile('rules').click();
  await expect(popup.panel('rules')).toHaveClass(/active/);
  await popup.rulesManageSummary.click();
  await expect(popup.rulesList).toBeVisible();
  await popup.page.waitForFunction(() => typeof window.qakitUnifiedRulesApi === 'object');
  await popup.rulesRefresh.click();
  await expect(popup.rulesStatus).toHaveText(/\d+ rules · \d+ shown/);
}

async function createBlockRule(popup, pattern, group) {
  await popup.ruleType('cancel-request').click();
  await popup.rulesBlockPattern.fill(pattern);
  await popup.rulesBlockMatchType.selectOption('wildcard');
  await popup.rulesBuilderSummary.click();
  await popup.rulesBlockGroupId.fill(group);
  await popup.rulesQuickCreate.click();
  await expect(popup.rulesBlockPattern).toHaveValue('');
}

test('opens Network Rules in the workspace with shared rules', async ({ popup, popupPage, context }) => {
  await openRulesPanel(popup);
  const launcher = popupPage.getByTestId('rules-open-window-btn');
  await expect(launcher).toHaveText('↗ Open in Workspace');
  const launcherBox = await launcher.boundingBox();
  const headingBox = await popupPage.getByTestId('rules-composer-block').locator('span').first().boundingBox();
  expect(launcherBox.y).toBeLessThan(headingBox.y + headingBox.height);
  const [page] = await Promise.all([
    context.waitForEvent('page'),
    launcher.click(),
  ]);
  await expect(page).toHaveURL(/workspace\.html.*#rules$/);
  const frame = page.frameLocator('[data-testid="workspace-page"]');
  await expect(frame.getByTestId('rules-open-window-btn')).toBeHidden();
  await page.getByTestId('ws-nav-rule-cancel-request').click();
  await frame.getByTestId('workspace-rule-name').fill('Workspace block rule');
  await frame.getByTestId('workspace-rule-urlPattern').fill('*://example.com/workspace-rule/*');
  await frame.getByTestId('rules-workspace-save-btn').click();
  await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule saved and enabled.');
  await popup.rulesRefresh.click();
  await expect(popup.rulesListEntries.filter({ hasText: 'workspace-rule' }).first()).toBeVisible();
  await page.close();
});

test('workspace rules rewrite URLs and modify Fetch/XHR traffic', async ({ popupPage, context }) => {
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      requests.push({
        url: req.url,
        userAgent: req.headers['user-agent'],
        body: Buffer.concat(chunks).toString(),
      });
      res.setHeader('content-type', req.url.startsWith('/response') ? 'text/plain' : 'application/json');
      res.end(req.url.startsWith('/body')
        ? Buffer.concat(chunks).toString()
        : req.url.startsWith('/response') ? 'original-response' : req.url);
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await context.newPage();

  try {
    await page.goto(origin);
    await popupPage.evaluate(async origin => {
      const base = {
        enabled: true,
        priority: 100,
        groupId: 'workspace-integration',
        source: { matchType: 'wildcard', requestType: 'all' },
        metadata: { source: 'workspace-integration-test' },
      };
      const rules = [
        {
          ...base,
          type: 'replace-string',
          name: 'URL replacement integration',
          source: { ...base.source, matchType: 'regex', urlPattern: `^${origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/legacy/(.*)$` },
          action: { replacement: `${origin}/rewritten/$1` },
        },
        {
          ...base,
          type: 'query-param',
          name: 'Query parameter integration',
          source: { ...base.source, urlPattern: `${origin}/query*` },
          action: { queryMode: 'set', paramName: 'mode', paramValue: 'workspace' },
        },
        {
          ...base,
          type: 'user-agent',
          name: 'User-Agent integration',
          source: { ...base.source, urlPattern: `${origin}/agent*` },
          action: { userAgent: 'QAKitQA/1.0' },
        },
        {
          ...base,
          type: 'cancel-request',
          name: 'Exact URL integration',
          source: { ...base.source, matchType: 'exact', urlPattern: `${origin}/exact-block` },
          action: {},
        },
        {
          ...base,
          type: 'modify-request-body',
          name: 'Request body integration',
          source: { ...base.source, urlPattern: `${origin}/body*`, requestType: 'xhr' },
          action: { body: 'rewritten-body' },
        },
        {
          ...base,
          type: 'modify-api-response',
          name: 'API response integration',
          source: { ...base.source, urlPattern: `${origin}/response*`, requestType: 'xhr' },
          action: { responseStatus: 201, contentType: 'text/plain', responseBody: 'rewritten-response' },
        },
        {
          ...base,
          type: 'modify-api-response',
          name: 'Local API response integration',
          source: { ...base.source, urlPattern: `${origin}/local*`, requestType: 'xhr' },
          action: { responseStatus: 202, contentType: 'application/json', responseBody: '{"local":true}', serveLocally: true },
        },
        {
          ...base,
          type: 'delay-request',
          name: 'Delay integration',
          source: { ...base.source, urlPattern: `${origin}/delay*`, requestType: 'xhr' },
          action: { delayMs: 150 },
        },
      ];
      const result = await chrome.runtime.sendMessage({
        action: 'IMPORT_UNIFIED_RULES',
        strategy: 'merge',
        pack: { schema: 'qakit-unified-rules', rules },
      });
      if (!result?.ok) throw new Error(result?.error || 'Could not import integration rules');
    }, origin);

    await expect.poll(() => page.evaluate(() => window.__qNetInterceptorInstalled === true)).toBe(true);
    const response = await page.evaluate(async url => (await fetch(url)).text(), `${origin}/legacy/item`);
    expect(response).toBe('/rewritten/item');
    const queryResponse = await page.evaluate(async url => (await fetch(url)).text(), `${origin}/query?keep=1`);
    expect(queryResponse).toBe('/query?keep=1&mode=workspace');
    const exactMatchResult = await page.evaluate(async origin => {
      const exactBlocked = await fetch(origin + '/exact-block').then(() => false, () => true);
      const queryVariant = await fetch(origin + '/exact-block?query=1').then(response => response.text());
      return { exactBlocked, queryVariant };
    }, origin);
    expect(exactMatchResult).toEqual({ exactBlocked: true, queryVariant: '/exact-block?query=1' });
    await page.evaluate(async url => fetch(url), `${origin}/agent`);
    expect(requests.find(request => request.url === '/agent').userAgent).toBe('QAKitQA/1.0');

    const fetchBody = await page.evaluate(async url => {
      const response = await fetch(url, { method: 'POST', body: 'original-body' });
      return { body: await response.text(), sent: response.status };
    }, '/body');
    expect(fetchBody.body).toBe('rewritten-body');
    expect(requests.find(request => request.url === '/body').body).toBe('rewritten-body');

    const xhrBody = await page.evaluate(url => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.onload = () => resolve(xhr.responseText);
      xhr.onerror = reject;
      xhr.send('original-xhr-body');
    }), '/body');
    expect(xhrBody).toBe('rewritten-body');
    expect(requests.filter(request => request.url === '/body').at(-1).body).toBe('rewritten-body');

    const fetchResponse = await page.evaluate(async url => {
      const response = await fetch(url);
      return { body: await response.text(), status: response.status, contentType: response.headers.get('content-type') };
    }, `${origin}/response`);
    expect(fetchResponse).toEqual({ body: 'rewritten-response', status: 201, contentType: 'text/plain' });

    const xhrResponse = await page.evaluate(url => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.onload = () => resolve({ body: xhr.responseText, status: xhr.status, contentType: xhr.getResponseHeader('content-type') });
      xhr.onerror = reject;
      xhr.send();
    }), `${origin}/response`);
    expect(xhrResponse).toEqual({ body: 'rewritten-response', status: 201, contentType: 'text/plain' });

    const localFetch = await page.evaluate(async url => {
      const response = await fetch(url);
      return { body: await response.text(), status: response.status };
    }, '/local-fetch');
    expect(localFetch).toEqual({ body: '{"local":true}', status: 202 });
    const localXhr = await page.evaluate(url => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.onload = () => resolve({ body: xhr.responseText, status: xhr.status });
      xhr.onerror = reject;
      xhr.send();
    }), '/local-xhr');
    expect(localXhr).toEqual({ body: '{"local":true}', status: 202 });
    expect(requests.some(request => request.url.startsWith('/local-'))).toBe(false);

    const elapsed = await page.evaluate(async url => {
      const start = performance.now();
      await fetch(url);
      return performance.now() - start;
    }, '/delay');
    expect(elapsed).toBeGreaterThanOrEqual(120);
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

for (const ruleCount of [2, 20]) {
  test(`Rules panel scrolls to all details with ${ruleCount} existing rules`, async ({ popup, popupPage }) => {
    await popupPage.setViewportSize({ width: 420, height: 600 });
    await popupPage.evaluate(async (count) => {
      for (let i = 0; i < count; i++) {
        const result = await chrome.runtime.sendMessage({
          action: 'UPSERT_UNIFIED_RULE',
          rule: {
            id: `scroll-rule-${i}`,
            name: `Scroll rule ${i}`,
            type: 'cancel-request',
            enabled: false,
            priority: i + 1,
            groupId: 'scroll-test',
            source: { urlPattern: `*://example.com/scroll-${i}/*`, matchType: 'wildcard' },
            action: {},
          },
        });
        if (!result?.ok) throw new Error(result?.error || 'Failed to seed rules');
      }
    }, ruleCount);
    await openRulesPanel(popup);
    await expect(popup.rulesList.locator(':scope > div')).toHaveCount(ruleCount);

    // Expanded creation controls must not trap the rules below the footer.
    await popup.ruleType('modify-header').click();
    await popupPage.getByTestId('rules-builder-headers').locator('summary').click();
    const scrollArea = popupPage.getByTestId('panel-rules').locator('> .net-panel');
    await scrollArea.evaluate(el => { el.scrollTop = 0; });
    const bounds = await scrollArea.boundingBox();
    if (!bounds) throw new Error('Rules panel has no visible scroll area');
    await popupPage.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await popupPage.mouse.wheel(0, 5000);
    await expect.poll(() => scrollArea.evaluate(el => el.scrollTop)).toBeGreaterThan(0);

    const lastRule = popup.rulesList.locator(':scope > div').last();
    const lastRuleFullyVisible = () => lastRule.evaluate(el => {
      const area = el.closest('.net-panel');
      if (!area) throw new Error('Rule has no scroll container');
      const viewport = area.getBoundingClientRect();
      const rule = el.getBoundingClientRect();
      return rule.top >= viewport.top && rule.bottom <= viewport.bottom;
    });
    await expect.poll(lastRuleFullyVisible).toBe(true);
    await expect(lastRule).toContainText(`name=Scroll rule ${ruleCount - 1}`);
    await lastRule.getByTestId('rules-select').check();
    await expect(popup.rulesSelectedCount).toHaveText(/selected=1/);
    await popup.rulesDisableSelected.scrollIntoViewIfNeeded();
    await expect(popup.rulesDisableSelected).toBeInViewport();
    await lastRule.getByTestId('rules-edit').click();
    await expect(popupPage.getByTestId('rules-edit-modal')).toBeVisible();
    await expect(popupPage.getByTestId('rules-edit-pattern')).toHaveValue(`*://example.com/scroll-${ruleCount - 1}/*`);
    await popupPage.getByTestId('rules-edit-cancel-btn').click();

    await popup.rulesManageSummary.click();
    await expect(popup.rulesList).toBeHidden();
    await popup.rulesManageSummary.click();
    await popupPage.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await popupPage.mouse.wheel(0, 5000);
    await expect.poll(lastRuleFullyVisible).toBe(true);
  });
}

test('Rules panel smoke: create, duplicate, select, bulk toggle', async ({ popup }) => {
  await openRulesPanel(popup);

  // Reset visible filters for deterministic matching.
  await popup.rulesFilterText.fill('');
  await popup.rulesFilterType.selectOption('all');
  await popup.rulesSortBy.selectOption('priority-asc');
  const allChip = popup.ruleGroup('all');
  if (await allChip.count()) await allChip.first().click();

  // Create a cancel-request rule via quick create.
  const unique = 'pw-smoke-' + Date.now();
  const uniquePattern = `*://example.com/${unique}/*`;
  await createBlockRule(popup, uniquePattern, 'pw-group');
  await expect(popup.rulesComposer).toBeVisible();
  await popup.rulesRefresh.click();

  const createdRule = popup.rulesListEntries.filter({ hasText: unique }).first();
  await expect(createdRule).toBeVisible();

  // Duplicate and verify copy appears.
  await createdRule.locator('.rules-clone').click();
  await expect(popup.rulesListEntries.filter({ hasText: uniquePattern + ' (copy)' }).first()).toBeVisible();

  // Select original + copy and disable selected rules.
  const originalCheckbox = createdRule.locator('.rules-select');
  await originalCheckbox.check();

  const copyRule = popup.rulesListEntries.filter({ hasText: uniquePattern + ' (copy)' }).first();
  await copyRule.locator('.rules-select').check();

  await popup.rulesDisableSelected.click();

  // Both selected rules should now offer Enable button.
  await expect(createdRule.locator('.rules-toggle')).toHaveText(/Enable/);
  await expect(copyRule.locator('.rules-toggle')).toHaveText(/Enable/);

  // Selected counter should remain at 2 until changed.
  await expect(popup.rulesSelectedCount).toHaveText(/selected=2/);
});

test('Rules panel keeps filter prefs across popup reopen in same context', async ({ popup, popupPage, context, extensionId }) => {
  await openRulesPanel(popup);

  await popup.rulesFilterText.fill('');
  await popup.rulesFilterType.selectOption('all');
  await popup.rulesSortBy.selectOption('priority-asc');
  const allChip = popup.ruleGroup('all');
  if (await allChip.count()) await allChip.first().click();

  // Ensure a known group exists for group chip filtering.
  const unique = 'pw-prefs-' + Date.now();
  const uniquePattern = `*://example.com/${unique}/*`;
  await createBlockRule(popup, uniquePattern, 'pw-prefs-group');
  await popup.rulesRefresh.click();

  // Apply panel filters/prefs.
  await popup.rulesFilterText.fill('pw-prefs-');
  await popup.rulesFilterType.selectOption('cancel-request');
  await popup.rulesSortBy.selectOption('name-desc');
  await popup.ruleGroup('pw-prefs-group').first().waitFor();
  await popup.ruleGroup('pw-prefs-group').first().click();

  // Reopen popup page in same browser context and verify restored prefs.
  await popupPage.close();
  const reopened = await context.newPage();
  await reopened.goto(`chrome-extension://${extensionId}/popup.html`);
  const reopenedPopup = new PopupPage(reopened);
  await openRulesPanel(reopenedPopup, true);

  await expect(reopenedPopup.rulesFilterText).toHaveValue('pw-prefs-');
  await expect(reopenedPopup.rulesFilterType).toHaveValue('cancel-request');
  await expect(reopenedPopup.rulesSortBy).toHaveValue('name-desc');

  // Group filter state is reflected in status line.
  await expect(reopenedPopup.rulesStatus).toHaveText(/group pw-prefs-group/);

  await reopened.close();
});

test('block and redirect rules affect requests and respect rule controls', async ({ popup, popupPage, context }) => {
  test.setTimeout(60000);
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    res.setHeader('Cache-Control', 'no-store');
    res.end(req.url);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  try {
    const page = await context.newPage();
    await page.goto(origin);
    await openRulesPanel(popup);

    await createBlockRule(popup, `${origin}/blocked`, 'traffic');
    await popup.ruleType('redirect-request').click();
    await popupPage.getByTestId('rules-redirect-pattern').fill(`${origin}/original`);
    await popupPage.getByTestId('rules-quick-redirect-url').fill(`${origin}/destination`);
    await popupPage.getByTestId('rules-builder-redirect').locator('summary').click();
    await popupPage.getByTestId('rules-redirect-group-id').fill('traffic');
    await popup.rulesQuickCreate.click();
    await expect(popupPage.getByTestId('rules-redirect-pattern')).toHaveValue('');

    const api = async (action, data = {}) => {
      const result = await popupPage.evaluate(({ action, data }) => chrome.runtime.sendMessage({ action, ...data }), { action, data });
      expect(result.ok, result.error).toBe(true);
      return result;
    };
    const fetchPath = path => page.evaluate(async path => {
      try {
        return await fetch(path, { cache: 'no-store' }).then(response => response.text());
      } catch {
        return 'blocked';
      }
    }, path);

    expect(await fetchPath('/blocked')).toBe('blocked');
    expect(requests).not.toContain('/blocked');
    expect(await fetchPath('/original')).toBe('/destination');
    expect(await fetchPath('/unmatched')).toBe('/unmatched');

    const { rules } = await api('GET_UNIFIED_RULES');
    const block = rules.find(rule => rule.type === 'cancel-request');
    const redirect = rules.find(rule => rule.type === 'redirect-request');
    expect(block).toBeTruthy();
    expect(redirect).toBeTruthy();
    await api('SET_UNIFIED_GROUP_STATE', { groupId: 'traffic', enabled: false });
    expect(await fetchPath('/blocked')).toBe('/blocked');
    expect(await fetchPath('/original')).toBe('/original');
    await api('SET_UNIFIED_GROUP_STATE', { groupId: 'traffic', enabled: true });
    await api('SET_UNIFIED_RULES_PAUSED', { paused: true });
    expect(await fetchPath('/blocked')).toBe('/blocked');
    expect(await fetchPath('/original')).toBe('/original');
    await api('SET_UNIFIED_RULES_PAUSED', { paused: false });
    expect(await fetchPath('/blocked')).toBe('blocked');
    expect(await fetchPath('/original')).toBe('/destination');
    await api('TOGGLE_UNIFIED_RULE', { id: block.id, enabled: false });
    expect(await fetchPath('/blocked')).toBe('/blocked');

    await popup.rulesRefresh.click();
    const redirectEntry = popup.rulesListEntries.filter({ hasText: `name=Redirect ${origin}/original` });
    await redirectEntry.locator('.rules-edit').click();
    await popupPage.locator('#rulesEditRedirectUrl').fill(`${origin}/edited`);
    await popupPage.locator('#rulesEditSaveBtn').click();
    await expect(popupPage.locator('#rulesEditModal')).toBeHidden();
    expect(await fetchPath('/original')).toBe('/edited');
    await page.reload();
    expect(await fetchPath('/original')).toBe('/edited');

    const { pack } = await api('EXPORT_UNIFIED_RULES');
    await api('DELETE_UNIFIED_RULE', { id: redirect.id });
    expect(await fetchPath('/original')).toBe('/original');
    await api('IMPORT_UNIFIED_RULES', { pack, strategy: 'replace' });
    expect(await fetchPath('/original')).toBe('/edited');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('workspace Redirect Request supports wildcard capture groups, live output preview, CORS auto-fix, and inline editing', async ({ popupPage, context }) => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.end(req.url || '/');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await context.newPage();
    await page.goto(origin);
    const popup = new PopupPage(popupPage);
    await openRulesPanel(popup);

    const [workspace] = await Promise.all([
      context.waitForEvent('page', p => p.url().includes('workspace.html')),
      popupPage.getByTestId('rules-open-window-btn').click(),
    ]);
    await workspace.waitForLoadState();
    const frame = workspace.frameLocator('[data-testid="workspace-page"]');

    await workspace.getByTestId('ws-nav-rule-redirect-request').click();
    await expect(frame.getByTestId('rules-redirect-presets')).toBeVisible();

    await frame.getByTestId('rules-preset-api-localhost').click();
    await expect(frame.getByTestId('workspace-rule-bypass-cors')).toBeChecked();

    await frame.getByTestId('workspace-rule-name').fill('Wildcard Capture Redirect');
    await frame.getByTestId('workspace-rule-urlPattern').fill(`${origin}/api/v1/*`);
    await frame.getByTestId('workspace-rule-redirectUrl').fill(`${origin}/local/$1`);
    await frame.getByTestId('workspace-rule-preserve-query').uncheck();

    await frame.getByTestId('rules-test-toggle-btn').click();
    await frame.getByTestId('workspace-rule-test-url').fill(`${origin}/api/v1/users/42`);
    await expect(frame.getByTestId('workspace-rule-test-result')).toContainText('Matches');
    await expect(frame.getByTestId('workspace-rule-test-output')).toContainText(`${origin}/local/users/42`);

    await frame.getByTestId('rules-workspace-save-btn').click();
    await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule saved and enabled.');
    await frame.getByTestId('rules-workspace-save-btn').click();
    await expect(frame.getByTestId('rules-workspace-message')).toContainText('already exists');
    await frame.getByTestId('rules-jump-btn').click();
    await expect(frame.getByTestId('rules-list').locator('.rules-edit')).toHaveCount(1);

    const redirected = await page.evaluate(async () => {
      const res = await fetch('/api/v1/users/42', { cache: 'no-store' });
      return {
        body: await res.text(),
        acao: res.headers.get('access-control-allow-origin'),
      };
    });
    expect(redirected.body).toBe('/local/users/42');
    expect(redirected.acao).toBe('*');

    const editBtn = frame.getByTestId('rules-list').locator('.rules-edit').first();
    await editBtn.click();
    await expect(frame.getByTestId('rules-editing-banner')).toBeVisible();
    await frame.getByTestId('workspace-rule-redirectUrl').fill(`${origin}/v2/$1`);
    await frame.getByTestId('rules-workspace-save-btn').click();
    await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule updated and enabled.');

    const updatedBody = await page.evaluate(async () =>
      fetch('/api/v1/users/42', { cache: 'no-store' }).then(r => r.text())
    );
    expect(updatedBody).toBe('/v2/users/42');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('workspace Replace String and Query Param support presets, live output preview, traffic rewrite, and inline editing', async ({ popupPage, context }) => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.end(req.url || '/');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await context.newPage();
    await page.goto(origin);
    const popup = new PopupPage(popupPage);
    await openRulesPanel(popup);

    const [workspace] = await Promise.all([
      context.waitForEvent('page', p => p.url().includes('workspace.html')),
      popupPage.getByTestId('rules-open-window-btn').click(),
    ]);
    await workspace.waitForLoadState();
    const frame = workspace.frameLocator('[data-testid="workspace-page"]');

    // Replace String
    await workspace.getByTestId('ws-nav-rule-replace-string').click();
    await expect(frame.getByTestId('rules-replace-string-presets')).toBeVisible();
    await frame.getByTestId('rules-preset-v1-to-v2').click();
    const escapedOrigin = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await frame.getByTestId('workspace-rule-urlPattern').fill(`^${escapedOrigin}/legacy/(.*)$`);
    await frame.getByTestId('workspace-rule-replacement').fill(`${origin}/modern/$1`);
    await frame.getByTestId('rules-test-toggle-btn').click();
    await frame.getByTestId('workspace-rule-test-url').fill(`${origin}/legacy/items/9`);
    await expect(frame.getByTestId('workspace-rule-test-result')).toContainText('Matches');
    await expect(frame.getByTestId('workspace-rule-test-output')).toContainText(`${origin}/modern/items/9`);
    await frame.getByTestId('rules-workspace-save-btn').click();
    await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule saved and enabled.');

    expect(await page.evaluate(async () => fetch('/legacy/items/9', { cache: 'no-store' }).then(r => r.text()))).toBe('/modern/items/9');

    // Query Param
    await workspace.getByTestId('ws-nav-rule-query-param').click();
    await expect(frame.getByTestId('rules-query-param-presets')).toBeVisible();
    await frame.getByTestId('rules-preset-add-debug').click();
    await frame.getByTestId('workspace-rule-urlPattern').fill(`${origin}/search*`);
    await frame.getByTestId('rules-test-toggle-btn').click();
    await frame.getByTestId('workspace-rule-test-url').fill(`${origin}/search?q=qa`);
    await expect(frame.getByTestId('workspace-rule-test-result')).toContainText('Matches');
    await expect(frame.getByTestId('workspace-rule-test-output')).toContainText(`${origin}/search?q=qa&debug=1`);
    await frame.getByTestId('rules-workspace-save-btn').click();
    await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule saved and enabled.');

    expect(await page.evaluate(async () => fetch('/search?q=qa', { cache: 'no-store' }).then(r => r.text()))).toBe('/search?q=qa&debug=1');

    // Inline edit Query Param to remove debug
    await frame.getByTestId('rules-jump-btn').click();
    const qpEditBtn = frame.getByTestId('rules-list').locator('.rules-edit').last();
    await qpEditBtn.click();
    await expect(frame.getByTestId('rules-editing-banner')).toBeVisible();
    await frame.getByTestId('workspace-rule-queryMode').selectOption('remove');
    await frame.getByTestId('rules-workspace-save-btn').click();
    await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule updated and enabled.');
    expect(await page.evaluate(async () => fetch('/search?q=qa&debug=1', { cache: 'no-store' }).then(r => r.text()))).toBe('/search?q=qa');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('remaining Network Rules workspace pages support presets, targeting, and inline editing', async ({ popup, popupPage, context }) => {
  await openRulesPanel(popup);
  const [workspace] = await Promise.all([
    context.waitForEvent('page', p => p.url().includes('workspace.html')),
    popupPage.getByTestId('rules-open-window-btn').click(),
  ]);
  await workspace.waitForLoadState();
  const frame = workspace.frameLocator('[data-testid="workspace-page"]');

  // Modify API Response preset
  await workspace.getByTestId('ws-nav-rule-modify-api-response').click();
  await expect(frame.getByTestId('rules-modify-api-response-presets')).toBeVisible();
  await frame.getByTestId('rules-preset-mock-200-ok').click();
  await expect(frame.getByTestId('workspace-rule-responseStatus')).toHaveValue('200');
  await expect(frame.getByTestId('workspace-rule-serveLocally')).toBeChecked();

  // Modify Headers preset + Targeting + save + inline edit
  await workspace.getByTestId('ws-nav-rule-modify-header').click();
  await expect(frame.getByTestId('rules-modify-header-presets')).toBeVisible();
  await expect(frame.getByTestId('rules-adv-toggle-btn')).toBeVisible();
  await frame.getByTestId('rules-preset-hdr-bearer-auth').click();
  await expect(frame.getByTestId('workspace-rule-header')).toHaveValue('Authorization');
  await expect(frame.getByTestId('workspace-rule-value')).toHaveValue('Bearer dev-token');
  await frame.getByTestId('rules-workspace-save-btn').click();
  await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule saved and enabled.');

  await frame.getByTestId('rules-jump-btn').click();
  await frame.getByTestId('rules-list').locator('.rules-edit').first().click();
  await expect(frame.getByTestId('rules-editing-banner')).toBeVisible();
  await frame.getByTestId('workspace-rule-value').fill('Bearer updated-token');
  await frame.getByTestId('rules-workspace-save-btn').click();
  await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule updated and enabled.');

  // Delay Request, Cancel Request, Modify Request Body, User-Agent, Insert Scripts presets
  await workspace.getByTestId('ws-nav-rule-delay-request').click();
  await expect(frame.getByTestId('rules-delay-request-presets')).toBeVisible();
  await frame.getByTestId('rules-preset-delay-slow-3g').click();
  await expect(frame.getByTestId('workspace-rule-delayMs')).toHaveValue('1500');

  await workspace.getByTestId('ws-nav-rule-cancel-request').click();
  await expect(frame.getByTestId('rules-cancel-request-presets')).toBeVisible();
  await expect(frame.getByTestId('rules-adv-toggle-btn')).toBeVisible();

  await workspace.getByTestId('ws-nav-rule-modify-request-body').click();
  await expect(frame.getByTestId('rules-modify-request-body-presets')).toBeVisible();

  await workspace.getByTestId('ws-nav-rule-user-agent').click();
  await expect(frame.getByTestId('rules-user-agent-presets')).toBeVisible();
  await frame.getByTestId('rules-preset-ua-iphone').click();
  await expect(frame.getByTestId('workspace-rule-userAgent')).toHaveValue(/iPhone/);

  await workspace.getByTestId('ws-nav-rule-insert-scripts').click();
  await expect(frame.getByTestId('rules-insert-scripts-presets')).toBeVisible();
  await frame.getByTestId('rules-preset-script-outline-css').click();
  await expect(frame.locator('[data-script-language]').first()).toHaveValue('css');
  await expect(frame.locator('[data-script-code]').first()).toHaveValue(/outline:/);
});
