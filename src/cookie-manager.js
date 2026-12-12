// cookie-manager.js — Cookie Manager tab logic

let allCookies = [];
let cookieEditingOriginal = null;
let cookieAttributeFilter = 'all';
let _cookieRefreshTimer = null;
const expandedCookieKeys = new Set();

function getCookieKey(cookie) {
  return `${cookie.name}\0${cookie.domain}\0${cookie.path}`;
}

function escapeCookieHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function getCookieTab() {
  return window.qakitGetTargetTab();
}

function updateCookieDomainLabel(text) {
  const el = document.getElementById('cookieDomainLabel');
  if (el) el.textContent = text;
}

function getFilteredCookies(cookies) {
  const searchVal = (document.getElementById('cookieSearch')?.value || '').toLowerCase().trim();
  return cookies.filter(c => {
    if (cookieAttributeFilter === 'session' && c.expirationDate) return false;
    if (cookieAttributeFilter === 'persistent' && !c.expirationDate) return false;
    if (cookieAttributeFilter === 'secure' && !c.secure) return false;
    if (cookieAttributeFilter === 'httponly' && !c.httpOnly) return false;
    if (!searchVal) return true;
    return (
      c.name.toLowerCase().includes(searchVal) ||
      c.value.toLowerCase().includes(searchVal) ||
      (c.domain || '').toLowerCase().includes(searchVal)
    );
  });
}

async function loadCookies() {
  const tab = await getCookieTab();
  if (!tab?.url) {
    allCookies = [];
    updateCookieDomainLabel(window.qakitWorkspacePanel ? 'Select a target web tab above' : 'No active web tab');
    renderCookies([], window.qakitWorkspacePanel
      ? 'Select a target web tab above to view and manage its cookies.'
      : 'No active tab');
    return;
  }

  try {
    const url = new URL(tab.url);
    const domain = url.hostname;
    updateCookieDomainLabel(domain);
    const [byUrl, byDomain] = await Promise.all([
      chrome.cookies.getAll({ url: tab.url }),
      chrome.cookies.getAll({ domain }),
    ]);
    const seen = new Map();
    [...byUrl, ...byDomain].forEach(c => {
      const key = `${c.name}\0${c.domain}\0${c.path}`;
      if (!seen.has(key)) seen.set(key, c);
    });
    allCookies = Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
    renderCookies(allCookies);
  } catch (e) {
    allCookies = [];
    renderCookies([], 'Could not load cookies: ' + e.message);
  }
}

