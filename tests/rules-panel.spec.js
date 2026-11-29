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

test('opens a separate rules window with shared create and edit controls', async ({ popup, popupPage, context }) => {
  await openRulesPanel(popup);
  const popupWindow = await popupPage.evaluate(() => chrome.windows.getCurrent());
  await popupPage.evaluate(() => chrome.storage.local.set({
    qakit_last_active_tab: 'utils',
    qakit_pending_action: 'run-audit',
    qakit_pending_ts: Date.now(),
  }));
  const [page] = await Promise.all([
    context.waitForEvent('page'),
    popupPage.locator('#rulesOpenWindowBtn').click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await expect(page).toHaveURL(/popup\.html\?workspace=rules$/);
  const windowInfo = await page.evaluate(() => chrome.windows.getCurrent());
  expect(windowInfo.id).not.toBe(popupWindow.id);
  expect(windowInfo.type).toBe('popup');
  await expect(page.locator('#panel-rules')).toBeVisible();
  await expect(page.locator('#rulesOpenWindowBtn')).toBeHidden();
  const width = (await page.locator('#panel-rules').boundingBox()).width;
  expect(width).toBeGreaterThan(420);
  expect(width).toBeCloseTo(await page.evaluate(() => window.innerWidth), 0);
  expect(parseFloat(await page.locator('#rulesBlockPattern').evaluate(el => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);

  const workspace = new PopupPage(page);
  await expect(workspace.rulesStatus).toHaveText(/\d+ rules · \d+ shown/);
  await createBlockRule(workspace, '*://example.com/window-rule/*', 'window-test');
  await workspace.rulesManageSummary.click();
  await workspace.rulesRefresh.click();
  const rule = workspace.rulesListEntries.filter({ hasText: 'window-rule' }).first();
  await expect(rule).toBeVisible();
  await rule.locator('.rules-edit').click();
  await expect(page.locator('#rulesEditModal')).toBeVisible();
  await page.locator('#rulesEditName').fill('Window rule edited');
  await page.locator('#rulesEditSaveBtn').click();
  await expect(workspace.rulesListEntries.filter({ hasText: 'Window rule edited' }).first()).toBeVisible();

  await popup.rulesRefresh.click();
  await expect(popup.rulesListEntries.filter({ hasText: 'Window rule edited' }).first()).toBeVisible();
  const state = await page.evaluate(() => chrome.storage.local.get(['qakit_last_active_tab', 'qakit_pending_action']));
  expect(state.qakit_last_active_tab).toBe('utils');
  expect(state.qakit_pending_action).toBe('run-audit');
  await page.close();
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
    await popupPage.locator('#rulesBuilderHeaders summary').click();
    const scrollArea = popupPage.locator('#panel-rules > .net-panel');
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
    await lastRule.locator('.rules-select').check();
    await expect(popup.rulesSelectedCount).toHaveText(/selected=1/);
    await popup.rulesDisableSelected.scrollIntoViewIfNeeded();
    await expect(popup.rulesDisableSelected).toBeInViewport();
    await lastRule.locator('.rules-edit').click();
    await expect(popupPage.locator('#rulesEditModal')).toBeVisible();
    await expect(popupPage.locator('#rulesEditPattern')).toHaveValue(`*://example.com/scroll-${ruleCount - 1}/*`);
    await popupPage.locator('#rulesEditCancelBtn').click();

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
    await popupPage.locator('#rulesRedirectPattern').fill(`${origin}/original`);
    await popupPage.locator('#rulesQuickRedirectUrl').fill(`${origin}/destination`);
    await popupPage.locator('#rulesBuilderRedirect summary').click();
    await popupPage.locator('#rulesRedirectGroupId').fill('traffic');
    await popup.rulesQuickCreate.click();
    await expect(popupPage.locator('#rulesRedirectPattern')).toHaveValue('');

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
