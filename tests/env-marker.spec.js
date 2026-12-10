// @ts-check
/**
 * Tests for the Environment Marker.
 *
 * Two test suites:
 *
 * Suite 1 — popup panel UI (envmarker.js):
 *   Tests the configuration panel inside the extension popup where users
 *   manage their list of environment rules.
 *
 * Suite 2 — injected marker logic (env-marker.js):
 *   Injects env-marker.js directly into a plain page (no extension needed) and
 *   verifies the banner element rendered on the page. Mirrors exactly what
 *   background.js does when it injects the marker into a real tab.
 */

const { test: baseTest, expect } = require('@playwright/test');
const { test } = require('./fixtures');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ENV_MARKER_JS = path.resolve(__dirname, '..', 'src', 'env-marker.js');
const ENVMARKER_JS = path.resolve(__dirname, '..', 'src', 'envmarker.js');
const BACKGROUND_JS = path.resolve(__dirname, '..', 'src', 'background.js');

function loadEnvNameHelpers() {
  const src = fs.readFileSync(ENVMARKER_JS, 'utf8');
  const start = src.indexOf('function normalizeEnvName(');
  const end = src.indexOf('// Position options per variant');
  if (start === -1 || end === -1) {
    throw new Error('Could not locate name helpers in src/envmarker.js');
  }
  const sandbox = {};
  vm.runInNewContext(src.slice(start, end) + '; var __ENV_COLOR_PALETTE = ENV_COLOR_PALETTE;', sandbox);
  return {
    validateEnvName: sandbox.validateEnvName,
    uniqueDefaultEnvName: sandbox.uniqueDefaultEnvName,
    pickRandomEnvColor: sandbox.pickRandomEnvColor,
    ENV_COLOR_PALETTE: sandbox.__ENV_COLOR_PALETTE,
  };
}

function loadFindMatchingEnv() {
  const src = fs.readFileSync(BACKGROUND_JS, 'utf8');
  const start = src.indexOf('function splitEnvPatterns(');
  const end = src.indexOf('// Refresh env markers on all tabs');
  if (start === -1 || end === -1) {
    throw new Error('Could not locate findMatchingEnv in src/background.js');
  }
  const sandbox = { URL, RegExp };
  vm.runInNewContext(src.slice(start, end), sandbox);
  return sandbox.findMatchingEnv;
}

async function openEnvMarkerPanel(popup) {
  await popup.homeTile('envmarker').click();
  await expect(popup.panel('envmarker')).toHaveClass(/active/);
}

// ─── Suite 1: Popup panel UI ─────────────────────────────────────────────────