function renderCookies(cookies, errorMsg) {
  const container = document.getElementById('cookieList');
  if (!container) return;

  const filtered = errorMsg ? [] : getFilteredCookies(cookies);
  const countEl = document.getElementById('cookieCount');
  if (countEl) {
    countEl.textContent = errorMsg ? '0 / 0' : (filtered.length + ' / ' + allCookies.length);
  }

  container.replaceChildren();

  if (errorMsg) {
    container.innerHTML = '<div class="empty"><div class="empty-icon">🍪</div><div class="empty-text">' + escapeCookieHtml(errorMsg) + '</div></div>';
    return;
  }
  if (filtered.length === 0) {
    const searchVal = (document.getElementById('cookieSearch')?.value || '').trim();
    const emptyMsg = searchVal
      ? 'No cookies match "' + searchVal + '"'
      : cookieAttributeFilter !== 'all'
        ? 'No ' + cookieAttributeFilter + ' cookies found for this page'
        : 'No cookies found for this domain';
    container.innerHTML = '<div class="empty"><div class="empty-icon">🍪</div><div class="empty-text">' + escapeCookieHtml(emptyMsg) + '</div></div>';
    return;
  }

  const toggleAllBtn = document.getElementById('cookieToggleAllBtn');

  filtered.forEach(cookie => {
    const cookieKey = getCookieKey(cookie);
    const isExpanded = expandedCookieKeys.has(cookieKey);
    const card = document.createElement('div');
    card.className = isExpanded ? 'ls-card expanded' : 'ls-card';
    card.dataset.cookieKey = cookieKey;

    const isSession = !cookie.expirationDate;
    const expiry = isSession ? 'Session' : new Date(cookie.expirationDate * 1000).toLocaleString();
    const badges = [
      isSession ? '<span class="ck-badge" data-kind="session">Session</span>' : '',
      cookie.secure ? '<span class="ck-badge" data-kind="secure">Secure</span>' : '',
      cookie.httpOnly ? '<span class="ck-badge" data-kind="httponly">HttpOnly</span>' : '',
      cookie.sameSite && cookie.sameSite !== 'unspecified'
        ? '<span class="ck-badge" data-kind="samesite">' + escapeCookieHtml(cookie.sameSite === 'no_restriction' ? 'None' : cookie.sameSite) + '</span>'
        : '',
    ].filter(Boolean).join('');

    const valPreview = cookie.value.length > 60 ? cookie.value.slice(0, 60) + '…' : cookie.value;
    const safeName = escapeCookieHtml(cookie.name);
    const safePreview = escapeCookieHtml(valPreview);
    const safeVal = escapeCookieHtml(cookie.value);
    const safeDomain = escapeCookieHtml(cookie.domain);
    const safePath = escapeCookieHtml(cookie.path);

    card.innerHTML =
      '<div class="ls-card-header ck-toggle-header" data-testid="ck-toggle-header" style="cursor:pointer;display:flex;align-items:center;gap:6px">' +
        '<span class="ls-row-toggle" style="font-size:9px;color:var(--muted);flex-shrink:0">' + (isExpanded ? '▾' : '▸') + '</span>' +
        '<span class="ls-key" style="flex:1">' + safeName + '</span>' +
        '<span class="ck-preview" style="font-size:8.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:80px">' + safePreview + '</span>' +
        (badges ? '<span class="ck-badges">' + badges + '</span>' : '') +
        '<div class="ls-card-actions" style="flex-shrink:0">' +
          '<button class="ls-btn ck-copy" data-testid="ck-copy-btn" title="Copy cookie value" aria-label="Copy cookie value">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
          '</button>' +
          '<button class="ls-btn ls-btn-load ck-edit" data-testid="ck-edit-btn" data-name="' + encodeURIComponent(cookie.name) + '" title="Edit cookie" aria-label="Edit cookie">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
          '</button>' +
          '<button class="ls-btn ls-btn-delete ck-delete" data-testid="ck-delete-btn" data-name="' + encodeURIComponent(cookie.name) + '" title="Delete cookie" aria-label="Delete cookie">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="ck-details" data-testid="ck-details" style="display:' + (isExpanded ? 'block' : 'none') + ';padding:6px 10px;">' +
        '<table class="ls-parsed-table">' +
          '<tr><td class="td-key">value</td><td class="td-val" style="word-break:break-all">' + safeVal + '</td></tr>' +
          '<tr><td class="td-key">domain</td><td class="td-val">' + safeDomain + '</td></tr>' +
          '<tr><td class="td-key">path</td><td class="td-val">' + safePath + '</td></tr>' +
          '<tr><td class="td-key">expires</td><td class="td-val">' + escapeCookieHtml(expiry) + '</td></tr>' +
          '<tr><td class="td-key">sameSite</td><td class="td-val">' + escapeCookieHtml(cookie.sameSite || 'unspecified') + '</td></tr>' +
          '<tr><td class="td-key">flags</td><td class="td-val" style="font-size:9px">' +
            escapeCookieHtml([cookie.secure ? 'Secure' : '', cookie.httpOnly ? 'HttpOnly' : ''].filter(Boolean).join(', ') || 'None') +
          '</td></tr>' +
        '</table>' +
      '</div>';

    card.querySelector('.ck-toggle-header').addEventListener('click', (e) => {
      if (e.target.closest('.ls-card-actions')) return;
      const details = card.querySelector('.ck-details');
      const tog = card.querySelector('.ls-row-toggle');
      const expanded = details.style.display !== 'none';
      const nextExpanded = !expanded;
      details.style.display = nextExpanded ? 'block' : 'none';
      if (tog) tog.textContent = nextExpanded ? '▾' : '▸';
      card.classList.toggle('expanded', nextExpanded);
      if (nextExpanded) expandedCookieKeys.add(cookieKey);
      else expandedCookieKeys.delete(cookieKey);
    });

    card.querySelector('.ck-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(cookie.value);
        showLsToast('Cookie value copied ✓');
      } catch {
        showLsToast('Could not copy cookie value', true);
      }
    });

    card.querySelector('.ck-edit').addEventListener('click', () => openCookieEdit(cookie));

    const delBtn = card.querySelector('.ck-delete');
    delBtn.addEventListener('click', async () => {
      if (delBtn.dataset.confirm !== '1') {
        if (!delBtn.dataset.origHtml) delBtn.dataset.origHtml = delBtn.innerHTML;
        delBtn.dataset.confirm = '1';
        delBtn.textContent = 'Confirm?';
        delBtn.style.color = 'var(--warn)';
        setTimeout(() => {
          delBtn.dataset.confirm = '0';
          if (delBtn.dataset.origHtml) delBtn.innerHTML = delBtn.dataset.origHtml;
          delBtn.style.color = '';
        }, 3000);
        return;
      }
      const tab = await getCookieTab();
      if (!tab?.url) return;
      const url = new URL(tab.url);
      const scheme = cookie.secure ? 'https:' : url.protocol;
      const host = (cookie.domain || url.hostname).replace(/^\./, '');
      await chrome.cookies.remove({ url: scheme + '//' + host + (cookie.path || '/'), name: cookie.name });
      showLsToast('Cookie deleted');
      loadCookies();
    });

    container.appendChild(card);
  });
}

