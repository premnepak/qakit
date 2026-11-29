// @ts-check
/**
 * Tests for the Element Inspector and Spacing Inspector (inspector.js).
 *
 * inspector.js is a self-contained MAIN-world script — it has no chrome.*
 * calls, so we can inject it directly via addScriptTag and drive it with
 * synthetic mouse events, without needing the full extension popup flow.
 *
 * Strategy:
 *   1. Set window.__qInspectorActive + __qInspectorMode BEFORE injecting.
 *   2. addScriptTag({ path: 'src/inspector.js' }) — installs listeners.
 *   3. Dispatch mousemove on a target element.
 *   4. Wait one rAF cycle so the async rAF callback fires.
 *   5. Assert the overlay/panel DOM.
 */

const { test, expect } = require('@playwright/test');
const path = require('path');

const INSPECTOR_JS = path.resolve(__dirname, '..', 'src', 'inspector.js');

// ─── Helper: inject inspector into a page in the given mode ──────────────────

async function injectInspector(page, mode = 'spacing') {
  // Must set flags BEFORE the script runs (it reads them on install)
  await page.evaluate((m) => {
    window.__qInspectorMode   = m;
    window.__qInspectorActive = true;
    // Ensure a clean install each time (no leftover state from a prior injection)
    delete window.__qInspectorInstalled;
  }, mode);
  await page.addScriptTag({ path: INSPECTOR_JS });
}