test.describe('Env Marker — popup panel', () => {
  test('panel opens from the home tile', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await expect(popup.panel('envmarker')).toBeVisible();
  });

  test('Add and Reset buttons are visible', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await expect(popup.envmarkerAddBtn).toBeVisible();
    await expect(popup.envmarkerResetBtn).toBeVisible();
  });

  test('default environments are loaded into the list', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    // Wait for async loadEnvs() to render rows
    await expect(popup.envmarkerListEnvRow).toHaveCount(4);
  });

  test('each default environment row has an enable checkbox', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await expect(popup.envmarkerListEnvEnabled).toHaveCount(4);
  });

  test('each default environment row has a delete button', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await expect(popup.envmarkerListEnvDelete).toHaveCount(4);
  });

  test('default rows include STAGING, UAT, DEV environments', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    const listText = await popup.envmarkerList.innerText();
    expect(listText).toContain('STAGING');
    expect(listText).toContain('UAT');
    expect(listText).toContain('DEV');
  });

  test('clicking a row header expands its detail section', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    const firstHeader = popup.envmarkerListEnvRowHeader.first();
    await firstHeader.click();
    await expect(popup.envmarkerListEnvRow.first()).toHaveClass(/expanded/);
  });

  test('deleting a row removes it from the list', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await expect(popup.envmarkerListEnvRow).toHaveCount(4);
    await popup.envmarkerListEnvDelete.first().click();
    await expect(popupPage.getByTestId('env-confirm-overlay')).toBeVisible();
    await popupPage.getByTestId('env-confirm-cancel').click();
    await expect(popup.envmarkerListEnvRow).toHaveCount(4);
    await popup.envmarkerListEnvDelete.first().click();
    await popupPage.getByTestId('env-confirm-ok').click();
    await expect(popup.envmarkerListEnvRow).toHaveCount(3);
  });

  test('Reset button restores all 4 default rows', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    // Delete one row first
    await popup.envmarkerListEnvDelete.first().click();
    await popupPage.getByTestId('env-confirm-ok').click();
    await expect(popup.envmarkerListEnvRow).toHaveCount(3);
    // Reset also uses the local confirmation modal
    await popup.envmarkerResetBtn.click();
    await expect(popupPage.getByTestId('env-confirm-overlay')).toBeVisible();
    await popupPage.getByTestId('env-confirm-ok').click();
    await expect(popup.envmarkerListEnvRow).toHaveCount(4);
  });

  test('editing pattern saves comma-separated URLs', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await popup.envmarkerListEnvRowHeader.first().click();
    const patternInput = popup.envmarkerListEnvRow.first().getByTestId('env-pattern-input');
    const multiPattern = '*.staging.example.com, *.qa.example.com';
    await patternInput.fill(multiPattern);
    await patternInput.dispatchEvent('change');
    await expect(patternInput).toHaveValue(multiPattern);
  });

  test('typing in Name field updates row title immediately', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await popup.envmarkerAddBtn.click();
    const firstRow = popup.envmarkerListEnvRow.first();
    const nameInput = firstRow.getByTestId('env-name-input');
    await nameInput.fill('QA2');
    await expect(firstRow.locator('.env-row-name')).toHaveText('QA2');
  });

  test('blank and duplicate names show validation errors', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await popup.envmarkerAddBtn.click();
    const firstRow = popup.envmarkerListEnvRow.first();
    const nameInput = firstRow.getByTestId('env-name-input');
    const nameError = firstRow.getByTestId('env-name-error');

    await nameInput.fill('   ');
    await expect(nameError).toBeVisible();
    await expect(nameError).toHaveText('Name is required');

    await nameInput.fill('🔵 UAT');
    await expect(nameError).toBeVisible();
    await expect(nameError).toHaveText('Name already exists');
  });

  test('blank URL pattern shows validation error and is not saved', async ({ popup, popupPage }) => {
    await openEnvMarkerPanel(popup);
    await popup.envmarkerListEnvRowHeader.first().click();
    const firstRow = popup.envmarkerListEnvRow.first();
    const patternInput = firstRow.getByTestId('env-pattern-input');
    const originalPattern = await patternInput.inputValue();
    await patternInput.fill('   ');
    await patternInput.dispatchEvent('change');
    const err = firstRow.getByTestId('env-pattern-error');
    await expect(err).toBeVisible();
    await expect(err).toHaveText('URL pattern is required');

    const stored = await popupPage.evaluate(async () => (await chrome.storage.local.get('qakit_env_marker_envs')).qakit_env_marker_envs);
    expect(stored[0].pattern).toBe(originalPattern);
  });
});

// ─── Suite 2: Injected marker logic (plain page, no extension) ───────────────

