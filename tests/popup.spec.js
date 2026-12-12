// @ts-check
const { test, expect } = require('./fixtures');

// ─── Popup loads ────────────────────────────────────────────────────────────

test('popup has a title and shows the home panel on open', async ({ popup, popupPage }) => {
  const title = await popupPage.title();
  expect(title.length).toBeGreaterThan(0);
  await expect(popup.panel('home')).toBeVisible();
});

test('home tiles are rendered for all major tools', async ({ popup, popupPage }) => {
  // Tiles navigate via data-tab or data-action — not the hidden tab bar
  const expectedTiles = ['ddl', 'net', 'audit', 'utils', 'cookies', 'ls', 'console', 'time', 'geo'];
  for (const tab of expectedTiles) {
    await expect(popup.homeTile(tab)).toBeAttached();
  }
  // Action tiles
  for (const action of ['open-jsondiff', 'open-textcompare', 'inspect', 'region', 'annotate']) {
    await expect(popup.actionTile(action)).toBeAttached();
  }
});

// ─── Tile navigation ─────────────────────────────────────────────────────────

test('Analytics tile opens panel-ddl', async ({ popup, popupPage }) => {
  await popup.homeTile('ddl').click();
  await expect(popup.panel('ddl')).toHaveClass(/active/);
});

test('Net Mock tile opens panel-net', async ({ popup, popupPage }) => {
  await popup.homeTile('net').click();
  await expect(popup.panel('net')).toHaveClass(/active/);
});

test('Page Audit tile opens panel-audit', async ({ popup, popupPage }) => {
  await popup.homeTile('audit').click();
  await expect(popup.panel('audit')).toHaveClass(/active/);
});

test('Encode tile opens panel-utils', async ({ popup, popupPage }) => {
  await popup.homeTile('utils').click();
  await expect(popup.panel('utils')).toHaveClass(/active/);
});

test('back button on a tool panel returns to home', async ({ popup, popupPage }) => {
  await popup.homeTile('net').click();
  await expect(popup.panel('net')).toHaveClass(/active/);
  await popup.panelNetPanelNavBack.click();
  await expect(popup.panel('home')).toBeVisible();
  // panel-net should no longer be the active overlay
  await expect(popup.panel('net')).not.toHaveClass(/active/);
});

// ─── Settings panel ─────────────────────────────────────────────────────────

test('Settings button opens the settings panel', async ({ popup, popupPage }) => {
  await popup.settingsBtn.click();
  await expect(popup.panel('settings')).toHaveClass(/active/);
});

test('theme toggle switches body to dark class', async ({ popup, popupPage }) => {
  await popup.settingsBtn.click();
  await popup.themeDarkBtn.click();
  await expect(popup.body).toHaveClass(/dark/);
});

test('theme toggle switches body back to light', async ({ popup, popupPage }) => {
  await popup.settingsBtn.click();
  await popup.themeDarkBtn.click();
  await popup.themeLightBtn.click();
  await expect(popup.body).not.toHaveClass(/dark/);
});

test('Console Error Paths setting persists custom and empty values after save', async ({ popup, popupPage }) => {
  await popup.settingsBtn.click();
  const input = popupPage.getByTestId('setting-console-paths');
  const saveBtn = popupPage.getByTestId('setting-save-btn');

  // 1. Custom value persists across reload and updates Console panel label
  await input.fill('/custom/,/app/');
  await saveBtn.click();
  await popupPage.reload({ waitUntil: 'domcontentloaded' });
  await popup.settingsBtn.click();
  await expect(input).toHaveValue('/custom/,/app/');
  await popupPage.evaluate(() => window.switchToTab('console'));
  await expect(popupPage.getByTestId('console-paths-label')).toHaveText('/custom/,/app/');

  // 2. Empty value persists across reload (does not revert to /scripts/,/blocks/)
  await popup.settingsBtn.click();
  await input.fill('');
  await saveBtn.click();
  await popupPage.reload({ waitUntil: 'domcontentloaded' });
  await popup.settingsBtn.click();
  await expect(input).toHaveValue('');
  await popupPage.evaluate(() => window.switchToTab('console'));
  await expect(popupPage.getByTestId('console-paths-label')).toHaveText('All paths');
});

// ─── JSON Diff & Text Compare open in new tab ────────────────────────────────

