// Shared target resolution for popup panels embedded in the workspace.
const qakitWorkspaceParams = new URLSearchParams(location.search);
window.qakitWorkspacePanel = qakitWorkspaceParams.get('workspace') === 'panel';
if (window.qakitWorkspacePanel) {
  document.documentElement.classList.add('workspace-panel');
}

window.qakitGetTargetTab = async function () {
  if (!window.qakitWorkspacePanel) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab || null;
  }
  const id = Number(qakitWorkspaceParams.get('target'));
  if (!Number.isInteger(id) || id <= 0) return null;
  try {
    const tab = await chrome.tabs.get(id);
    if (!tab.url || !/^https?:/.test(tab.url)) {
      console.warn('[QAKit] Selected tab is not a web page');
      return null;
    }
    return tab;
  } catch (error) {
    console.warn('[QAKit] Selected tab is no longer available:', error);
    return null;
  }
};

window.qakitFocusTarget = async function (tab) {
  if (!window.qakitWorkspacePanel) return;
  try {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    console.error('[QAKit] Could not focus the selected tab:', error);
    window.showLsToast?.('Could not focus selected tab', true);
    throw error;
  }
};

window.qakitClosePopup = function () {
  if (!window.qakitWorkspacePanel) window.close();
};
