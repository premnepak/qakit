// @ts-check
const { test, expect } = require('./fixtures');
const http = require('http');

async function openWorkspace(popupPage, context) {
  const [workspace] = await Promise.all([
    context.waitForEvent('page'),
    popupPage.locator('#openWorkspaceBtn').click(),
  ]);
  await expect(workspace).toHaveURL(/workspace\.html/);
  return workspace;
}

test('workspace search and narrow-screen menu keep tools accessible', async ({ popupPage, context }) => {
  const page = await openWorkspace(popupPage, context);
  await page.setViewportSize({ width: 650, height: 700 });
  const menu = page.getByRole('button', { name: /Menu/ });
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(nav).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('searchbox', { name: 'Search tools' }).fill('network');
  await expect(nav.getByRole('link', { name: 'Network Rules' })).toBeVisible();
  await expect(nav.locator('a[href="#json"]')).toBeHidden();
  await page.getByRole('searchbox', { name: 'Search tools' }).fill('no matching tool');
  await expect(page.getByRole('status').filter({ hasText: 'No tools found.' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(nav).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole('searchbox', { name: 'Search tools' }).fill('network');
  await nav.getByRole('link', { name: 'Network Rules' }).click();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeHidden();
  await expect(page.frameLocator('#workspacePage').locator('#rulesQuickCreateBtn')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  for (const tile of await page.frameLocator('#workspacePage').locator('.rules-type-tile').all()) {
    const box = await tile.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});

test('workspace navigates between standalone tools and documentation', async ({ popupPage, context }) => {
  const page = await openWorkspace(popupPage, context);
  const frame = page.frameLocator('#workspacePage');
  await expect(page.getByRole('heading', { name: 'QAKit Workspace' })).toBeVisible();
  await page.evaluate(() => chrome.storage.local.set({ qakit_last_active_tab: 'utils' }));
  await page.getByRole('navigation').getByRole('link', { name: 'JSON Viewer' }).click();
  await expect(frame.locator('#qdTextArea')).toBeVisible();
  await page.getByRole('link', { name: 'Encoder / Decoder' }).click();
  await frame.locator('.util-subtab[data-sub="url"]').click();
  await frame.locator('#urlInput').fill('hello world');
  await frame.locator('#urlEncodeBtn').click();
  await expect(frame.locator('#urlOutput')).toHaveValue('hello%20world');
  await page.getByRole('link', { name: 'Network Rules' }).click();
  await expect(frame.locator('#rulesStatus')).toHaveText(/\d+ rules · \d+ shown/);
  await frame.locator('.rules-type-tile[data-rules-type="cancel-request"]').click();
  await frame.locator('#rulesBlockPattern').fill('*://example.com/workspace-rule/*');
  await frame.locator('#rulesQuickCreateBtn').click();
  await expect(frame.locator('#rulesBlockPattern')).toHaveValue('');
  await frame.locator('#rulesManageSection summary').first().click();
  await expect(frame.locator('#rulesList')).toContainText('workspace-rule');
  await page.getByRole('link', { name: 'Text Compare' }).click();
  await expect(frame.locator('body')).toContainText('Text Compare');
  await page.getByRole('link', { name: 'Help', exact: true }).click();
  await expect(frame.locator('body')).toContainText('Net Rules');
  await page.getByRole('link', { name: 'Changelog' }).click();
  await expect(frame.locator('body')).toContainText("What's New");
  expect(await page.evaluate(async () => (await chrome.storage.local.get('qakit_last_active_tab')).qakit_last_active_tab)).toBe('utils');
});

test('all popup panels are reachable in the workspace', async ({ popupPage, context }) => {
  test.setTimeout(60000);
  const page = await openWorkspace(popupPage, context);
  const frame = page.frameLocator('#workspacePage');
  const panels = [
    ['Inspector & Spacing', '#pt-inspectBtn'],
    ['Screenshots & Markup', '#ss-regionBtn'],
    ['Viewports', '#vpLaunchBtn'],
    ['Metadata', '#metaRefreshBtn'],
    ['Page Audit', '#auditRunBtn'],
    ['Analytics', '#ddlList'],
    ['Console', '#consoleList'],
    ['Network Mock', '#netAddBtn'],
    ['Headers', '#hdrAddBtn'],
    ['Cookies', '#cookieList'],
    ['Storage', '#lsRefreshBtn'],
    ['Geolocation', '#geoApplyBtn'],
    ['Environment Marker', '#envmarkerAddBtn'],
    ['Time & Epoch', '#worldClockGrid'],
    ['Settings', '#settingSaveBtn'],
  ];
  for (const [label, selector] of panels) {
    await page.getByRole('navigation').getByRole('link', { name: label, exact: true }).click();
    await expect(frame.locator(selector)).toBeVisible();
  }
});

test('selected web tab is used for storage and page tools', async ({ popupPage, context }) => {
  test.setTimeout(60000);
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    const title = req.url === '/other' ? 'Other page' : 'Workspace target';
    res.end(`<!doctype html><title>${title}</title><body>Target page</body>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  let targetPage;
  let otherPage;
  try {
    targetPage = await context.newPage();
    await targetPage.goto(`http://127.0.0.1:${port}`);
    await targetPage.evaluate(() => localStorage.setItem('dismissed_alerts', 'selected-target-value'));
    otherPage = await context.newPage();
    await otherPage.goto(`http://127.0.0.1:${port}/other`);
    const workspace = await openWorkspace(popupPage, context);
    await workspace.locator('#targetTab').selectOption({ label: 'Workspace target' });
    await workspace.getByRole('navigation').getByRole('link', { name: 'Encoder / Decoder' }).click();
    const frame = workspace.frameLocator('#workspacePage');
    await frame.locator('#jwtInput').fill('draft');
    await workspace.locator('#targetTab').selectOption({ label: 'Other page' });
    await expect(frame.locator('#jwtInput')).toHaveValue('draft');
    await workspace.locator('#targetTab').selectOption({ label: 'Workspace target' });
    await workspace.getByRole('link', { name: 'Storage', exact: true }).click();
    await expect(frame.locator('#lsContent')).toContainText('dismissed_alerts');
    await frame.locator('#lsContent').getByText('dismissed_alerts').first().click();
    await expect(frame.locator('#lsContent')).toContainText('selected-target-value');
    await workspace.getByRole('link', { name: 'Inspector & Spacing' }).click();
    await frame.locator('#pt-rulerBtn').click();
    await expect(targetPage.locator('#__qkit-ruler-host')).toHaveCount(1);
    await expect(otherPage.locator('#__qkit-ruler-host')).toHaveCount(0);
    await targetPage.keyboard.press('Escape');
    await workspace.bringToFront();
    await frame.locator('#pt-inspectBtn').click();
    await expect.poll(() => targetPage.evaluate(() => window.__qInspectorActive)).toBe(true);
    await expect.poll(() => otherPage.evaluate(() => !!window.__qInspectorActive)).toBe(false);
    await targetPage.keyboard.press('Escape');
    await expect.poll(() => targetPage.evaluate(() => window.__qInspectorActive)).toBe(false);
    await workspace.bringToFront();
    await workspace.getByRole('link', { name: 'Screenshots & Markup' }).click();
    await frame.locator('#ss-elementBtn').click();
    await expect(targetPage.locator('#__qkit-element-overlay')).toBeAttached();
    await targetPage.mouse.click(30, 10);
    await expect(targetPage.locator('#__qkit-save-toast')).toBeVisible({ timeout: 10000 });
    await targetPage.locator('#__qkit-save-toast').evaluate(el => el.remove());
    await workspace.waitForTimeout(1100);
    await workspace.bringToFront();
    await frame.locator('#ss-regionBtn').click();
    await expect(targetPage.locator('#__qkit-region-overlay')).toBeVisible();
    await targetPage.mouse.move(30, 30);
    await targetPage.mouse.down();
    await targetPage.mouse.move(120, 100);
    await targetPage.mouse.up();
    await expect(targetPage.locator('#__qkit-save-toast')).toBeVisible({ timeout: 10000 });
    await workspace.bringToFront();
    await frame.locator('#ss-fullBtn').click();
    await expect(frame.locator('#ssCanvas')).toBeVisible({ timeout: 20000 });
    await workspace.bringToFront();
    await workspace.getByRole('link', { name: 'Page Audit' }).click();
    await frame.locator('#auditRunBtn').click();
    await expect.poll(async () => workspace.evaluate(async () => {
      const stored = await chrome.storage.local.get('qa_audit_last');
      return stored.qa_audit_last?.data?.url || '';
    }), { timeout: 20000 }).toContain(`127.0.0.1:${port}`);
    await expect(workspace.locator('#workspacePage')).toBeAttached();
    await targetPage.close();
    await expect(workspace.locator('#targetTab')).toHaveValue('');
    await expect(workspace.locator('#targetStatus')).toContainText('Select a web tab');
  } finally {
    if (targetPage && !targetPage.isClosed()) await targetPage.close();
    if (otherPage && !otherPage.isClosed()) await otherPage.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
