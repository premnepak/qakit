// @ts-check
const { BasePage } = require('./base-page');

/**
 * Page object for the Local Storage panel.
 * Handles local storage session management.
 */
class LocalStoragePage extends BasePage {
  constructor(page) {
    super(page);
    this.addBtn = page.getByTestId('ls-add-btn');
    this.refreshBtn = page.getByTestId('ls-refresh-btn');
    this.search = page.getByTestId('ls-search');
    this.addOverlay = page.getByTestId('ls-add-overlay');
    this.addModalTitle = page.getByTestId('ls-add-modal-title');
    this.addCancel = page.getByTestId('ls-add-cancel');
    this.typeSession = page.getByTestId('ls-type-session');
  }

  /**
   * Refresh local storage.
   */
  async refresh() {
    await this.refreshBtn.click();
    await this.page.waitForTimeout(300);
  }

  /**
   * Search local storage items.
   * @param {string} keyword
   */
  async search(keyword) {
    await this.search.fill(keyword);
  }

  /**
   * Clear the search filter.
   */
  async clearSearch() {
    await this.search.clear();
  }

  /**
   * Check if the add modal is visible.
   * @returns {Promise<boolean>}
   */
  async isAddModalVisible() {
    return this.isVisible(this.addOverlay);
  }

  /**
   * Close the add modal.
   */
  async closeAddModal() {
    await this.addCancel.click();
    await this.page.waitForSelector('#lsAddOverlay', { state: 'hidden' });
  }
}

module.exports = { LocalStoragePage };