baseTest.describe('Env Marker — injected banner logic', () => {
  const MARKER_ID = '__qkit-env-marker';

  async function injectMarker(page, cfg) {
    await page.evaluate((c) => { window.__qkitEnvMarker = c; }, cfg);
    await page.addScriptTag({ path: ENV_MARKER_JS });
  }

  baseTest('bar variant renders an element on the page', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'STAGING', variant: 'bar', position: 'top', color: '#ea580c', textColor: '#ffffff', opacity: 85 });
    await expect(page.locator(`#${MARKER_ID}`)).toBeVisible();
  });

  baseTest('bar variant shows the configured name', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'UAT', variant: 'bar', position: 'top', color: '#2563eb', textColor: '#ffffff', opacity: 85 });
    const text = await page.locator(`#${MARKER_ID}`).textContent();
    expect(text).toBe('UAT');
  });

  baseTest('bar at top has position fixed with top:0', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'DEV', variant: 'bar', position: 'top', color: '#dc2626', textColor: '#fff', opacity: 90 });
    const styles = await page.locator(`#${MARKER_ID}`).evaluate((el) => ({
      position: el.style.position,
      top: el.style.top,
    }));
    expect(styles.position).toBe('fixed');
    expect(styles.top).toBe('0px');
  });

  baseTest('bar at bottom has bottom:0', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'DEV', variant: 'bar', position: 'bottom', color: '#dc2626', textColor: '#fff', opacity: 90 });
    const bottom = await page.locator(`#${MARKER_ID}`).evaluate((el) => el.style.bottom);
    expect(bottom).toBe('0px');
  });

  baseTest('pill variant renders with border-radius style', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'STAGING', variant: 'pill', position: 'top-right', color: '#ea580c', textColor: '#fff', opacity: 85 });
    const radius = await page.locator(`#${MARKER_ID}`).evaluate((el) => el.style.borderRadius);
    expect(radius).toBe('999px');
  });

  baseTest('hidden config prevents rendering', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'STAGING', variant: 'bar', position: 'top', hidden: true, opacity: 85 });
    await expect(page.locator(`#${MARKER_ID}`)).toHaveCount(0);
  });

  baseTest('missing name config prevents rendering', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { variant: 'bar', position: 'top', opacity: 85 });
    await expect(page.locator(`#${MARKER_ID}`)).toHaveCount(0);
  });

  baseTest('double-click hides the marker', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'STAGING', variant: 'bar', position: 'top', color: '#ea580c', textColor: '#fff', opacity: 85 });
    await expect(page.locator(`#${MARKER_ID}`)).toBeVisible();
    await page.locator(`#${MARKER_ID}`).dblclick();
    await expect(page.locator(`#${MARKER_ID}`)).toBeHidden();
  });

  baseTest('re-injection removes the previous marker', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    await injectMarker(page, { name: 'STAGING', variant: 'bar', position: 'top', color: '#ea580c', textColor: '#fff', opacity: 85 });
    await injectMarker(page, { name: 'UAT', variant: 'bar', position: 'top', color: '#2563eb', textColor: '#fff', opacity: 85 });
    // Only one marker should exist
    await expect(page.locator(`#${MARKER_ID}`)).toHaveCount(1);
    const text = await page.locator(`#${MARKER_ID}`).textContent();
    expect(text).toBe('UAT');
  });

  baseTest('bar variant coerces pill position to top', async ({ page }) => {
    await page.setContent('<html><body></body></html>');
    // bar + top-right is invalid — should coerce to top
    await injectMarker(page, { name: 'DEV', variant: 'bar', position: 'top-right', color: '#dc2626', textColor: '#fff', opacity: 85 });
    const top = await page.locator(`#${MARKER_ID}`).evaluate((el) => el.style.top);
    expect(top).toBe('0px');
  });
});

// ─── Suite 3: URL pattern matching (background.js) ───────────────────────────

