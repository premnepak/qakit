// @ts-check
const { BasePage } = require('./base-page');

/**
 * Page object for the Tools panel (Inspector, Ruler, Spacing, etc.).
 * Handles page tools activation and control.
 */
class ToolsPage extends BasePage {
  constructor(page) {
    super(page);
    this.inspectBtn = page.getByTestId('home-tile-inspect');
    this.regionBtn = page.getByTestId('home-tile-region');
    this.rulerBtn = page.locator('.home-tile[data-action="ruler"]');
    this.spacingBtn = page.getByTestId('home-tile-spacing');
    this.annotateBtn = page.getByTestId('home-tile-annotate');
  }

  /**
   * Activate the Element Inspector tool.
   */
  async activateInspector() {
    await this.inspectBtn.click();
  }

  /**
   * Activate the Region Screenshot tool.
   */
  async activateRegionScreenshot() {
    await this.regionBtn.click();
  }

  /**
   * Activate the Ruler tool.
   */
  async activateRuler() {
    await this.rulerBtn.click();
  }

  /**
   * Activate the Spacing tool.
   */
  async activateSpacing() {
    await this.spacingBtn.click();
  }

  /**
   * Activate the Annotate tool.
   */
  async activateAnnotate() {
    await this.annotateBtn.click();
  }
}

module.exports = { ToolsPage };