// Helper: move the real cursor over an element and flush the rAF.
// Using hover() instead of dispatchEvent keeps clientX/clientY at the
// element's centre, preventing a native mousemove at (0,0) from racing
// with the rAF callback and picking up the <html> element instead.
// The double hover+rAF sequence handles a CI Xvfb edge case where Playwright
// dispatches a synthetic mousemove on <body> after the first rAF flush,
// causing the inspector to re-render for body (no margins → margin box hidden,
// no overlay → green overlay hidden). The second hover re-anchors the cursor
// back onto the target element so the final state is correct.
async function hoverAndFlush(page, selector) {
  await page.locator(selector).hover();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.locator(selector).hover();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// ─── Simple test fixture HTML ─────────────────────────────────────────────────
//
//   ┌──────────────────────────────────┐
//   │ #box-a  100×50  background:red   │
//   │                                  │  ← 20px gap (margin-bottom on #box-a)
//   │ #box-b  100×50  background:blue  │
//   └──────────────────────────────────┘
//   #row contains two 80×40 siblings side-by-side with 16px gap (margin-right)

const FIXTURE_HTML = `<!DOCTYPE html><html><body style="margin:0;padding:40px;font-family:sans-serif">
  <div id="box-a" style="width:100px;height:50px;background:red;margin-bottom:20px"></div>
  <div id="box-b" style="width:100px;height:50px;background:blue;padding:8px 12px;
       border:2px solid navy;margin-top:0"></div>
  <div id="row" style="display:flex;margin-top:40px">
    <div id="left"  style="width:80px;height:40px;background:green;margin-right:16px"></div>
    <div id="right" style="width:80px;height:40px;background:orange"></div>
  </div>
  <div id="flex-card" style="display:flex;justify-content:center;align-items:center;gap:12px;min-height:48px;border-radius:800px;background:#DF0000;padding:4px 24px;margin-top:40px">
  </div>
</body></html>`;

for (const mode of ['inspect', 'spacing']) {
  test.describe(`${mode} panel dragging`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.setContent(FIXTURE_HTML);
      await injectInspector(page, mode);
      await hoverAndFlush(page, '#box-a');
    });

    const panelSelector = mode === 'inspect' ? '#__q-inspector-badge' : '#__q-spacing-panel';

    async function dragPanel(page, dx, dy) {
      const header = await page.locator(`${panelSelector} .__q-panel-drag`).boundingBox();
      if (!header) throw new Error('Inspector title bar is not visible');
      const x = header.x + 20;
      const y = header.y + header.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 10 });
      await page.mouse.up();
    }

    test('unpinned panel moves without changing selection or pin state, and keeps its position on new hover', async ({ page }) => {
      const panel = page.locator(panelSelector);
      const before = await panel.boundingBox();
      if (!before) throw new Error('Inspector panel is not visible');
      const text = await panel.innerText();
      const overlay = await page.locator('#__q-inspector-overlay').boundingBox();

      await dragPanel(page, 350, 80);

      const after = await panel.boundingBox();
      if (!after) throw new Error('Inspector panel disappeared after dragging');
      expect(after.x).toBeCloseTo(before.x + 350, 0);
      expect(after.y).toBeCloseTo(before.y + 80, 0);
      expect(await panel.innerText()).toBe(text);
      expect(await page.locator('#__q-inspector-overlay').boundingBox()).toEqual(overlay);
      expect(await page.evaluate(() => !!window.__qInspectorPinned)).toBe(false);

      await hoverAndFlush(page, '#box-b');
      const updated = await panel.boundingBox();
      expect(updated?.x).toBeCloseTo(after.x, 0);
      expect(updated?.y).toBeCloseTo(after.y, 0);
      if (mode === 'inspect') await expect(panel).toContainText('box-b');
      else await expect(panel).toContainText('Padding T/B');
    });

    test('pinned panel stays pinned after dragging and existing controls still work', async ({ page }) => {
      await page.keyboard.press('p');
      await dragPanel(page, 350, 40);
      expect(await page.evaluate(() => window.__qInspectorPinned)).toBe(true);

      if (mode === 'inspect') {
        await page.locator(`${panelSelector} [data-style="xpath"]`).click();
        await expect(page.locator(panelSelector)).toContainText('box-a');
        await page.locator('#__q-pin-label').click();
      } else {
        await page.keyboard.press('a');
        await expect(page.locator('#__q-gap-all-layer')).toBeVisible();
        await page.keyboard.press('p');
      }
      expect(await page.evaluate(() => window.__qInspectorPinned)).toBe(false);
      await hoverAndFlush(page, '#box-b');
      if (mode === 'inspect') await expect(page.locator(panelSelector)).toContainText('box-b');
      else await expect(page.locator(panelSelector)).toContainText('Padding T/B');
    });

    test('drag position is clamped at viewport edges and survives scroll and resize', async ({ page }) => {
      const panel = page.locator(panelSelector);
      await page.keyboard.press('p');
      await dragPanel(page, -1000, -1000);
      const topLeft = await panel.boundingBox();
      expect(topLeft?.x).toBe(8);
      expect(topLeft?.y).toBe(8);

      await dragPanel(page, 2000, 2000);
      const bottomRight = await panel.boundingBox();
      if (!bottomRight) throw new Error('Inspector panel is not visible');
      expect(bottomRight.x + bottomRight.width).toBeCloseTo(1272, 0);
      expect(bottomRight.y + bottomRight.height).toBeCloseTo(992, 0);

      await page.evaluate(() => {
        document.body.style.minHeight = '2500px';
        window.scrollTo(0, 100);
      });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const afterScroll = await panel.boundingBox();
      expect(afterScroll?.x).toBeCloseTo(bottomRight.x, 0);
      expect(afterScroll?.y).toBeCloseTo(bottomRight.y, 0);
      await page.setViewportSize({ width: 900, height: 800 });
      await expect.poll(async () => {
        const rect = await panel.boundingBox();
        return !!rect && rect.x >= 8 && rect.y >= 8 &&
          rect.x + rect.width <= 893 && rect.y + rect.height <= 793;
      }).toBe(true);
    });

    test('Escape cancels an in-progress drag and exit clears the chosen position', async ({ page }) => {
      const panel = page.locator(panelSelector);
      const header = await panel.locator('.__q-panel-drag').boundingBox();
      if (!header) throw new Error('Inspector title bar is not visible');
      await page.mouse.move(header.x + 20, header.y + 10);
      await page.mouse.down();
      await page.mouse.move(700, 100);
      await page.keyboard.press('Escape');
      await page.mouse.move(800, 200);
      await page.mouse.up();
      await expect(panel).toBeHidden();
      await expect(page.locator('#__q-inspector-overlay')).toBeHidden();

      await page.evaluate(() => { window.__qInspectorActive = true; });
      await page.addScriptTag({ path: INSPECTOR_JS });
      await hoverAndFlush(page, '#box-a');
      const rect = await panel.boundingBox();
      expect(rect?.x).toBeLessThan(200);
    });
  });
}

// ─── SPACING INSPECTOR tests ──────────────────────────────────────────────────

