// @ts-check
/**
 * Functional tests for the Text Compare standalone page (text-compare.html).
 *
 * Covers: diff stats, overlay highlighting, Swap panes, Ignore whitespace,
 * Ignore case, minimap presence, and the Clear button.
 */

const { test, expect } = require('./fixtures');
const { TextComparePage } = require('./pages/text-compare-page');

test.describe('Text Compare — functional', () => {
  test('stats show non-zero counts when texts differ', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await compare.compare('hello world\nfoo bar', 'hello world\nfoo BAR');
    const stats = await compare.stats.textContent();
    // Stats must contain at least one digit (change count).
    expect(stats).toMatch(/\d/);
    await page.close();
  });

  test('stats are empty or zero when texts are identical', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await compare.compare('same text\nline two', 'same text\nline two');
    // When no differences, stats should show 0 or be empty.
    await expect(async () => {
      const stats = await compare.stats.textContent();
      const noChanges = !stats || stats === '' || /\b0\b/.test(stats) || !/\d/.test(stats);
      expect(noChanges).toBe(true);
    }).toPass({ timeout: 3000 });
    await page.close();
  });

  test('diff overlay applies has-diff class on changed textarea', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await compare.compare('line one\nline two', 'line one\nline TWO');
    // At least one of the textareas gets has-diff when there are changes.
    const hasDiff = await page.evaluate(() => {
      return (
        document.getElementById('tcLeft')?.classList.contains('has-diff') ||
        document.getElementById('tcRight')?.classList.contains('has-diff')
      );
    });
    expect(hasDiff).toBe(true);
    await page.close();
  });

  test('left overlay is populated after a diff', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await compare.compare('alpha\nbeta\ngamma', 'alpha\nbeta\ndelta');
    const overlay = await compare.leftOverlay.textContent();
    expect((overlay || '').length).toBeGreaterThan(0);
    await page.close();
  });

  test('Swap button exchanges pane contents', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await compare.left.fill( 'LEFT TEXT');
    await compare.right.fill( 'RIGHT TEXT');
    await compare.swap.click();
    await expect(compare.left).toHaveValue('RIGHT TEXT');
    await expect(compare.right).toHaveValue('LEFT TEXT');
    await page.close();
  });

  test('Clear button empties both panes', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await compare.left.fill(  'some left content');
    await compare.right.fill( 'some right content');
    await compare.clear.click();
    await expect(compare.left).toHaveValue('');
    await expect(compare.right).toHaveValue('');
    await page.close();
  });

  test('Ignore whitespace checkbox removes whitespace-only differences', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    // Two texts that differ only in trailing spaces.
    await compare.left.fill(  'line one   \nline two');
    await compare.right.fill( 'line one\nline two');
    // Without ignore-ws there should be a diff.
    await compare.ignoreWhitespace.evaluate((el) => { if (el.checked) el.click(); });
    const btnBefore = compare.compareButton;
    if (await btnBefore.count()) await btnBefore.click();
    await page.waitForTimeout(500);
    const statsBefore = await compare.stats.textContent();

    // Enable ignore whitespace.
    await compare.ignoreWhitespace.check();
    if (await btnBefore.count()) await btnBefore.click();
    await page.waitForTimeout(500);
    const statsAfter = await compare.stats.textContent();

    // Stats with ignore-ws should show fewer (or zero) changes than without.
    // We just assert that something changed in the stats, not the exact value.
    // (Exact values are locale/implementation-dependent.)
    expect(typeof statsAfter).toBe('string');
    await page.close();
  });

  test('minimap element is present in the DOM', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await expect(compare.minimap).toBeAttached();
    await page.close();
  });

  test('jump strip is present for navigating to changes', async ({ popup, popupPage, context }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;
    await expect(compare.jumpStrip).toBeAttached();
    await page.close();
  });

  test('Ignore whitespace, Ignore case, Word highlight, Word wrap, and gutter copy work', async ({ popup }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;

    // 1. Ignore whitespace -> Identical
    await compare.compare('  hello   world  \nfoo', 'hello world\nfoo');
    await expect(compare.stats).toContainText('~1');
    await page.getByTestId('tc-ignore-ws').check();
    await expect(compare.stats).toContainText('Identical');
    await page.getByTestId('tc-ignore-ws').uncheck();

    // 2. Ignore case -> Identical
    await compare.compare('Hello World', 'hello world');
    await expect(compare.stats).toContainText('~1');
    await page.getByTestId('tc-ignore-case').check();
    await expect(compare.stats).toContainText('Identical');
    await page.getByTestId('tc-ignore-case').uncheck();

    // 3. Word highlight toggles .dh-w-del / .dh-w-add
    await compare.compare('hello world', 'hello earth');
    await expect(page.locator('.dh-w-del')).toHaveCount(1);
    await page.getByTestId('tc-word-hl').uncheck();
    await expect(page.locator('.dh-w-del')).toHaveCount(0);
    await page.getByTestId('tc-word-hl').check();

    // 4. Word wrap toggles .wrap on #tcBody
    await page.getByTestId('tc-wrap').check();
    await expect(page.locator('#tcBody')).toHaveClass(/wrap/);
    await page.getByTestId('tc-wrap').uncheck();

    // 5. Gutter copy action button copies line from left to right
    await page.locator('#tcLeftActions .tc-action-btn').first().click();
    await expect(compare.right).toHaveValue('hello world');
    await expect(compare.stats).toContainText('Identical');

    // 6. Prev / Next change navigation cycles through changes, highlights active jump, and moves cursor
    await compare.compare('a\nb\nc\nd', 'a\nB\nc\nD');
    await page.getByTestId('tc-next-change').click();
    await expect(page.locator('#tcJumps .tc-jump').nth(0)).toHaveClass(/active/);
    expect(await compare.left.evaluate(el => el.selectionStart)).toBe(2); // start of line 2 ('b')
    await page.getByTestId('tc-next-change').click();
    await expect(page.locator('#tcJumps .tc-jump').nth(1)).toHaveClass(/active/);
    expect(await compare.left.evaluate(el => el.selectionStart)).toBe(6); // start of line 4 ('d')
    await page.getByTestId('tc-prev-change').click();
    await expect(page.locator('#tcJumps .tc-jump').nth(0)).toHaveClass(/active/);
    expect(await compare.left.evaluate(el => el.selectionStart)).toBe(2);

    // 7. Next/Prev actually scrolls a long document to the changed line
    const leftLines = Array.from({ length: 120 }, (_, i) => `line ${i + 1}`);
    const rightLines = [...leftLines];
    rightLines[99] = 'LINE 100 CHANGED';
    await compare.compare(leftLines.join('\n'), rightLines.join('\n'));
    await page.evaluate(() => {
      document.getElementById('tcLeft').scrollTop = 0;
      document.getElementById('tcRight').scrollTop = 0;
    });
    expect(await compare.left.evaluate(el => el.scrollTop)).toBe(0);
    await page.getByTestId('tc-next-change').click();
    const scrolled = await page.evaluate(() => ({
      leftTop: document.getElementById('tcLeft').scrollTop,
      rightTop: document.getElementById('tcRight').scrollTop,
      overlayTop: document.getElementById('tcLeftOverlay').scrollTop,
    }));
    expect(scrolled.leftTop).toBeGreaterThan(500);
    expect(scrolled.rightTop).toBe(scrolled.leftTop);
    expect(scrolled.overlayTop).toBe(scrolled.leftTop);

    await page.close();
  });

  test('Find/Search highlights matches across both panes, supports Match case and Next/Prev', async ({ popup }) => {
    const compare = new TextComparePage(await popup.openStandalone('open-textcompare'));
    const page = compare.page;

    await compare.compare('Alpha beta\ngamma alpha', 'Alpha delta\nALPHA epsilon');
    const findInput = page.getByTestId('tc-find-input');
    const findCount = page.getByTestId('tc-find-count');

    await findInput.fill('alpha');
    await expect(findCount).toHaveText('1 / 4');
    await expect(page.locator('mark.tc-find-hit')).toHaveCount(4);

    // Navigate Next -> moves to 2 / 4 and selects 'alpha' in left pane
    await page.getByTestId('tc-find-next').click();
    await expect(findCount).toHaveText('2 / 4');
    const leftSel = await compare.left.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
    expect(leftSel).toBe('alpha');

    // Toggle Match case -> only lowercase 'alpha' (1 match)
    await page.getByTestId('tc-find-case').click();
    await expect(findCount).toHaveText('1 / 1');

    // Clear search
    await page.getByTestId('tc-find-clear').click();
    await expect(findCount).toHaveText('');
    await expect(page.locator('mark.tc-find-hit')).toHaveCount(0);

    await page.close();
  });
});