async function openCookieAdd() {
  const overlay = document.getElementById('cookieEditOverlay');
  if (!overlay) return;
  cookieEditingOriginal = null;
  const title = document.getElementById('ckModalTitle');
  if (title) title.textContent = 'Add Cookie';
  document.getElementById('ckEditName').value = '';
  document.getElementById('ckEditValue').value = '';
  let defaultDomain = '';
  let isHttps = false;
  try {
    const tab = await getCookieTab();
    if (tab?.url && tab.url.startsWith('http')) {
      const parsed = new URL(tab.url);
      defaultDomain = parsed.hostname;
      isHttps = parsed.protocol === 'https:';
    }
  } catch (_) {}
  document.getElementById('ckEditDomain').value = defaultDomain;
  document.getElementById('ckEditPath').value = '/';
  const sameSiteEl = document.getElementById('ckEditSameSite');
  const expiryEl = document.getElementById('ckEditExpiry');
  const secureEl = document.getElementById('ckEditSecure');
  const httpOnlyEl = document.getElementById('ckEditHttpOnly');
  if (sameSiteEl) sameSiteEl.value = 'lax';
  if (expiryEl) expiryEl.value = 'session';
  if (secureEl) secureEl.checked = isHttps;
  if (httpOnlyEl) httpOnlyEl.checked = false;
  overlay.style.display = 'flex';
  document.getElementById('ckEditName')?.focus();
}

