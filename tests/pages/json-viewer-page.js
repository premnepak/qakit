// @ts-check
const { BasePage } = require('./base-page');

/**
 * Page object for the JSON Viewer standalone tool (json-diff-tool.html).
 * Handles JSON validation, tree rendering, search, and formatting.
 * Extends BasePage for common functionality.
 */
class JsonViewerPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.textArea = page.getByTestId('qd-text-area');
    this.textStatus = page.getByTestId('qd-text-status');
    this.textPane = page.getByTestId('qd-pane-text');
    this.treeContent = page.getByTestId('qd-tree-content');
    this.treeEmpty = page.getByTestId('qd-tree-content').locator('.qd-empty');
    this.treeRows = page.locator('.qd-tree-row');
    this.matchingTreeRows = page.locator('.qd-tree-row.match');
    this.detailContent = page.getByTestId('qd-detail-content');
    this.treeFilter = page.getByTestId('qd-tree-filter');
    this.treeStatus = page.getByTestId('qd-tree-status');
    this.toggleExpand = page.getByTestId('qd-tree-toggle-expand');
    this.treeSortKeys = page.getByTestId('qd-tree-sort-keys');
    this.treeCopy = page.getByTestId('qd-tree-copy');
    this.searchPrevious = page.getByTestId('qd-tree-search-prev');
    this.searchNext = page.getByTestId('qd-tree-search-next');
    this.format = page.getByTestId('qd-text-format');
    this.minify = page.getByTestId('qd-text-minify');
    this.clear = page.getByTestId('qd-text-clear');
  }

  mode(name) { return this.page.getByTestId(`qd-mode-${name}`); }

  async pasteJson(json) {
    await this.mode('text').click();
    await this.textArea.fill(json);
    await this.textArea.dispatchEvent('input');
  }
}

module.exports = { JsonViewerPage };
