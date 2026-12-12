// welcome.js — QAKit v2.0.0 welcome / permission-request page

const enableBtn = document.getElementById('enableBtn');
const skipBtn = document.getElementById('skipBtn');
const status = document.getElementById('status');
const setupCard = document.getElementById('setupCard');
const openWorkspaceLink = document.getElementById('openWorkspaceLink');

const isEmbedded = window.self !== window.top;
if (isEmbedded) {
  if (skipBtn) skipBtn.hidden = true;
  if (openWorkspaceLink) openWorkspaceLink.hidden = true;
}

function setGrantedState(btnText, statusText) {
  enableBtn.textContent = btnText;
  enableBtn.disabled = true;
  if (setupCard) setupCard.dataset.state = 'granted';
  status.textContent = statusText;
}

if (typeof chrome !== 'undefined' && chrome.permissions) {
  chrome.permissions.contains({ permissions: ['downloads'] }, (has) => {
    if (has) {
      setGrantedState(
        '✓ Screenshot saving enabled',
        'You\'re all set — screenshots will always prompt for a save location.'
      );
    }
  });
}

function closeTab() {
  if (isEmbedded || typeof chrome === 'undefined' || !chrome.tabs) return;
  chrome.tabs.getCurrent((tab) => {
    if (tab) chrome.tabs.remove(tab.id);
  });
}

enableBtn.addEventListener('click', () => {
  if (typeof chrome === 'undefined' || !chrome.permissions) return;
  chrome.permissions.request({ permissions: ['downloads'] }, (granted) => {
    if (granted) {
      setGrantedState(
        '✓ Enabled — thank you!',
        isEmbedded
          ? 'Screenshot saving is now enabled.'
          : 'Screenshot saving is now enabled. This tab will close shortly.'
      );
      if (!isEmbedded) setTimeout(closeTab, 1500);
    } else {
      status.textContent = 'Permission not granted. You can enable it any time from the QAKit popup.';
    }
  });
});

skipBtn.addEventListener('click', closeTab);