function openCookieEdit(cookie) {
  const overlay = document.getElementById('cookieEditOverlay');
  if (!overlay) return;
  cookieEditingOriginal = cookie;
  const title = document.getElementById('ckModalTitle');
  if (title) title.textContent = 'Edit Cookie';
  document.getElementById('ckEditName').value = cookie.name;
  document.getElementById('ckEditValue').value = cookie.value;
  document.getElementById('ckEditDomain').value = cookie.domain;
  document.getElementById('ckEditPath').value = cookie.path;
  const sameSiteEl = document.getElementById('ckEditSameSite');
  const expiryEl = document.getElementById('ckEditExpiry');
  const secureEl = document.getElementById('ckEditSecure');
  const httpOnlyEl = document.getElementById('ckEditHttpOnly');
  if (sameSiteEl) sameSiteEl.value = cookie.sameSite || 'unspecified';
  if (expiryEl) expiryEl.value = cookie.expirationDate ? '24h' : 'session';
  if (secureEl) secureEl.checked = !!cookie.secure;
  if (httpOnlyEl) httpOnlyEl.checked = !!cookie.httpOnly;
  overlay.style.display = 'flex';
  document.getElementById('ckEditValue')?.focus();
}

function closeCookieEdit() {
  const overlay = document.getElementById('cookieEditOverlay');
  if (overlay) overlay.style.display = 'none';
  cookieEditingOriginal = null;
}

function expirationTimestampFromChoice(choice) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (choice === '1h') return nowSec + 3600;
  if (choice === '24h') return nowSec + 86400;
  if (choice === '7d') return nowSec + 86400 * 7;
  if (choice === '30d') return nowSec + 86400 * 30;
  return null;
}

async function saveCookieEdit() {
  const tab = await getCookieTab();
  if (!tab?.url || !tab.url.startsWith('http')) {
    showLsToast('Navigate to a web page first', true);
    return;
  }
  const url = new URL(tab.url);
  const name = document.getElementById('ckEditName').value.trim();
  const value = document.getElementById('ckEditValue').value;
  const domain = document.getElementById('ckEditDomain').value.trim();
  const path = document.getElementById('ckEditPath').value.trim() || '/';
  const sameSite = document.getElementById('ckEditSameSite')?.value || 'unspecified';
  const expiryChoice = document.getElementById('ckEditExpiry')?.value || 'session';
  const secure = document.getElementById('ckEditSecure')?.checked === true;
  const httpOnly = document.getElementById('ckEditHttpOnly')?.checked === true;

  if (!name) {
    showLsToast('Cookie name is required', true);
    return;
  }
  try {
    const details = {
      url: url.origin + path,
      name,
      value,
      path,
      secure,
      httpOnly,
      sameSite,
    };
    if (domain) details.domain = domain;
    const exp = expirationTimestampFromChoice(expiryChoice);
    if (exp) details.expirationDate = exp;

    if (cookieEditingOriginal && cookieEditingOriginal.name !== name) {
      const origScheme = cookieEditingOriginal.secure ? 'https:' : url.protocol;
      const origHost = (cookieEditingOriginal.domain || url.hostname).replace(/^\./, '');
      await chrome.cookies.remove({
        url: origScheme + '//' + origHost + (cookieEditingOriginal.path || '/'),
        name: cookieEditingOriginal.name,
      });
    }

    await chrome.cookies.set(details);
    showLsToast('Cookie saved ✓');
    closeCookieEdit();
    loadCookies();
  } catch (e) {
    showLsToast('Error: ' + e.message, true);
  }
}