test.describe('Spacing Inspector', () => {
  let page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.setContent(FIXTURE_HTML);
    await injectInspector(page, 'spacing');
  });

  test.afterEach(async () => {
    await page.close();
  });

  test('content box overlay appears on hover', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-spacing-content')).toBeVisible();
  });

  test('padding box appears when element has padding', async () => {
    await hoverAndFlush(page, '#box-b');
    await expect(page.locator('#__q-spacing-padding')).toBeVisible();
  });

  test('margin box appears when element has margin', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-spacing-margin')).toBeVisible();
  });

  test('spacing panel is displayed', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-spacing-panel')).toBeVisible();
  });

  test('spacing panel shows correct W × H', async () => {
    await hoverAndFlush(page, '#box-a');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('100');
    expect(text).toContain('50');
  });

  test('spacing panel shows correct padding values for #box-b', async () => {
    await hoverAndFlush(page, '#box-b');
    const text = await page.locator('#__q-spacing-panel').innerText();
    // padding: 8px 12px → T/B = 8, L/R = 12
    expect(text).toContain('8');
    expect(text).toContain('12');
  });

  test('gap to previous sibling shown in panel (vertical)', async () => {
    // #box-b follows #box-a which has margin-bottom:20px → gap = 20px
    await hoverAndFlush(page, '#box-b');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toMatch(/Gap to prev/);
    expect(text).toContain('20 px');
  });

  test('gap to next sibling shown in panel (vertical)', async () => {
    // #box-a precedes #box-b with a 20px gap
    await hoverAndFlush(page, '#box-a');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toMatch(/Gap to next/);
    expect(text).toContain('20 px');
  });

  test('gap box overlay rendered for previous sibling', async () => {
    await hoverAndFlush(page, '#box-b');
    await expect(page.locator('#__q-gap-prev')).toBeVisible();
  });

  test('gap box overlay rendered for next sibling', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-gap-next')).toBeVisible();
  });

  test('gap label shows px value on the gap box', async () => {
    await hoverAndFlush(page, '#box-a');
    const label = await page.locator('#__q-gap-next-lbl').textContent();
    expect(label).toBe('20px');
  });

  test('horizontal gap detected for side-by-side siblings', async () => {
    // #left has margin-right:16px → gap to #right = 16px
    await hoverAndFlush(page, '#left');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('16 px');
  });

  test('A toggles page-wide gap overlays in spacing mode', async () => {
    await hoverAndFlush(page, '#box-a');
    await page.keyboard.press('a');

    await expect(page.locator('#__q-gap-all-layer')).toBeVisible();
    await expect(page.locator('#__q-gap-all-layer > div')).toHaveCount(8);
  });

  test('A toggle clears page-wide gap overlays when pressed again', async () => {
    await hoverAndFlush(page, '#box-a');
    await page.keyboard.press('a');
    await expect(page.locator('#__q-gap-all-layer')).toBeVisible();

    await page.keyboard.press('a');
    await expect(page.locator('#__q-gap-all-layer')).toBeHidden();
    await expect(page.locator('#__q-gap-all-layer > div')).toHaveCount(0);
  });

  test('overlays hidden after hovering another element', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-spacing-content')).toBeVisible();
    // Hover a different element — inspector calls hideAll() then re-positions
    await hoverAndFlush(page, '#box-b');
    // The content box should have moved (still visible, now over box-b)
    await expect(page.locator('#__q-spacing-content')).toBeVisible();
  });

  test('first element has no gap-to-prev', async () => {
    // #box-a has no previousElementSibling so no gap-prev box
    await hoverAndFlush(page, '#box-a');
    const prevBox = page.locator('#__q-gap-prev');
    // Either not present or hidden
    const count = await prevBox.count();
    if (count > 0) {
      await expect(prevBox).toBeHidden();
    }
  });

  // ── Layout section ────────────────────────────────────────────────────────

  test('panel shows display value', async () => {
    await hoverAndFlush(page, '#flex-card');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('Display');
    expect(text).toContain('flex');
  });

  test('panel shows justify-content for flex element', async () => {
    await hoverAndFlush(page, '#flex-card');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('Justify');
    expect(text).toContain('center');
  });

  test('panel shows align-items for flex element', async () => {
    await hoverAndFlush(page, '#flex-card');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('Align');
    expect(text).toContain('center');
  });

  test('panel shows css gap for flex element', async () => {
    await hoverAndFlush(page, '#flex-card');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('Gap');
    expect(text).toContain('12px');
  });

  test('panel shows min-height when non-zero', async () => {
    await hoverAndFlush(page, '#flex-card');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('Min height');
    expect(text).toContain('48px');
  });

  test('panel does not show flex layout props for non-flex element', async () => {
    await hoverAndFlush(page, '#box-a');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).not.toContain('Justify');
    expect(text).not.toContain('Align items');
  });

  // ── Style section ────────────────────────────────────────────────────────

  test('panel shows border-radius when non-zero', async () => {
    await hoverAndFlush(page, '#flex-card');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).toContain('Border radius');
    expect(text).toContain('800px');
  });

  test('panel does not show border-radius for element with none', async () => {
    await hoverAndFlush(page, '#box-a');
    const text = await page.locator('#__q-spacing-panel').innerText();
    expect(text).not.toContain('Border radius');
  });
});

// ─── ELEMENT INSPECTOR tests ──────────────────────────────────────────────────

