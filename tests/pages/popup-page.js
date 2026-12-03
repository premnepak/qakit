// @ts-check
const { expect } = require('@playwright/test');
const { BasePage } = require('./base-page');

/**
 * Page object for the QAKit popup.
 * Provides access to all popup UI elements, panels, and navigation.
 * Extends BasePage for common functionality.
 */
class PopupPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page);
    this.auditA11yContent = page.getByTestId("audit-a11y-content");
    this.auditClearBtn = page.getByTestId("audit-clear-btn");
    this.auditContent = page.getByTestId("audit-content");
    this.auditExportBtn = page.getByTestId("audit-export-btn");
    this.auditExportMenu = page.getByTestId("audit-export-menu");
    this.auditHistoryContent = page.getByTestId("audit-history-content");
    this.auditRunBtn = page.getByTestId("audit-run-btn");
    this.auditScanStatus = page.getByTestId("audit-scan-status");
    this.auditSpinner = page.getByTestId("audit-spinner");
    this.b64DecodeBtn = page.getByTestId("b64-decode-btn");
    this.b64EncodeBtn = page.getByTestId("b64-encode-btn");
    this.b64Input = page.getByTestId("b64-input");
    this.b64Output = page.getByTestId("b64-output");
    this.b64UrlEncBtn = page.getByTestId("b64-url-enc-btn");
    this.body = page.locator("body");
    this.ckEditCancel = page.getByTestId("ck-edit-cancel");
    this.ckEditDomain = page.getByTestId("ck-edit-domain");
    this.ckEditName = page.getByTestId("ck-edit-name");
    this.ckEditPath = page.getByTestId("ck-edit-path");
    this.ckEditValue = page.getByTestId("ck-edit-value");
    this.ckModalTitle = page.getByTestId("ck-modal-title");
    this.clockFilter = page.getByTestId("clock-filter");
    this.consoleClearBtn = page.getByTestId("console-clear-btn");
    this.consoleRefreshBtn = page.getByTestId("console-refresh-btn");
    this.cookieAddBtn = page.getByTestId("cookie-add-btn");
    this.cookieCount = page.getByTestId("cookie-count");
    this.cookieEditOverlay = page.getByTestId("cookie-edit-overlay");
    this.cookieList = page.getByTestId("cookie-list");
    this.cookieRefreshBtn = page.getByTestId("cookie-refresh-btn");
    this.cookieSearch = page.getByTestId("cookie-search");
    this.cookieToggleAllBtn = page.getByTestId("cookie-toggle-all-btn");
    this.dataSubTimestamp = page.getByTestId("time-subtab-timestamp");
    this.envmarkerAddBtn = page.getByTestId("envmarker-add-btn");
    this.envmarkerList = page.getByTestId("envmarker-list");
    this.envmarkerListEnvDelete = page.getByTestId("envmarker-list").getByTestId("env-delete");
    this.envmarkerListEnvEnabled = page.getByTestId("envmarker-list").getByTestId("env-enabled");
    this.envmarkerListEnvRow = page.getByTestId("envmarker-list").getByTestId("env-row");
    this.envmarkerListEnvRowHeader = page.getByTestId("envmarker-list").getByTestId("env-row-header");
    this.envmarkerResetBtn = page.getByTestId("envmarker-reset-btn");
    this.epochInput = page.getByTestId("epoch-input");
    this.epochNowBtn = page.getByTestId("epoch-now-btn");
    this.epochUnit = page.getByTestId("epoch-unit");
    this.geoAccuracy = page.getByTestId("geo-accuracy");
    this.geoApplyBtn = page.getByTestId("geo-apply-btn");
    this.geoClearBtn = page.getByTestId("geo-clear-btn");
    this.geoLat = page.getByTestId("geo-lat");
    this.geoLng = page.getByTestId("geo-lng");
    this.geoPresetSelect = page.getByTestId("geo-preset-select");
    this.geoPresetSelectOption = page.getByTestId("geo-preset-select").locator("option");
    this.hdrAddBtn = page.getByTestId("hdr-add-btn");
    this.hdrClearAllBtn = page.getByTestId("hdr-clear-all-btn");
    this.hdrHeaderName = page.getByTestId("hdr-header-name");
    this.hdrHeaderValue = page.getByTestId("hdr-header-value");
    this.hdrModal = page.getByTestId("hdr-modal");
    this.hdrModalCancel = page.getByTestId("hdr-modal-cancel");
    this.hdrModalSave = page.getByTestId("hdr-modal-save");
    this.hdrModalTitle = page.getByTestId("hdr-modal-title");
    this.hdrOp = page.getByTestId("hdr-op");
    this.hdrRuleList = page.getByTestId("hdr-rule-list");
    this.hdrRuleListNetRuleCard = page.getByTestId("hdr-rule-list").getByTestId("hdr-rule-card");
    this.hdrRuleListNetRuleToggle = page.getByTestId("hdr-rule-list").getByTestId("hdr-rule-toggle");
    this.hdrUrlFilter = page.getByTestId("hdr-url-filter");
    this.hdrValueRow = page.getByTestId("hdr-value-row");
    this.humanDateInput = page.getByTestId("human-date-input");
    this.humanNowBtn = page.getByTestId("human-now-btn");
    this.jwtDecodeBtn = page.getByTestId("jwt-decode-btn");
    this.jwtDecodeOut = page.getByTestId("jwt-decode-out");
    this.jwtEncodeBtn = page.getByTestId("jwt-encode-btn");
    this.jwtEncodeOut = page.getByTestId("jwt-encode-out");
    this.jwtInput = page.getByTestId("jwt-input");
    this.jwtPayInput = page.getByTestId("jwt-pay-input");
    this.rulesBlockPattern = page.getByTestId('rules-block-pattern');
    this.rulesBlockMatchType = page.getByTestId('rules-block-match-type');
    this.rulesBlockGroupId = page.getByTestId('rules-block-group-id');
    this.rulesBuilderSummary = page.getByTestId('rules-block-advanced-summary');
    this.rulesManageSummary = page.getByTestId('rules-manage-summary');
    this.rulesList = page.getByTestId('rules-list');
    this.rulesListEntries = page.getByTestId('rules-list').locator('div');
    this.rulesStatus = page.getByTestId('rules-status');
    this.rulesRefresh = page.getByTestId('rules-refresh-btn');
    this.rulesQuickCreate = page.getByTestId('rules-quick-create-btn');
    this.rulesFilterText = page.getByTestId('rules-filter-text');
    this.rulesFilterType = page.getByTestId('rules-filter-type');
    this.rulesSortBy = page.getByTestId('rules-sort-by');
    this.rulesComposer = page.getByTestId('rules-composer-block');
    this.rulesDisableSelected = page.getByTestId('rules-disable-selected-btn');
    this.rulesSelectedCount = page.getByTestId('rules-selected-count');
    this.screenshotToast = page.getByTestId('ss-toast');
    this.screenshotDownload = page.getByTestId('ss-download-btn');
    this.screenshotEdit = page.getByTestId('ss-edit-btn');
    this.screenshotDismiss = page.getByTestId('ss-dismiss-btn');
    this.screenshotPanel = page.getByTestId('ptsub-screenshot');
    this.screenshotFull = page.getByTestId('ss-full-btn');
    this.screenshotRegion = page.getByTestId('ss-region-btn');
    this.screenshotAnnotate = page.getByTestId('ss-annotate-page-btn');
    this.lsAddBtn = page.getByTestId("ls-add-btn");
    this.lsAddCancel = page.getByTestId("ls-add-cancel");
    this.lsAddModalTitle = page.getByTestId("ls-add-modal-title");
    this.lsAddOverlay = page.getByTestId("ls-add-overlay");
    this.lsRefreshBtn = page.getByTestId("ls-refresh-btn");
    this.lsSearch = page.getByTestId("ls-search");
    this.lsTypeLocal = page.getByTestId("ls-type-local");
    this.lsTypeSession = page.getByTestId("ls-type-session");
    this.netAddBtn = page.getByTestId("net-add-btn");
    this.netBodyPaste = page.getByTestId("net-body-paste");
    this.netEmpty = page.getByTestId("net-empty");
    this.netMatchType = page.getByTestId("net-match-type");
    this.netModalCancel = page.getByTestId("net-modal-cancel");
    this.netModalOverlay = page.getByTestId("net-modal-overlay");
    this.netModalSave = page.getByTestId("net-modal-save");
    this.netModalTitle = page.getByTestId("net-modal-title");
    this.netPattern = page.getByTestId("net-pattern");
    this.netRuleBtnDel = page.getByTestId("net-rule-del");
    this.netRuleBtnEdit = page.getByTestId("net-rule-edit");
    this.netRuleCard = page.getByTestId("net-rule-card");
    this.netRuleName = page.getByTestId("net-rule-name");
    this.netRuleNameElement = page.getByTestId("net-rule-card-name");
    this.netRulePattern = page.getByTestId("net-rule-pattern");
    this.netRuleToggle = page.getByTestId("net-rule-toggle");
    this.netStatus = page.getByTestId("net-status");
    this.netStatusLabel = page.getByTestId("net-status-label");
    this.panelNetPanelNavBack = page.getByTestId("panel-back-btn-net");
    this.panelSettingsPanelNavBack = page.getByTestId("panel-back-btn-settings");
    this.settingsBtn = page.getByTestId("settings-btn");
    this.themeDarkBtn = page.getByTestId("theme-dark-btn");
    this.themeLightBtn = page.getByTestId("theme-light-btn");
    this.timesubClock = page.getByTestId("timesub-clock");
    this.timesubTimestamp = page.getByTestId("timesub-timestamp");
    this.tzConvertBtn = page.getByTestId("tz-convert-btn");
    this.tzFrom = page.getByTestId("tz-from");
    this.tzFromOption = page.getByTestId("tz-from").locator("option");
    this.tzSwapBtn = page.getByTestId("tz-swap-btn");
    this.tzTo = page.getByTestId("tz-to");
    this.tzToOption = page.getByTestId("tz-to").locator("option");
    this.urlDecodeBtn = page.getByTestId("url-decode-btn");
    this.urlEncodeBtn = page.getByTestId("url-encode-btn");
    this.urlFullEncBtn = page.getByTestId("url-full-enc-btn");
    this.urlInput = page.getByTestId("url-input");
    this.urlOutput = page.getByTestId("url-output");
    this.utilsubBase64 = page.getByTestId("utilsub-base64");
    this.utilsubJwt = page.getByTestId("utilsub-jwt");
    this.utilsubUrl = page.getByTestId("utilsub-url");
    this.worldClockGrid = page.getByTestId("world-clock-grid");
    this.worldClockGridWcRow = page.getByTestId("world-clock-grid").locator(".wc-row");
  }

  homeTile(tab) { return this.page.getByTestId(`home-tile-${tab}`); }
  actionTile(action) { return this.page.getByTestId(`home-tile-${action}`); }
  panel(tab) { return this.page.getByTestId(`panel-${tab}`); }
  subtab(group, sub) { return this.page.getByTestId(`${group}-subtab-${sub}`); }
  auditSubtab(sub) { return this.page.getByTestId(`audit-subtab-${sub}`); }
  auditExportOption(format) { return this.page.getByTestId(`audit-export-${format}`); }
  ruleGroup(group) { return this.page.locator(`.rules-group-chip[data-group="${group}"]`); }
  ruleType(type) { return this.page.getByTestId(`rules-type-tile-${type}`); }
  elementById(id) { return this.page.locator(`#${id}`); }

  async openPanel(tab) {
    const activePanel = this.page.locator('.panel.active:not(#panel-home)');
    if (await activePanel.count()) {
      await activePanel.locator('.panel-nav-back').click();
      await expect(activePanel).toHaveCount(0);
    }
    await this.homeTile(tab).click();
    await expect(this.panel(tab)).toHaveClass(/active/);
  }

  async openStandalone(action) {
    const [page] = await Promise.all([
      this.page.context().waitForEvent('page'),
      this.actionTile(action).click(),
    ]);
    await page.waitForLoadState('domcontentloaded');
    return page;
  }
}

module.exports = { PopupPage };