window.initCookieManager = function() {
  const addBtn = document.getElementById('cookieAddBtn');
  if (addBtn) addBtn.addEventListener('click', openCookieAdd);

  const refreshBtn = document.getElementById('cookieRefreshBtn');
  if (refreshBtn) refreshBtn.addEventListener('click', loadCookies);

  const search = document.getElementById('cookieSearch');
  if (search) search.addEventListener('input', () => renderCookies(allCookies));

  document.querySelectorAll('.ck-filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      cookieAttributeFilter = pill.dataset.cookieFilter || 'all';
      document.querySelectorAll('.ck-filter-pill').forEach(p => {
        p.classList.toggle('active', p === pill);
      });
      renderCookies(allCookies);
    });
  });

  document.getElementById('cookieCopyJsonBtn')?.addEventListener('click', async () => {
    const filtered = getFilteredCookies(allCookies);
    try {
      await navigator.clipboard.writeText(JSON.stringify(filtered, null, 2));
      showLsToast(`Copied ${filtered.length} cookie${filtered.length === 1 ? '' : 's'} as JSON ✓`);
    } catch {
      showLsToast('Could not copy cookies JSON', true);
    }
  });

  const clearAllBtn = document.getElementById('cookieClearAllBtn');
  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', async () => {
      if (!allCookies.length) {
        showLsToast('No cookies to clear');
        return;
      }
      if (clearAllBtn.dataset.confirm !== '1') {
        clearAllBtn.dataset.confirm = '1';
        clearAllBtn.textContent = 'Confirm Clear?';
        setTimeout(() => {
          clearAllBtn.dataset.confirm = '0';
          clearAllBtn.textContent = '🗑 Clear All';
        }, 3000);
        return;
      }
      clearAllBtn.dataset.confirm = '0';
      clearAllBtn.textContent = '🗑 Clear All';
      const tab = await getCookieTab();
      if (!tab?.url) return;
      const url = new URL(tab.url);
      await Promise.all(allCookies.map(c => {
        const scheme = c.secure ? 'https:' : url.protocol;
        const host = (c.domain || url.hostname).replace(/^\./, '');
        return chrome.cookies.remove({ url: scheme + '//' + host + (c.path || '/'), name: c.name });
      }));
      showLsToast('Cleared cookies for ' + url.hostname);
      loadCookies();
    });
  }

  let _ckAllExpanded = false;
  document.getElementById('cookieToggleAllBtn')?.addEventListener('click', () => {
    _ckAllExpanded = !_ckAllExpanded;
    document.querySelectorAll('#cookieList .ls-card').forEach(card => {
      const key = card.dataset.cookieKey;
      if (key) {
        if (_ckAllExpanded) expandedCookieKeys.add(key);
        else expandedCookieKeys.delete(key);
      }
      const details = card.querySelector('.ck-details');
      const tog = card.querySelector('.ls-row-toggle');
      if (details) details.style.display = _ckAllExpanded ? 'block' : 'none';
      if (tog) tog.textContent = _ckAllExpanded ? '▾' : '▸';
      card.classList.toggle('expanded', _ckAllExpanded);
    });
    const btn = document.getElementById('cookieToggleAllBtn');
    if (btn) btn.textContent = _ckAllExpanded ? '⊟ Collapse' : '⊞ Expand';
  });

  const saveBtn = document.getElementById('ckEditSave');
  const cancelBtn = document.getElementById('ckEditCancel');
  const overlay = document.getElementById('cookieEditOverlay');

  if (saveBtn) saveBtn.addEventListener('click', saveCookieEdit);
  if (cancelBtn) cancelBtn.addEventListener('click', closeCookieEdit);
  if (overlay) overlay.addEventListener('click', e => { if (e.target === overlay) closeCookieEdit(); });

  document.querySelector('[data-tab="cookies"]')?.addEventListener('click', loadCookies);

  window.addEventListener('message', event => {
    if (event.source !== window.parent) return;
    if (event.data?.type === 'qakit-workspace-refresh-cookies') {
      loadCookies();
    }
  });

  chrome.cookies?.onChanged?.addListener(async (changeInfo) => {
    const panel = document.getElementById('panel-cookies');
    if (!panel?.classList.contains('active')) return;
    const cookieDomain = (changeInfo?.cookie?.domain || '').replace(/^\./, '').toLowerCase();
    if (cookieDomain) {
      const tab = await getCookieTab().catch(() => null);
      if (tab?.url) {
        try {
          const host = new URL(tab.url).hostname.toLowerCase();
          if (host !== cookieDomain && !host.endsWith('.' + cookieDomain) && !cookieDomain.endsWith('.' + host)) return;
        } catch (_) {}
      }
    }
    clearTimeout(_cookieRefreshTimer);
    _cookieRefreshTimer = setTimeout(loadCookies, 150);
  });
};
