// @ts-check
const { test, expect } = require('./fixtures');
const fs = require('fs');
const http = require('http');
const path = require('path');

async function openWorkspace(popupPage, context) {
  const [workspace] = await Promise.all([
    context.waitForEvent('page'),
    popupPage.getByTestId('open-workspace-btn').click(),
  ]);
  await expect(workspace).toHaveURL(/workspace\.html/);
  return workspace;
}

async function stubUserScriptsApi(context, editor) {
  const worker = context.serviceWorkers()[0];
  await worker.evaluate(() => {
    Object.defineProperty(chrome, 'userScripts', { configurable: true, value: {
      getScripts: async () => [],
      unregister: async () => {},
      register: async scripts => { self.__registeredScripts = scripts; },
    } });
  });
  await editor.evaluate(() => {
    Object.defineProperty(chrome, 'userScripts', { configurable: true, value: { getScripts: async () => [] } });
  });
  return worker;
}

test('workspace launcher fits in the popup header without pushing down tools', async ({ popupPage, context }) => {
  await popupPage.setViewportSize({ width: 420, height: 600 });
  await popupPage.evaluate(() => document.fonts.ready);
  const header = await popupPage.locator('.header').boundingBox();
  const launcher = await popupPage.getByTestId('open-workspace-btn').boundingBox();
  const settings = await popupPage.getByTestId('settings-btn').boundingBox();
  const strip = await popupPage.getByTestId('home-workspace-banner').boundingBox();
  const scroll = await popupPage.locator('.home-scroll').boundingBox();
  const help = await popupPage.getByTestId('home-tile-open-help').boundingBox();
  expect(header.height).toBeLessThanOrEqual(50);
  expect(launcher.x + launcher.width).toBeLessThanOrEqual(settings.x);
  expect(strip.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(strip.y).toBeLessThanOrEqual(header.y + header.height + 10);
  expect(help.y).toBeLessThanOrEqual(scroll.y + scroll.height - 20);
  await popupPage.getByTestId('home-tile-open-help').scrollIntoViewIfNeeded();
  await expect(popupPage.getByTestId('home-tile-open-help')).toBeInViewport({ ratio: 0.99 });
  await openWorkspace(popupPage, context);
});

test('workspace lists all destinations and keeps header links accessible', async ({ popupPage, context }) => {
  const page = await openWorkspace(popupPage, context);
  const logo = page.locator('.brand-mark');
  await expect(logo).toHaveAttribute('src', 'icons/icon48.png');
  await expect.poll(() => logo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.getByTestId('workspace-version')).toHaveText(/^v\d+\.\d+\.\d+/);
  const sectionTitles = await page.locator('#homeDirectory .home-section').allTextContents();
  expect(sectionTitles).toEqual(['Page tools', 'Network Rules', 'Cookie & Session', 'Utilities', 'QAKit']);
  const expectedHomeLinks = await page.locator('nav .nav-group:has(h2) a:not(.nav-sublink):not([href="#rules"]), #rulesSubmenu .nav-sublink').evaluateAll(links => {
    const byHref = href => links.find(l => l.getAttribute('href') === href)?.getAttribute('href');
    const ruleSubLinks = links.filter(l => l.classList.contains('nav-sublink')).map(l => l.getAttribute('href'));
    const topLinks = links.filter(l => !l.classList.contains('nav-sublink')).map(l => l.getAttribute('href'));
    const consoleIdx = topLinks.indexOf('#console');
    return [
      ...topLinks.slice(0, consoleIdx + 1),
      ...ruleSubLinks,
      byHref('#intercept-log'),
      byHref('#network'),
      byHref('#headers'),
      byHref('#cookies'),
      byHref('#storage'),
      byHref('#geolocation'),
      byHref('#environment'),
      ...topLinks.slice(topLinks.indexOf('#json')),
    ];
  });
  const homeLinks = await page.locator('#homeDirectory a').evaluateAll(links => links.map(link => link.getAttribute('href')));
  expect(homeLinks).toEqual(expectedHomeLinks);
  for (const link of await page.locator('nav .nav-group:has(h2) a:not(.nav-sublink):not([href="#rules"]), #rulesSubmenu .nav-sublink').all()) {
    const href = await link.getAttribute('href');
    const card = page.locator(`#homeDirectory a[href="${href}"]`);
    const label = href === '#rules/modify-request-body'
      ? 'Modify Req. Body'
      : await link.evaluate(el => {
        const clone = el.cloneNode(true);
        clone.querySelectorAll('.nav-branch-meta, .nav-chevron').forEach(c => c.remove());
        return clone.textContent.trim();
      });
    await expect(card).toHaveAccessibleName(label);
    await expect(card.locator('.card-icon')).toHaveAttribute('aria-hidden', 'true');
    await expect(card.locator('.card-icon svg')).toBeVisible();
  }
  await page.getByTestId('ws-home-card-rules-delay-request').click();
  await expect(page).toHaveURL(/#rules\/delay-request$/);
  await expect(page.frameLocator('[data-testid="workspace-page"]').locator('#workspaceRule_delayMs')).toBeVisible();
  await page.evaluate(() => { location.hash = 'home'; });
  await expect(page.getByTestId('workspace-home')).toBeVisible();
  await page.getByTestId('ws-home-card-json').click();
  await expect(page.frameLocator('[data-testid="workspace-page"]').getByTestId('qd-text-area')).toBeVisible();
  await page.evaluate(() => { location.hash = 'home'; });
  await expect(page.getByTestId('workspace-home')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  const info = page.getByTestId('workspace-info');
  await expect(info).toBeInViewport();
  await expect(info).toContainText('Built with passion for QAs & developers — by Prem Nepak');
  await expect(info.getByRole('link', { name: 'Feedback' })).toHaveAttribute('href', 'mailto:qakit.extension@gmail.com');
  await expect(info.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '#help');
  const target = await page.getByTestId('target-tab').boundingBox();
  const infoBox = await info.boundingBox();
  expect(infoBox.y).toBeGreaterThanOrEqual(target.y + target.height);
  expect(infoBox.x + infoBox.width).toBeLessThanOrEqual(320);
  await info.getByRole('link', { name: 'Privacy' }).click();
  await expect(page).toHaveURL(/#privacy$/);
  await expect(page.frameLocator('#workspacePage').locator('body')).toContainText('Privacy');
  await expect(info).toBeInViewport();
  await info.getByRole('link', { name: 'Help' }).click();
  await expect(page).toHaveURL(/#help$/);
  await expect(page.frameLocator('#workspacePage').locator('body')).toContainText('Net Rules');
});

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
  await expect(nav.getByTestId('ws-rules-submenu')).toBeVisible();
  await nav.getByRole('link', { name: 'Network Rules' }).click();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toBeHidden();
  const frame = page.frameLocator('#workspacePage');
  await expect(frame.locator('#rulesWorkspaceShell')).toBeVisible();
  await expect(frame.locator('#panel-rules > .panel-nav')).toBeHidden();
  await expect(frame.locator('.rules-workspace-sidebar')).toHaveCount(0);
  await expect(frame.locator('#rulesManageSection')).not.toHaveAttribute('open', '');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('searchbox', { name: 'Search tools' }).fill('');
  await expect(page.getByTestId('ws-nav-rules')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('ws-rules-submenu')).toBeVisible();
  await expect(page.locator('#rulesSubmenu .nav-sublink')).toHaveCount(10);
  const editorByType = {
    'redirect-request': '#workspaceRule_redirectUrl',
    'replace-string': '#workspaceRule_replacement',
    'query-param': '#workspaceRule_paramName',
    'modify-request-body': '#workspaceRule_body',
    'modify-api-response': '#workspaceRule_responseBody',
    'modify-header': '#workspaceRule_header',
    'user-agent': '#workspaceRule_userAgent',
    'insert-scripts': '[data-script-code]',
    'cancel-request': '#workspaceRule_urlPattern',
    'delay-request': '#workspaceRule_delayMs',
  };
  for (const [type, selector] of Object.entries(editorByType)) {
    await page.getByTestId(`ws-nav-rule-${type}`).click();
    await expect(frame.locator(selector)).toBeVisible();
    await expect(frame.locator('#workspaceRule_urlPattern')).toHaveValue('');
    const description = await frame.locator('#workspaceRule_description').boundingBox();
    expect(description.height).toBeLessThanOrEqual(40);
  }
  await page.getByTestId('ws-nav-rule-modify-api-response').click();
  await expect(frame.locator('#workspaceRule_serveLocally')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  const rulesShell = frame.locator('#rulesWorkspaceShell');
  await expect.poll(() => rulesShell.evaluate(el => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
  expect(await frame.locator('#panel-rules > .net-panel').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('Network Rules forms stay compact and sidebar text stays within its buttons', async ({ popupPage, context }) => {
  const page = await openWorkspace(popupPage, context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId('ws-rules-submenu')).toBeHidden();
  await page.getByRole('navigation').getByRole('link', { name: 'Network Rules' }).click();
  await expect(page.getByTestId('ws-rules-submenu')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Network Rules' }).click();
  await expect(page.getByTestId('ws-rules-submenu')).toBeHidden();
  await page.getByRole('navigation').getByRole('link', { name: 'Network Rules' }).click();
  await expect(page.getByTestId('ws-rules-submenu')).toBeVisible();
  const frame = page.frameLocator('#workspacePage');
  const form = frame.locator('#rulesWorkspaceForm');
  await expect(form).toBeVisible();
  const shell = await frame.locator('#rulesWorkspaceShell').boundingBox();
  const panel = await frame.locator('#panel-rules > .net-panel').boundingBox();
  expect(shell.width).toBeCloseTo(panel.width, 0);
  expect((await form.boundingBox()).width).toBeGreaterThan(700);
  const name = await frame.locator('#workspaceRule_name').boundingBox();
  const description = await frame.locator('#workspaceRule_description').boundingBox();
  expect(description.y).toBeCloseTo(name.y, 0);
  expect(description.height).toBeLessThanOrEqual(40);
  expect((await form.boundingBox()).height).toBeLessThanOrEqual(500);
  await frame.locator('#workspaceRule_description').fill('Short description\nwith more detail');
  await expect(frame.locator('#workspaceRule_description')).toHaveValue('Short description\nwith more detail');

  for (const width of [1440, 1024, 650, 320]) {
    await page.setViewportSize({ width, height: 900 });
    if (width <= 760) await page.getByTestId('workspace-menu-btn').click();
    await expect.poll(() => page.locator('#rulesSubmenu').evaluate(submenu =>
      submenu.scrollWidth <= submenu.clientWidth &&
      Array.from(submenu.querySelectorAll('a')).every(link => {
        const bounds = link.getBoundingClientRect();
        return link.scrollWidth <= link.clientWidth &&
          Array.from(link.querySelectorAll('span:last-child')).every(text => {
            if (!text.getClientRects().length) return true;
            const range = document.createRange();
            range.selectNodeContents(text);
            const content = range.getBoundingClientRect();
            return content.left >= bounds.left && content.right <= bounds.right;
          });
      })
    )).toBe(true);
    if (width <= 760) await page.keyboard.press('Escape');
  }
});

test('workspace panel activation keeps narrow-screen tools immediately in bounds', async ({ popupPage, context }) => {
  const page = await openWorkspace(popupPage, context);
  await page.getByRole('navigation').getByRole('link', { name: 'Settings', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 700 });
  const frame = page.frameLocator('[data-testid="workspace-page"]');
  await frame.getByTestId('panel-rules').evaluate(panel => {
    // Expose unintended slide-ins reliably, regardless of test-runner speed.
    panel.style.transitionDuration = '2s';
  });
  await page.getByTestId('workspace-menu-btn').click();
  await page.getByTestId('ws-nav-rules').click();
  await expect(frame.getByTestId('panel-rules')).toHaveClass(/active/);
  const shell = frame.getByTestId('rules-workspace-shell');
  await expect(shell).toBeVisible();
  const panel = frame.getByTestId('panel-rules').locator('> .net-panel');
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('workspace navigates between standalone tools and documentation', async ({ popupPage, context }) => {
  const page = await openWorkspace(popupPage, context);
  const frame = page.frameLocator('[data-testid="workspace-page"]');
  await expect(page.getByRole('heading', { name: 'QAKit Workspace' })).toBeVisible();
  await page.evaluate(() => chrome.storage.local.set({ qakit_last_active_tab: 'utils' }));
  await page.getByRole('navigation').getByRole('link', { name: 'JSON Viewer' }).click();
  await expect(frame.getByTestId('qd-text-area')).toBeVisible();
  await page.getByRole('link', { name: 'Encoder / Decoder' }).click();
  await frame.getByTestId('util-subtab-url').click();
  await frame.getByTestId('url-input').fill('hello world');
  await frame.getByTestId('url-encode-btn').click();
  await expect(frame.getByTestId('url-output')).toHaveValue('hello%20world');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: 'Network Rules' }).click();
  await frame.getByTestId('rules-jump-btn').click();
  await expect(frame.getByTestId('rules-status')).toHaveText(/\d+ rules · \d+ shown/);
  await page.getByTestId('ws-nav-rule-cancel-request').click();
  await frame.getByTestId('workspace-rule-name').fill('Workspace block rule');
  await frame.getByTestId('workspace-rule-urlPattern').fill('*://example.com/workspace-rule/*');
  await frame.getByTestId('rules-workspace-save-btn').click();
  await expect(frame.getByTestId('rules-workspace-message')).toHaveText('Rule saved and enabled.');
  await frame.getByTestId('rules-jump-btn').click();
  await expect(frame.getByTestId('rules-list')).toContainText('workspace-rule');
  await page.getByRole('link', { name: 'Text Compare' }).click();
  await expect(frame.locator('body')).toContainText('Text Compare');
  await page.getByRole('navigation').getByRole('link', { name: 'Help', exact: true }).click();
  await expect(frame.locator('body')).toContainText('Net Rules');
  await page.getByRole('link', { name: 'Changelog' }).click();
  await expect(frame.locator('body')).toContainText("What's New");
  expect(await page.evaluate(async () => (await chrome.storage.local.get('qakit_last_active_tab')).qakit_last_active_tab)).toBe('utils');
});

test('User-Agent presets and custom values are saved as request headers', async ({ popupPage, context }) => {
  const server = http.createServer((req, res) => {
    res.end(req.headers['user-agent']);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const target = await context.newPage();
    await target.goto(origin);
    const workspace = await openWorkspace(popupPage, context);
    await workspace.getByRole('navigation').getByRole('link', { name: 'Network Rules' }).click();
    const frame = workspace.frameLocator('#workspacePage');
    await expect(frame.locator('#rulesWorkspaceForm')).toBeVisible();
    await workspace.getByTestId('ws-nav-rule-user-agent').click();
    const mode = frame.locator('#workspaceRule_userAgentMode');
    const preset = frame.locator('#workspaceRule_userAgentPreset');
    const agent = frame.locator('#workspaceRule_userAgent');
    const save = frame.locator('#rulesWorkspaceForm button[type="submit"]');
    await expect(preset).toBeHidden();
    await agent.fill('Custom-QAKit/1.0');
    await mode.selectOption('device');
    await expect(preset.locator('option')).toHaveText([
      'Choose a preset', 'Android Phone', 'Android Tablet', 'Apple iPhone', 'Apple iPad', 'Windows Phone',
    ]);
    await frame.locator('#workspaceRule_urlPattern').fill(`${origin}/device`);
    await frame.locator('#workspaceRule_matchType').selectOption('exact');
    await save.click();
    await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Choose a User-Agent preset.');
    await preset.selectOption('iphone');
    const iphone = await agent.inputValue();
    expect(iphone).toContain('iPhone');
    await expect(agent).toHaveAttribute('readonly', '');
    await save.click();
    await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Rule saved and enabled.');
    expect(await target.evaluate(async url => (await fetch(url)).text(), `${origin}/device`)).toBe(iphone);
    await mode.selectOption('browser');
    await expect(preset.locator('option')).toHaveText([
      'Choose a preset', 'Chrome on Windows', 'Chrome on Macintosh', 'Chrome on Linux',
      'Firefox on Windows', 'Firefox on Macintosh', 'Firefox on Linux',
    ]);
    await preset.selectOption('firefox-linux');
    const firefox = await agent.inputValue();
    expect(firefox).toContain('Firefox/');
    expect(firefox).toContain('Linux');
    await frame.locator('#workspaceRule_name').fill('Browser User-Agent');
    await frame.locator('#workspaceRule_urlPattern').fill(`${origin}/preset`);
    await save.click();
    await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Rule saved and enabled.');
    expect(await target.evaluate(async url => (await fetch(url)).text(), `${origin}/preset`)).toBe(firefox);

    await mode.selectOption('custom');
    await expect(preset).toBeHidden();
    await expect(agent).toHaveValue('Custom-QAKit/1.0');
    await expect(agent).not.toHaveAttribute('readonly', '');
    await frame.locator('#workspaceRule_name').fill('Custom User-Agent');
    await frame.locator('#workspaceRule_urlPattern').fill(`${origin}/custom`);
    await save.click();
    await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Rule saved and enabled.');
    expect(await target.evaluate(async url => (await fetch(url)).text(), `${origin}/custom`)).toBe('Custom-QAKit/1.0');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('Insert Scripts supports local code tools and ordered insertion phases', async ({ popupPage, context }) => {
  const workspace = await openWorkspace(popupPage, context);
  await workspace.getByRole('navigation').getByRole('link', { name: 'Network Rules' }).click();
  const frame = workspace.frameLocator('#workspacePage');
  await expect(frame.locator('#rulesWorkspaceForm')).toBeVisible();
  await workspace.getByTestId('ws-nav-rule-insert-scripts').click();
  const blocks = frame.locator('.workspace-script-block');
  const editor = blocks.first().locator('[data-script-code]');
  await expect(editor).toHaveAttribute('placeholder', /console\.log\("Hello from QAKit"\)/);
  await expect(editor).toHaveValue('');
  await expect(blocks.first().locator('[data-script-url]')).toBeHidden();
  await editor.fill('window.scriptOrder=["early"];');
  await blocks.first().getByRole('button', { name: 'Pretty print' }).click();
  await expect(editor).toHaveValue('window.scriptOrder = ["early"];\n');
  await expect(blocks.first().locator('[data-script-count]')).toHaveText('32 characters');
  await editor.evaluate(el => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { window.__copiedScript = text; } },
    });
  });
  await blocks.first().getByRole('button', { name: 'Copy code' }).click();
  await expect(blocks.first().locator('[data-script-status]')).toHaveText('Code copied.');
  expect(await editor.evaluate(() => window.__copiedScript)).toBe(await editor.inputValue());
  await blocks.first().getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(blocks.first().getByRole('button', { name: 'Collapse' })).toHaveAttribute('aria-expanded', 'true');
  await blocks.first().getByRole('button', { name: 'Collapse' }).click();
  await blocks.first().locator('[data-script-timing]').selectOption('document_start');
  await frame.locator('#workspaceAddScript').click();
  await blocks.nth(1).locator('[data-script-code]').fill('window.scriptOrder.push("late");window.scriptReadyState=document.readyState;');
  await frame.locator('#workspaceAddScript').click();
  await blocks.nth(2).locator('[data-script-language]').selectOption('css');
  await expect(blocks.nth(2).locator('[data-script-code]')).toHaveAttribute('placeholder', /body \{\n {2}outline:/);
  await blocks.nth(2).locator('[data-script-code]').fill('body{color:rgb(1,2,3);}');
  await blocks.nth(2).getByRole('button', { name: 'Pretty print' }).click();
  await expect(blocks.nth(2).locator('[data-script-code]')).toHaveValue(/body \{\n {2}color:/);
  await frame.locator('#workspaceAddScript').click();
  await blocks.last().getByRole('button', { name: 'Remove' }).click();
  await expect(blocks).toHaveCount(3);

  // Capture the browser registration boundary without requiring a manual Allow User Scripts toggle.
  const worker = await stubUserScriptsApi(context, editor);
  await frame.locator('#workspaceRule_urlPattern').fill('*://example.com/*');
  await frame.locator('#rulesWorkspaceForm button[type="submit"]').click();
  await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Rule saved and enabled.');
  const registrations = await worker.evaluate(() => self.__registeredScripts);
  expect(registrations).toHaveLength(1);
  expect(registrations[0]).toMatchObject({ matches: ['*://example.com/*'], runAt: 'document_start', world: 'MAIN' });
  expect(registrations[0].js).toHaveLength(3);
  const target = await context.newPage();
  await target.route('http://example.com/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body>Script test</body>' }));
  await target.addInitScript(registrations[0].js.map(script => script.code).join('\n'));
  await target.goto('http://example.com/');
  expect(await target.evaluate(() => ({ order: window.scriptOrder, ready: window.scriptReadyState })))
    .toEqual({ order: ['early', 'late'], ready: 'complete' });
  await expect(target.locator('body')).toHaveCSS('color', 'rgb(1, 2, 3)');
  const legacy = await worker.evaluate(async () => {
    await syncUnifiedUserScripts([{
      id: 'legacy-script',
      type: 'insert-scripts',
      source: { matchType: 'wildcard', urlPattern: '*://example.com/*' },
      action: { javascript: 'window.legacyScript = true;', css: 'body { color: red; }', runAt: 'document_idle' },
    }]);
    return self.__registeredScripts;
  });
  expect(legacy[0].runAt).toBe('document_idle');
  expect(legacy[0].js).toHaveLength(2);
  expect(legacy[0].js[0].code).toBe('window.legacyScript = true;');
});

test('Insert Scripts loads user URL sources in order and reports loading failures', async ({ popupPage, context }) => {
  const server = http.createServer((req, res) => {
    if (req.url === '/assets/first.js') {
      res.setHeader('content-type', 'text/javascript');
      setTimeout(() => res.end('window.urlOrder = ["first"];'), 50);
    } else if (req.url === '/assets/second.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end('window.urlOrder.push("second");');
    } else if (req.url === '/assets/theme.css') {
      res.setHeader('content-type', 'text/css');
      res.end('body { color: rgb(4, 5, 6); }');
    } else if (req.url === '/missing.js') {
      res.writeHead(404);
      res.end('Not found');
    } else {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><body>User URL source test</body>');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const workspace = await openWorkspace(popupPage, context);
    await workspace.getByRole('navigation').getByRole('link', { name: 'Network Rules' }).click();
    const frame = workspace.frameLocator('#workspacePage');
    await expect(frame.locator('#rulesWorkspaceForm')).toBeVisible();
    await workspace.getByTestId('ws-nav-rule-insert-scripts').click();
    const blocks = frame.locator('.workspace-script-block');
    const first = blocks.first();
    const editor = first.locator('[data-script-code]');
    await editor.fill('window.customDraft = true;');
    await first.locator('[data-script-source]').selectOption('url');
    await expect(editor).toHaveValue('<script src="{{scriptURL}}" type="text/javascript"></script>');
    await expect(editor).toHaveAttribute('readonly', '');
    await expect(first.getByRole('button', { name: 'Pretty print' })).toBeDisabled();
    await first.locator('[data-script-language]').selectOption('css');
    await expect(editor).toHaveValue('<link rel="stylesheet" href="{{styleURL}}">');
    await first.locator('[data-script-source]').selectOption('code');
    await expect(editor).toHaveValue('window.customDraft = true;');
    await first.locator('[data-script-language]').selectOption('javascript');
    await first.locator('[data-script-source]').selectOption('url');
    const save = frame.locator('#rulesWorkspaceForm button[type="submit"]');
    await frame.locator('#workspaceRule_urlPattern').fill('http://127.0.0.1/*');
    for (const invalid of ['', 'javascript:alert(1)', 'data:text/javascript,alert(1)', 'https://user:password@example.com/script.js']) {
      await first.locator('[data-script-url]').fill(invalid);
      await save.click();
      await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Enter an HTTP(S) or relative source URL without embedded credentials.');
    }
    await first.locator('[data-script-url]').fill(`${origin}/assets/first.js`);
    await first.locator('[data-script-timing]').selectOption('document_start');
    const append = async (language, codeSource, content, runAt) => {
      await frame.locator('#workspaceAddScript').click();
      const block = blocks.last();
      await block.locator('[data-script-language]').selectOption(language);
      await block.locator('[data-script-source]').selectOption(codeSource);
      await block.locator(codeSource === 'url' ? '[data-script-url]' : '[data-script-code]').fill(content);
      await block.locator('[data-script-timing]').selectOption(runAt);
    };
    await append('javascript', 'code', 'window.urlOrder.push("inline");', 'document_start');
    await append('javascript', 'url', '../assets/second.js', 'document_start');
    await append('css', 'url', '/assets/theme.css', 'document_idle');
    await append('javascript', 'code', 'window.afterUrlStyle = getComputedStyle(document.body).color;', 'document_idle');
    const worker = await stubUserScriptsApi(context, editor);
    await frame.locator('#workspaceRule_urlPattern').fill('http://127.0.0.1/*');
    await save.click();
    await expect(frame.locator('#rulesWorkspaceMessage')).toHaveText('Rule saved and enabled.');
    const registrations = await worker.evaluate(() => self.__registeredScripts);
    const target = await context.newPage();
    await target.addInitScript(registrations[0].js.map(script => script.code).join('\n'));
    await target.goto(`${origin}/page/index.html`);
    await expect.poll(() => target.evaluate(() => window.urlOrder)).toEqual(['first', 'inline', 'second']);
    await expect.poll(() => target.evaluate(() => window.afterUrlStyle)).toBe('rgb(4, 5, 6)');

    const invalidImport = await worker.evaluate(async () => {
      try {
        await syncUnifiedUserScripts([{
          id: 'invalid-url', type: 'insert-scripts',
          source: { matchType: 'wildcard', urlPattern: '*://example.com/*' },
          action: { scripts: [{ language: 'javascript', codeSource: 'url', sourceUrl: 'javascript:alert(1)' }] },
        }]);
        return '';
      } catch (error) { return error.message; }
    });
    expect(invalidImport).toContain('HTTP(S) or relative source URL');
    const failedRegistrations = await worker.evaluate(async origin => {
      await syncUnifiedUserScripts([{
        id: 'failed-url', type: 'insert-scripts',
        source: { matchType: 'wildcard', urlPattern: 'http://127.0.0.1/*' },
        action: { scripts: [
          { language: 'javascript', codeSource: 'url', sourceUrl: origin + '/missing.js', runAt: 'document_start' },
          { language: 'javascript', codeSource: 'code', code: 'window.shouldNotRun = true;', runAt: 'document_start' },
        ] },
      }]);
      return self.__registeredScripts;
    }, origin);
    const failedTarget = await context.newPage();
    await failedTarget.addInitScript(failedRegistrations[0].js.map(script => script.code).join('\n'));
    const failure = failedTarget.waitForEvent('console', message => message.type() === 'error' && message.text().includes('[QAKit] Insert Scripts failed:'));
    await failedTarget.goto(`${origin}/failure`);
    expect((await failure).text()).toContain('/missing.js');
    expect(await failedTarget.evaluate(() => window.shouldNotRun === true)).toBe(false);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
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
    await targetPage.evaluate(() => {
      localStorage.setItem('dismissed_alerts', 'selected-target-value');
      sessionStorage.setItem('session_demo_key', 'session-target-value');
    });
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
    await expect(workspace.getByTestId('ws-storage-submenu')).toBeVisible();
    await expect(frame.getByTestId('ls-workspace-title')).toHaveText('Local Storage');
    await expect(frame.locator('#panel-ls .pt-subtab-bar')).toBeHidden();
    await expect(frame.locator('#lsContent')).toContainText('dismissed_alerts');
    await frame.locator('#lsContent').getByText('dismissed_alerts').first().click();
    await expect(frame.locator('#lsContent')).toContainText('selected-target-value');
    await workspace.getByTestId('ws-nav-storage-session').click();
    await expect(frame.getByTestId('ls-workspace-title')).toHaveText('Session Storage');
    await expect(frame.locator('#lsContent')).toContainText('session_demo_key');
    await expect(frame.locator('#lsContent')).not.toContainText('dismissed_alerts');
    await frame.locator('#lsContent').getByText('session_demo_key').first().click();
    await expect(frame.locator('#lsContent')).toContainText('session-target-value');
    await workspace.getByRole('link', { name: 'Storage', exact: true }).click();
    await expect(workspace.getByTestId('ws-storage-submenu')).toBeHidden();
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

test('Cookies page refreshes when target page changes and supports filters and attributes', async ({ popupPage, context }) => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    const title = req.url === '/other' ? 'Cookie Beta' : 'Cookie Alpha';
    res.end(`<!doctype html><title>${title}</title><body>${title}</body>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  let alphaPage;
  let betaPage;
  try {
    alphaPage = await context.newPage();
    await alphaPage.goto(`http://127.0.0.1:${port}/`);
    await alphaPage.evaluate(() => { document.cookie = 'alpha_cookie=alpha_val; path=/'; });

    betaPage = await context.newPage();
    await betaPage.goto(`http://localhost:${port}/other`);
    await betaPage.evaluate(() => { document.cookie = 'beta_cookie=beta_val; max-age=3600; path=/'; });

    const workspace = await openWorkspace(popupPage, context);
    await workspace.getByRole('navigation').getByRole('link', { name: 'Cookies' }).click();
    const frame = workspace.frameLocator('#workspacePage');

    await workspace.locator('#targetTab').selectOption('');
    await expect(frame.getByTestId('cookie-domain-label')).toHaveText('Select a target web tab above');

    await workspace.locator('#targetTab').selectOption({ label: 'Cookie Alpha' });
    await expect(frame.getByTestId('cookie-domain-label')).toHaveText('127.0.0.1');
    await expect(frame.getByTestId('cookie-list')).toContainText('alpha_cookie');
    await expect(frame.getByTestId('cookie-list')).not.toContainText('beta_cookie');

    await workspace.locator('#targetTab').selectOption({ label: 'Cookie Beta' });
    await expect(frame.getByTestId('cookie-domain-label')).toHaveText('localhost');
    await expect(frame.getByTestId('cookie-list')).toContainText('beta_cookie');
    await expect(frame.getByTestId('cookie-list')).not.toContainText('alpha_cookie');

    await frame.getByTestId('cookie-filter-session').click();
    await expect(frame.getByTestId('cookie-list')).toContainText('No session cookies found');
    await frame.getByTestId('cookie-filter-persistent').click();
    await expect(frame.getByTestId('cookie-list')).toContainText('beta_cookie');
    await frame.getByTestId('cookie-filter-all').click();

    await frame.getByTestId('cookie-add-btn').click();
    await frame.getByTestId('ck-edit-name').fill('qa_token');
    await frame.getByTestId('ck-edit-value').fill('tok123');
    await frame.getByTestId('ck-edit-samesite').selectOption('strict');
    await frame.getByTestId('ck-edit-expiry').selectOption('24h');
    await frame.getByTestId('ck-edit-save').click();
    await expect(frame.getByTestId('cookie-list')).toContainText('qa_token');
  } finally {
    if (alphaPage && !alphaPage.isClosed()) await alphaPage.close();
    if (betaPage && !betaPage.isClosed()) await betaPage.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('home target connected note shows full short URL or domain and last node for long URLs', async ({ popupPage, context }) => {
  const longPath = '/browse/drinks/soft-drinks/sugar-free/cola-zero-sugar-1-25l-bottle';
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    const title = req.url === longPath ? 'Long URL Page' : 'Short URL Page';
    res.end(`<!doctype html><title>${title}</title><body>Target</body>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const shortUrl = `http://127.0.0.1:${port}/short`;
  const longUrl = `http://127.0.0.1:${port}${longPath}`;
  let shortPage;
  let longPage;
  try {
    shortPage = await context.newPage();
    await shortPage.goto(shortUrl);
    longPage = await context.newPage();
    await longPage.goto(longUrl);

    const workspace = await openWorkspace(popupPage, context);
    await workspace.locator('#targetTab').selectOption({ label: 'Short URL Page' });
    await expect(workspace.getByTestId('ws-home-note-text')).toContainText(`Target connected: Short URL Page (${shortUrl}).`);
    await expect(workspace.getByTestId('ws-home-note-text')).toHaveAttribute('title', shortUrl);

    await workspace.locator('#targetTab').selectOption({ label: 'Long URL Page' });
    await expect(workspace.getByTestId('ws-home-note-text')).toContainText(
      `Target connected: Long URL Page (127.0.0.1:${port}/.../cola-zero-sugar-1-25l-bottle).`
    );
    await expect(workspace.getByTestId('ws-home-note-text')).toHaveAttribute('title', longUrl);
  } finally {
    if (shortPage && !shortPage.isClosed()) await shortPage.close();
    if (longPage && !longPage.isClosed()) await longPage.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('version stays in sync across manifests, package.json, and docs pages', async ({ context, extensionId }) => {
  const root = path.resolve(__dirname, '..');
  const pkgVer = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const chromeVer = JSON.parse(fs.readFileSync(path.join(root, 'src', 'manifest.json'), 'utf8')).version;
  const firefoxVer = JSON.parse(fs.readFileSync(path.join(root, 'src', 'manifest.firefox.json'), 'utf8')).version;
  expect(pkgVer).toBe(chromeVer);
  expect(firefoxVer).toBe(chromeVer);

  for (const doc of ['help.html', 'privacy-policy.html', 'welcome.html']) {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/${doc}`);
    const versions = await page.locator('[data-qakit-version]').allTextContents();
    expect(versions.length).toBeGreaterThan(0);
    for (const text of versions) {
      expect(text).toContain(chromeVer);
    }
    await expect(page).toHaveTitle(new RegExp(chromeVer.replace(/\./g, '\\.')));
    await page.close();
  }
});

test('Time & Epoch separates World Clock and Epoch & Timezone into submenu sub-pages', async ({ popupPage, context }) => {
  const workspace = await openWorkspace(popupPage, context);
  await workspace.getByTestId('ws-nav-time').click();
  await expect(workspace.getByTestId('ws-time-submenu')).toBeVisible();
  const frame = workspace.frameLocator('#workspacePage');
  await expect(frame.getByTestId('time-workspace-title')).toHaveText('World Clock');
  await expect(frame.locator('#panel-time .time-subtab-bar')).toBeHidden();
  await expect(frame.getByTestId('timesub-clock')).toBeVisible();
  await expect(frame.getByTestId('timesub-timestamp')).toBeHidden();

  await workspace.getByTestId('ws-nav-time-timestamp').click();
  await expect(workspace).toHaveURL(/#time\/timestamp$/);
  await expect(frame.getByTestId('time-workspace-title')).toHaveText('Epoch & Timezone');
  await expect(frame.getByTestId('timesub-timestamp')).toBeVisible();
  await expect(frame.getByTestId('timesub-clock')).toBeHidden();
});

test('workspace header icons sit inline beside titles on Console, Time, Audit, and Page Tools', async ({ popupPage, context }) => {
  const workspace = await openWorkspace(popupPage, context);
  const routesToCheck = ['#console', '#time', '#audit', '#inspect', '#rules', '#cookies'];
  for (const hash of routesToCheck) {
    await workspace.locator(`nav a[href="${hash}"]`).click();
    const frame = workspace.frameLocator('#workspacePage');
    const icon = frame.locator('.panel.active .ws-head-icon').first();
    await expect(icon).toBeVisible();
    const iconBox = await icon.boundingBox();
    const titleBox = await frame.locator('.panel.active h1, .panel.active h2').first().boundingBox();
    expect(iconBox && titleBox).toBeTruthy();
    expect(iconBox.x).toBeLessThan(titleBox.x);
    expect(Math.abs((iconBox.y + iconBox.height / 2) - (titleBox.y + titleBox.height / 2))).toBeLessThan(20);
  }
});
