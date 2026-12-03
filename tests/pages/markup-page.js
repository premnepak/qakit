// @ts-check
const { BasePage } = require('./base-page');

/**
 * Page object for the Markup/Annotation tool (markup.html).
 * Handles canvas drawing, tool selection, and annotation control.
 * Extends BasePage for common functionality.
 */
class MarkupPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.canvas = page.getByTestId('mk-canvas');
    this.color = page.getByTestId('mk-color');
    this.size = page.getByTestId('mk-size');
    this.sizeValue = page.getByTestId('mk-size-val');
    this.body = page.locator('body');
  }

  tool(name) { return this.page.getByTestId(`mk-tool-${name}`); }
  control(id) { return this.page.locator(`#${id}`); }

  async waitForImage() {
    await this.page.waitForFunction(() => {
      const canvas = document.getElementById('mkCanvas');
      return canvas && canvas.width > 0 && canvas.height > 0;
    }, { timeout: 6000 });
  }
}

module.exports = { MarkupPage };
