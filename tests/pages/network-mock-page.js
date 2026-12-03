// @ts-check
const { BasePage } = require('./base-page');

/**
 * Page object for the Network Mock panel.
 * Handles rule management, pattern matching, and response mocking.
 */
class NetworkMockPage extends BasePage {
  constructor(page) {
    super(page);
    // Add button and modal
    this.addBtn = page.getByTestId('net-add-btn');
    this.modalOverlay = page.getByTestId('net-modal-overlay');
    this.modalTitle = page.getByTestId('net-modal-title');
    this.modalSave = page.getByTestId('net-modal-save');
    this.modalCancel = page.getByTestId('net-modal-cancel');
    
    // Form fields
    this.ruleName = page.getByTestId('net-rule-name');
    this.pattern = page.getByTestId('net-pattern');
    this.matchType = page.getByTestId('net-match-type');
    this.status = page.getByTestId('net-status');
    this.bodyPaste = page.getByTestId('net-body-paste');
    
    // Rule list
    this.ruleCard = page.getByTestId('net-rule-card');
    this.ruleNameElement = page.getByTestId('net-rule-card-name');
    this.rulePattern = page.getByTestId('net-rule-pattern');
    this.ruleToggle = page.getByTestId('net-rule-toggle');
    this.ruleBtnEdit = page.getByTestId('net-rule-edit');
    this.ruleBtnDel = page.getByTestId('net-rule-del');
    
    // Status and empty state
    this.status = page.getByTestId('net-status');
    this.statusLabel = page.getByTestId('net-status-label');
    this.empty = page.getByTestId('net-empty');
  }

  /**
   * Create a new network mock rule.
   * @param {object} opts - Rule options
   * @param {string} opts.name - Rule name
   * @param {string} opts.pattern - URL pattern to match
   * @param {string} opts.matchType - Match type (contains, exact, regex)
   * @param {string|number} opts.status - HTTP status code
   * @param {string} opts.body - Response body
   */
  async createRule(opts = {}) {
    const {
      name = 'Test Rule',
      pattern = '/api/test',
      matchType = 'contains',
      status = '200',
      body = '{"ok":true}',
    } = opts;

    await this.addBtn.click();
    await this.page.waitForSelector('#netModalOverlay');
    
    await this.ruleName.fill(name);
    await this.pattern.fill(pattern);
    await this.matchType.selectOption(matchType);
    await this.status.fill(status);
    await this.bodyPaste.fill(body);
    
    await this.modalSave.click();
    await this.page.waitForSelector('#netModalOverlay', { state: 'hidden' });
  }

  /**
   * Get the count of rules currently displayed.
   * @returns {Promise<number>}
   */
  async getRuleCount() {
    return this.ruleCard.count();
  }

  /**
   * Get a specific rule by index.
   * @param {number} index
   * @returns {object}
   */
  getRuleByIndex(index) {
    return {
      card: this.ruleCard.nth(index),
      name: this.ruleNameElement.nth(index),
      pattern: this.rulePattern.nth(index),
      toggle: this.ruleToggle.nth(index),
      editBtn: this.ruleBtnEdit.nth(index),
      deleteBtn: this.ruleBtnDel.nth(index),
    };
  }

  /**
   * Toggle a rule's active state.
   * @param {number} index
   */
  async toggleRule(index) {
    const rule = this.getRuleByIndex(index);
    await rule.toggle.click();
  }

  /**
   * Edit a rule.
   * @param {number} index
   * @param {object} opts - Updated rule options
   */
  async editRule(index, opts = {}) {
    const rule = this.getRuleByIndex(index);
    await rule.editBtn.click();
    await this.page.waitForSelector('#netModalOverlay');

    if (opts.name) await this.ruleName.fill(opts.name);
    if (opts.pattern) await this.pattern.fill(opts.pattern);
    if (opts.matchType) await this.matchType.selectOption(opts.matchType);
    if (opts.status) await this.status.fill(opts.status);
    if (opts.body) await this.bodyPaste.fill(opts.body);

    await this.modalSave.click();
    await this.page.waitForSelector('#netModalOverlay', { state: 'hidden' });
  }

  /**
   * Delete a rule (requires two clicks for confirmation).
   * @param {number} index
   */
  async deleteRule(index) {
    const rule = this.getRuleByIndex(index);
    await rule.deleteBtn.click();
    // Second click to confirm
    await rule.deleteBtn.click();
  }

  /**
   * Check if the empty state is visible.
   * @returns {Promise<boolean>}
   */
  async isEmptyStateVisible() {
    return this.isVisible(this.empty);
  }

  /**
   * Check if the modal is visible.
   * @returns {Promise<boolean>}
   */
  async isModalVisible() {
    return this.isVisible(this.modalOverlay);
  }

  /**
   * Close the modal.
   */
  async closeModal() {
    await this.modalCancel.click();
    await this.page.waitForSelector('#netModalOverlay', { state: 'hidden' });
  }
}

module.exports = { NetworkMockPage };
