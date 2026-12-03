// @ts-check
const { expect } = require('@playwright/test');
const { BasePage } = require('./base-page');

/**
 * Page object for the Text Compare standalone tool (text-compare.html).
 * Handles text comparison operations and UI interactions.
 * Extends BasePage for common functionality.
 */
class TextComparePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.left = page.getByTestId('tc-left');
    this.right = page.getByTestId('tc-right');
    this.compareButton = page.getByTestId('tc-compare');
    this.compareAction = page.locator('[data-testid="tc-compare"], [data-action="compare"]').first();
    this.stats = page.getByTestId('tc-stats');
    this.leftOverlay = page.getByTestId('tc-left-overlay');
    this.swap = page.getByTestId('tc-swap');
    this.clear = page.getByTestId('tc-clear');
    this.ignoreWhitespace = page.getByTestId('tc-ignore-ws');
    this.minimap = page.getByTestId('tc-minimap');
    this.jumpStrip = page.getByTestId('tc-jump-strip');
  }

  async compare(left, right) {
    await this.left.fill(left);
    await this.right.fill(right);
    if (await this.compareButton.count()) await this.compareButton.click();
    await expect(async () => {
      const stats = await this.stats.textContent();
      expect((stats || '').length).toBeGreaterThan(0);
    }).toPass({ timeout: 4000 });
  }
}

module.exports = { TextComparePage };