test.describe('Element Inspector', () => {
  let page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.setContent(FIXTURE_HTML);
    await injectInspector(page, 'inspect');
  });

  test.afterEach(async () => {
    await page.close();
  });

  test('green overlay appears on hover', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-inspector-overlay')).toBeVisible();
  });

  test('badge appears with element tag', async () => {
    await hoverAndFlush(page, '#box-a');
    const badge = page.locator('#__q-inspector-badge');
    await expect(badge).toBeVisible();
    const text = await badge.innerText();
    expect(text.toLowerCase()).toContain('div');
  });

  test('badge shows element id and css selector', async () => {
    await hoverAndFlush(page, '#box-a');
    const text = await page.locator('#__q-inspector-badge').innerText();
    // Inspect mode badge shows locator info — id, CSS path, XPath
    expect(text).toContain('box-a');
    expect(text).toContain('#box-a');
  });

  test('inspector deactivates when __qHideAll is called', async () => {
    await hoverAndFlush(page, '#box-a');
    await expect(page.locator('#__q-inspector-overlay')).toBeVisible();

    // Deactivation calls __qHideAll (the same path taken by the popup deactivateInspector)
    await page.evaluate(() => {
      window.__qInspectorActive = false;
      if (typeof window.__qHideAll === 'function') window.__qHideAll();
    });

    await expect(page.locator('#__q-inspector-overlay')).toBeHidden();
  });

  // ── Fix 75: rAF race regression ──────────────────────────────────────────
  // The mousemove handler schedules a rAF callback. If __qInspectorActive flips
  // to false BEFORE the callback fires, the callback must re-check the flag
  // and bail out — otherwise the green overlay stays stuck on screen.
  test('rAF callback bails out when deactivated mid-flight (Fix 75)', async () => {
    // Dispatch mousemove + flip the flag synchronously, before rAF fires.
    await page.evaluate(() => {
      const t = document.querySelector('#box-a');
      t.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true }));
      window.__qInspectorActive = false;
    });
    // Flush two rAF cycles — gives the scheduled callback room to run + bail.
    await page.evaluate(() =>
      new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    // Overlay must NOT be visible after deactivation.
    await expect(page.locator('#__q-inspector-overlay')).toBeHidden();
  });

  test('window.__qInspectorRafId is exposed for external cancellation (Fix 75)', async () => {
    // The popup's deactivateInspector uses cancelAnimationFrame on this id.
    // Test that scheduling a mousemove sets the external mirror.
    const rafIdSet = await page.evaluate(() => {
      const t = document.querySelector('#box-a');
      t.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true }));
      return typeof window.__qInspectorRafId === 'number' && window.__qInspectorRafId > 0;
    });
    expect(rafIdSet).toBe(true);
  });

  // ── Pin state regression ──────────────────────────────────────────────────
  test('badge stops following cursor when pinned', async () => {
    await hoverAndFlush(page, '#box-a');
    const idAfterA = await page.locator('#__q-inspector-badge').innerText();
    expect(idAfterA).toContain('box-a');

    // Pin
    await page.evaluate(() => { window.__qInspectorPinned = true; });

    // Hover a different element — handler should early-return on pinned.
    await hoverAndFlush(page, '#box-b');
    const idAfterPinnedHover = await page.locator('#__q-inspector-badge').innerText();
    // Badge content should still reference box-a, not box-b
    expect(idAfterPinnedHover).toContain('box-a');
    expect(idAfterPinnedHover).not.toContain('box-b');

    // Unpin and hover again — badge should now update
    await page.evaluate(() => { window.__qInspectorPinned = false; });
    await hoverAndFlush(page, '#box-b');
    const idAfterUnpin = await page.locator('#__q-inspector-badge').innerText();
    expect(idAfterUnpin).toContain('box-b');
  });

  // ── Output-style toggle (CSS / XPath / PW / Cy) ───────────────────────────
  test('badge renders BEST LOCATORS section with output-style buttons', async () => {
    await hoverAndFlush(page, '#box-a');
    const html = await page.locator('#__q-inspector-badge').innerHTML();
    expect(html).toContain('BEST LOCATORS');
    // All four output styles should be present as toggle buttons
    expect(html).toContain('data-style="css"');
    expect(html).toContain('data-style="xpath"');
    expect(html).toContain('data-style="playwright"');
    expect(html).toContain('data-style="cypress"');
  });

  // ── Breadcrumb trail ──────────────────────────────────────────────────────
  test('badge renders breadcrumb chain for nested elements', async () => {
    await hoverAndFlush(page, '#left'); // child of #row
    const html = await page.locator('#__q-inspector-badge').innerHTML();
    // Crumb container should be present
    expect(html).toContain('__q-crumbs');
  });
});