test('JSON Viewer tile launches json-diff-tool.html in a new tab', async ({ popup, popupPage, context }) => {
  const [newPage] = await Promise.all([
    context.waitForEvent('page'),
    popup.actionTile('open-jsondiff').click(),
  ]);
  await newPage.waitForLoadState('domcontentloaded');
  expect(newPage.url()).toMatch(/json-diff-tool\.html/);
  await newPage.close();
});

test('Text Compare tile launches text-compare.html in a new tab', async ({ popup, popupPage, context }) => {
  const [newPage] = await Promise.all([
    context.waitForEvent('page'),
    popup.actionTile('open-textcompare').click(),
  ]);
  await newPage.waitForLoadState('domcontentloaded');
  expect(newPage.url()).toMatch(/text-compare\.html/);
  await newPage.close();
});

// ─── Encode panel — URL / Base64 ─────────────────────────────────────────────

test('URL encode produces encoded output', async ({ popup, popupPage }) => {
  await popup.homeTile('utils').click();
  // URL is the second sub-tab inside panel-utils (default is JWT)
  await popup.subtab('util', 'url').click();
  await popup.urlInput.fill( 'hello world');
  await popup.urlEncodeBtn.click();
  const output = await popup.urlOutput.inputValue();
  expect(output).toContain('hello%20world');
});

test('Base64 encode produces encoded output', async ({ popup, popupPage }) => {
  await popup.homeTile('utils').click();
  // Base64 is the third sub-tab inside panel-utils
  await popup.subtab('util', 'base64').click();
  await popup.b64Input.fill( 'qakit');
  await popup.b64EncodeBtn.click();
  const output = await popup.b64Output.inputValue();
  expect(output).toBe(Buffer.from('qakit').toString('base64'));
});

// ─── Network Rules home tile & hover sub-tiles ──────────────────────────────

test('Network Rules is the first tile in DATA & NETWORK and shows sub-tiles on hover', async ({ popup, popupPage }) => {
  const dataNetSection = popupPage.locator('.home-section', { hasText: 'DATA & NETWORK' });
  const firstTile = dataNetSection.locator('.home-tile').first();
  await expect(firstTile).toHaveAttribute('data-testid', 'home-tile-rules');
  await expect(firstTile.locator('.home-tile-name')).toHaveText('Network Rules');
  await expect(popupPage.getByTestId('home-tile-net-legacy')).toHaveText('Legacy');
  await expect(popupPage.getByTestId('home-tile-headers-legacy')).toHaveText('Legacy');

  const popover = popupPage.getByTestId('home-rules-sub-popover');
  await expect(popover).not.toBeVisible();

  await firstTile.hover();
  await expect(popover).toBeVisible();
  await expect(popupPage.getByTestId('home-subtile-redirect')).toBeVisible();
  await expect(popupPage.getByTestId('home-subtile-headers')).toBeVisible();
  await expect(popupPage.getByTestId('home-subtile-block')).toBeVisible();

  // Hovering into the popover keeps it open; Escape dismisses it
  await popupPage.getByTestId('home-subtile-redirect').hover();
  await expect(popover).toBeVisible();
  await popupPage.keyboard.press('Escape');
  await expect(popover).not.toBeVisible();
});

test('clicking Redirect sub-tile from Network Rules hover opens panel-rules with Redirect selected', async ({ popup, popupPage }) => {
  await popup.homeTile('rules').hover();
  const redirectBtn = popupPage.getByTestId('home-subtile-redirect');
  await expect(redirectBtn).toBeVisible();
  await redirectBtn.click();

  await expect(popup.panel('rules')).toHaveClass(/active/);
  await expect(popupPage.getByTestId('rules-builder-redirect')).toBeVisible();
});

test('Workspace banner replaces status strip at top of Home and opens workspace.html', async ({ popupPage, context }) => {
  await expect(popupPage.getByTestId('home-status-strip')).toHaveCount(0);
  const banner = popupPage.getByTestId('home-workspace-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('QAKit Workspace');

  const [newPage] = await Promise.all([
    context.waitForEvent('page'),
    banner.click(),
  ]);
  await newPage.waitForLoadState('domcontentloaded');
  expect(newPage.url()).toMatch(/workspace\.html/);
  await newPage.close();
});