baseTest.describe('Env Marker — URL pattern matching', () => {
  const findMatchingEnv = loadFindMatchingEnv();

  baseTest('matches any of multiple comma-separated hostnames', () => {
    const envs = [
      { id: 'stg', name: 'STAGING', pattern: '*.staging.example.com, qa.example.com, localhost', enabled: true },
    ];
    expect(findMatchingEnv(envs, 'https://app.staging.example.com/home')?.id).toBe('stg');
    expect(findMatchingEnv(envs, 'https://qa.example.com/login')?.id).toBe('stg');
    expect(findMatchingEnv(envs, 'http://localhost:3000/dashboard')?.id).toBe('stg');
    expect(findMatchingEnv(envs, 'https://prod.example.com/') ?? null).toBeNull();
  });

  baseTest('matches comma-separated full URLs with wildcards', () => {
    const envs = [
      { id: 'uat', name: 'UAT', pattern: 'https://app1.example.com/*, https://app2.example.com/admin*', enabled: true },
    ];
    expect(findMatchingEnv(envs, 'https://app1.example.com/orders/123')?.id).toBe('uat');
    expect(findMatchingEnv(envs, 'https://app2.example.com/admin/users')?.id).toBe('uat');
    expect(findMatchingEnv(envs, 'https://app2.example.com/public') ?? null).toBeNull();
  });

  baseTest('matches mixed wildcard and regex patterns', () => {
    const envs = [
      { id: 'mix', name: 'PREPROD', pattern: '*.dev.local, regex:preprod|uat', enabled: true },
    ];
    expect(findMatchingEnv(envs, 'https://web.dev.local/')?.id).toBe('mix');
    expect(findMatchingEnv(envs, 'https://portal-uat.example.com/')?.id).toBe('mix');
    expect(findMatchingEnv(envs, 'https://www.example.com/') ?? null).toBeNull();
  });

  baseTest('preserves commas inside regex {m,n} quantifiers', () => {
    const envs = [
      { id: 'rx', name: 'REGEX', pattern: 'regex:^https://[a-z]{2,5}\\.staging\\.com, qa.example.com', enabled: true },
    ];
    expect(findMatchingEnv(envs, 'https://app.staging.com/')?.id).toBe('rx');
    expect(findMatchingEnv(envs, 'https://qa.example.com/')?.id).toBe('rx');
    expect(findMatchingEnv(envs, 'https://a.staging.com/') ?? null).toBeNull();
  });

  baseTest('ignores empty entries from extra commas or whitespace', () => {
    const envs = [
      { id: 'ws', name: 'STG', pattern: ' , *.staging.example.com , , ', enabled: true },
    ];
    expect(findMatchingEnv(envs, 'https://api.staging.example.com/')?.id).toBe('ws');
    expect(findMatchingEnv(envs, 'https://example.com/') ?? null).toBeNull();
  });

  baseTest('skips disabled rules even when a comma-separated pattern matches', () => {
    const envs = [
      { id: 'off', name: 'OFF', pattern: 'a.example.com, b.example.com', enabled: false },
    ];
    expect(findMatchingEnv(envs, 'https://b.example.com/') ?? null).toBeNull();
  });
});

// ─── Suite 4: Name validation (envmarker.js) ─────────────────────────────────

baseTest.describe('Env Marker — name validation', () => {
  const { validateEnvName, uniqueDefaultEnvName, pickRandomEnvColor, ENV_COLOR_PALETTE } = loadEnvNameHelpers();

  baseTest('rejects blank or whitespace-only names', () => {
    const envs = [{ name: 'STAGING' }, { name: 'UAT' }];
    expect(validateEnvName('', envs, 0)).toBe('Name is required');
    expect(validateEnvName('   ', envs, 0)).toBe('Name is required');
  });

  baseTest('rejects duplicate names case-insensitively and ignores self', () => {
    const envs = [{ name: 'STAGING' }, { name: 'UAT' }];
    expect(validateEnvName('uat', envs, 0)).toBe('Name already exists');
    expect(validateEnvName('  UAT  ', envs, 0)).toBe('Name already exists');
    expect(validateEnvName('STAGING', envs, 0)).toBe('');
  });

  baseTest('generates unique default names when adding multiple markers', () => {
    expect(uniqueDefaultEnvName([{ name: 'STAGING' }])).toBe('🏷 NEW ENV');
    expect(uniqueDefaultEnvName([{ name: '🏷 NEW ENV' }])).toBe('🏷 NEW ENV 2');
    expect(uniqueDefaultEnvName([{ name: '🏷 NEW ENV' }, { name: '🏷 NEW ENV 2' }])).toBe('🏷 NEW ENV 3');
  });

  baseTest('picks a valid random hex color preferring unused palette colors', () => {
    const usedAllButOne = ENV_COLOR_PALETTE.slice(0, -1).map(color => ({ color }));
    const picked = pickRandomEnvColor(usedAllButOne);
    expect(picked).toBe(ENV_COLOR_PALETTE[ENV_COLOR_PALETTE.length - 1]);

    const usedAll = ENV_COLOR_PALETTE.map(color => ({ color }));
    const fallback = pickRandomEnvColor(usedAll);
    expect(fallback).toMatch(/^#[0-9a-f]{6}$/i);
    expect(ENV_COLOR_PALETTE).not.toContain(fallback);
  });

  baseTest('never repeats a color across many consecutive additions', () => {
    const envs = [];
    const seen = new Set();
    for (let i = 0; i < 30; i++) {
      const color = pickRandomEnvColor(envs);
      expect(seen.has(color.toLowerCase())).toBe(false);
      seen.add(color.toLowerCase());
      envs.push({ color });
    }
  });
});
