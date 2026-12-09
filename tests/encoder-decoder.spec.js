// @ts-check
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

const PAGE_URL = pathToFileURL(path.resolve(__dirname, '../src/encoder-decoder.html')).href;
const SAMPLE_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJzdWIiOiJ1c2VyMTIzIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNzAwMDAwMDAwfQ.' +
  'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

test.describe('Encoder / Decoder Workbench', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(PAGE_URL);
  });

  test('JWT decode, visualizer, and HMAC encode/verify', async ({ page }) => {
    await expect(page.getByTestId('utilsub-jwt')).toBeVisible();

    await page.getByTestId('jwt-input').fill(SAMPLE_JWT);
    await page.getByTestId('jwt-decode-btn').click();

    await expect(page.getByTestId('jwt-decode-out')).toContainText('user123');
    await expect(page.locator('#jwtDecodeOut .ed-json-k').first()).toBeVisible();
    await expect(page.locator('#jwtDecodeOut .ed-json-s').first()).toBeVisible();
    await expect(page.locator('#jwtDecodeOut .ed-json-n').first()).toBeVisible();
    await expect(page.locator('#jwtVisualizer')).toBeVisible();
    const blocks = page.locator('#jwtDecodeOut .jwt-block');
    await expect(blocks).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const box = await blocks.nth(i).boundingBox();
      expect(box?.height).toBeGreaterThan(50);
    }

    // Status row is hidden when no secret is entered
    await expect(page.locator('#jwtStatusRow')).toBeHidden();

    // Verify mismatched secret reports invalid signature
    await page.locator('#jwtVerifySecret').fill('your-256-bit-secret');
    await expect(page.locator('#jwtStatusRow')).toBeVisible();
    await expect(page.locator('#jwtSigStatus')).toContainText('Invalid HS256 Signature');

    // Unsigned JWT encode (backward compatible)
    await page.getByTestId('jwt-pay-input').fill('{"sub":"qa_user"}');
    await page.locator('#jwtAddExpBtn').click();
    await expect(page.getByTestId('jwt-pay-input')).toHaveValue(/"exp":\s*\d+/);
    await page.locator('#jwtFmtJsonBtn').click();
    await page.getByTestId('jwt-encode-btn').click();
    await expect(page.getByTestId('jwt-encode-out')).toContainText('.UNSIGNED');

    // Signed JWT encode + round-trip verification
    await page.locator('#jwtSignSecret').fill('my-secret-key');
    await page.getByTestId('jwt-encode-btn').click();
    const signedToken = await page.locator('#jwtEncodeOut pre').textContent();
    expect(signedToken).not.toContain('.UNSIGNED');
    expect(signedToken?.split('.').length).toBe(3);

    await page.getByTestId('jwt-input').fill(signedToken || '');
    await page.locator('#jwtVerifySecret').fill('my-secret-key');
    await expect(page.locator('#jwtSigStatus')).toContainText('Signature Verified');

    // Sample and Clear buttons
    await page.locator('#jwtClearBtn').click();
    await expect(page.getByTestId('jwt-input')).toHaveValue('');
    await expect(page.locator('#jwtStatusRow')).toBeHidden();
    await page.locator('#jwtSampleBtn').click();
    await expect(page.getByTestId('jwt-decode-out')).toContainText('Ada Lovelace');
  });

  test('JWT decoded blocks fit above the fold at workspace viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1020, height: 680 });
    await page.locator('#jwtSampleBtn').click();
    const blocks = page.locator('#jwtDecodeOut .jwt-block');
    await expect(blocks).toHaveCount(3);
    const sigBox = await blocks.nth(2).boundingBox();
    expect(sigBox).not.toBeNull();
    expect((sigBox?.y || 0) + (sigBox?.height || 0)).toBeLessThanOrEqual(680);
  });

  test('Smart auto-detect routes pasted JWT from URL tab and copy preserves SVG icon', async ({ page }) => {
    await page.getByTestId('util-subtab-url').click();
    await page.getByTestId('url-input').fill(SAMPLE_JWT);
    await expect(page.locator('#edDetectBar')).toBeVisible();
    await expect(page.locator('#edDetectLabel')).toContainText('JWT detected');

    await page.locator('#edDetectSwitchBtn').click();
    await expect(page.getByTestId('utilsub-jwt')).toBeVisible();
    await expect(page.getByTestId('jwt-decode-out')).toContainText('user123');
    await expect(page.locator('#jwtDecodeOut .ed-json-k').first()).toBeVisible();
    await expect(page.locator('#jwtDecodeOut .ed-json-s').first()).toBeVisible();
    await expect(page.locator('#jwtDecodeOut .ed-json-n').first()).toBeVisible();

    // Copy button keeps its SVG icon while showing Copied feedback
    const copyBtn = page.getByTestId('jwt-copy-btn');
    await copyBtn.click();
    await expect(copyBtn.locator('svg')).toHaveCount(1);
    await expect(copyBtn).toContainText('Copied');
  });

  test('URL encode, decode, swap, and query breakdown', async ({ page }) => {
    await page.getByTestId('util-subtab-url').click();
    await expect(page.getByTestId('utilsub-url')).toBeVisible();

    await page.getByTestId('url-input').fill('hello world & qa=1');
    await page.getByTestId('url-encode-btn').click();
    await expect(page.getByTestId('url-output')).toHaveValue('hello%20world%20%26%20qa%3D1');

    await page.locator('#urlSwapBtn').click();
    await expect(page.getByTestId('url-output')).toHaveValue('hello world & qa=1');

    // Full URL breakdown
    await page.getByTestId('url-input').fill('https://example.com/api?user=ada%20lovelace&role=qa');
    await page.getByTestId('url-decode-btn').click();
    await expect(page.locator('#urlInspectorCard')).toBeVisible();
    await expect(page.locator('#urlParamsBody')).toContainText('ada lovelace');
  });

  test('Base64 UTF-8, URL-safe, decode, and layout dimensions', async ({ page }) => {
    await page.getByTestId('util-subtab-base64').click();
    await expect(page.getByTestId('utilsub-base64')).toBeVisible();

    const inputBox = await page.getByTestId('b64-input').boundingBox();
    expect(inputBox?.width).toBeGreaterThan(420);
    expect(inputBox?.height).toBeGreaterThan(100);

    await page.getByTestId('b64-input').fill('hello ✓');
    await page.getByTestId('b64-encode-btn').click();
    await expect(page.getByTestId('b64-output')).toHaveValue(Buffer.from('hello ✓').toString('base64'));

    await page.getByTestId('b64-url-enc-btn').click();
    const urlSafe = await page.getByTestId('b64-output').inputValue();
    expect(urlSafe).not.toMatch(/[+/=]/);

    await page.locator('#b64SwapBtn').click();
    await expect(page.getByTestId('b64-output')).toHaveValue('hello ✓');
  });

  test('HTML entities, JSON escape, and Unicode escape', async ({ page }) => {
    await page.getByTestId('util-subtab-html').click();
    await expect(page.getByTestId('utilsub-html')).toBeVisible();

    await page.locator('#htmlInput').fill('<div class="x">A & B</div>');
    await page.locator('#htmlEncBtn').click();
    await expect(page.locator('#htmlOutput')).toHaveValue('&lt;div class=&quot;x&quot;&gt;A &amp; B&lt;/div&gt;');

    await page.locator('#htmlSwapBtn').click();
    await page.locator('#htmlDecBtn').click();
    await expect(page.locator('#htmlOutput')).toHaveValue('<div class="x">A & B</div>');

    await page.locator('#htmlInput').fill('✓');
    await page.locator('#uniEscBtn').click();
    await expect(page.locator('#htmlOutput')).toHaveValue('\\u2713');

    await page.locator('#htmlInput').fill('line1\n"line2"');
    await page.locator('#jsonEscBtn').click();
    await expect(page.locator('#htmlOutput')).toHaveValue('line1\\n\\"line2\\"');
    await page.locator('#htmlSwapBtn').click();
    await page.locator('#jsonUnescBtn').click();
    await expect(page.locator('#htmlOutput')).toHaveValue('line1\n"line2"');
  });

  test('Hex and Binary encoding/decoding', async ({ page }) => {
    await page.getByTestId('util-subtab-hex').click();
    await expect(page.getByTestId('utilsub-hex')).toBeVisible();

    await page.locator('#hexInput').fill('Hi');
    await page.locator('#hexEncBtn').click();
    await expect(page.locator('#hexOutput')).toHaveValue('48 69');

    await page.locator('#hexDelim').selectOption(':');
    await page.locator('#hexEncBtn').click();
    await expect(page.locator('#hexOutput')).toHaveValue('48:69');

    await page.locator('#hexDelim').selectOption(' ');
    await page.locator('#binEncBtn').click();
    await expect(page.locator('#hexOutput')).toHaveValue('01001000 01101001');

    await page.locator('#hexSwapBtn').click();
    await expect(page.locator('#hexOutput')).toHaveValue('Hi');
  });

  test('Hash generator computes SHA-256 and HMAC-SHA256', async ({ page }) => {
    await page.getByTestId('util-subtab-hash').click();
    await expect(page.getByTestId('utilsub-hash')).toBeVisible();

    await page.locator('#hashInput').fill('abc');
    await expect(page.locator('#hashResults')).toContainText(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );

    await page.locator('#hashHmacSecret').fill('secret');
    await expect(page.locator('#hashResults')).toContainText('HMAC-SHA256');

    await page.locator('#hashUpperToggle').check();
    await expect(page.locator('#hashResults')).toContainText(
      'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD'
    );
  });

  test('Theme toggle switches dark-theme class', async ({ page }) => {
    await expect(page.locator('body')).not.toHaveClass(/dark-theme/);
    await page.locator('#edThemeToggle').click();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
    await page.locator('#edThemeToggle').click();
    await expect(page.locator('body')).not.toHaveClass(/dark-theme/);
  });
});
