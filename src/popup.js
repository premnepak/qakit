// popup.js — QAKit
const isRulesWindow = new URLSearchParams(location.search).get('workspace') === 'rules';
const isWorkspacePanel = window.qakitWorkspacePanel;
if (isRulesWindow) {
  document.body.classList.add('rules-window');
  document.title = 'QAKit · Network Rules';
  document.getElementById('panel-rules').classList.add('active');
}
if (isWorkspacePanel) document.body.classList.add('workspace-panel');

const CATEGORY_COLORS = {
  // DOM events (content.js)
  click:        '#00c9ff',
  keyboard:     '#ffd700',
  navigation:   '#00e5a0',
  error:        '#ff6b6b',
  custom:       '#b06bff',
  lifecycle:    '#ff9f43',
  visibility:   '#1e90ff',
  scroll:       '#a0a0c0',
  // Analytics interceptor (analytics-interceptor.js)
  GTM:          '#ff6ec7',
  DDL:          '#f97316',
  GA4:          '#4ade80',
  'Meta Pixel': '#1877f2',
  Adobe:        '#e2231a',
  'Adobe DL':   '#b81d13',
  Tealium:      '#00b5ad',
  Floodlight:   '#fbbc04',
  Segment:      '#52bd95',
  // Legacy names kept for backwards compat with stored events
  dataLayer:    '#ff6ec7',
  'GTM/dataLayer': '#ff6ec7',
  console_error:'#ff6b6b',
};

// ── LS target keys (only these are shown) ─────────────────────────────────────
let LS_TARGET_KEYS = [
  'dismissed_alerts',
  'redirectPopupSelection',
  'qff_soft_identity',
  'recentAirports',
];

// Session storage target keys — synced from settings (settingSsKeys). Empty = show all.
let SS_TARGET_KEYS = [];

// Which web-storage area the Storage panel is currently showing.
// 'local' → localStorage; 'session' → sessionStorage. Each honours its own target-key filter.
let _storeType = 'local';
function storeLabel(t) { return (t || _storeType) === 'session' ? 'Session Storage' : 'Local Storage'; }
function storeApiName(t) { return (t || _storeType) === 'session' ? 'sessionStorage' : 'localStorage'; }
function storeTargetKeys(t) { return (t || _storeType) === 'session' ? SS_TARGET_KEYS : LS_TARGET_KEYS; }

let allEvents  = [];
let paused     = false;
let searchQuery   = '';
let searchParsed  = { include: [], exclude: [], mode: 'or' };  // Fix 26 — parsed criteria
let platformQuery = ''; // platform filter from ddlPlatformFilter dropdown
let eventTypeQuery = ''; // event type filter from ddlEventTypeFilter dropdown
let showAllTabs = true; // workspace analytics: true = show all tabs by default on load
let isAllowedTab = false;
let targetTabId = isWorkspacePanel
  ? (Number(new URLSearchParams(location.search).get('target')) || null)
  : null;

let activeTab  = 'pagetools';

// Storage keys for analytics filters
const ANALYTICS_FILTER_KEYS = {
  search: 'qakit_analytics_search',
  platform: 'qakit_analytics_platform',
  eventType: 'qakit_analytics_eventtype',
  allTabs: 'qakit_analytics_all_tabs',
};

// Persist analytics filter state
function persistAnalyticsFilters() {
  chrome.storage.local.set({
    [ANALYTICS_FILTER_KEYS.search]: searchQuery,
    [ANALYTICS_FILTER_KEYS.platform]: platformQuery,
    [ANALYTICS_FILTER_KEYS.eventType]: eventTypeQuery,
    [ANALYTICS_FILTER_KEYS.allTabs]: showAllTabs,
  }).catch(() => {});
}

// Restore analytics filter state and update UI/vars
async function restoreAnalyticsFilters() {
  try {
    const s = await chrome.storage.local.get([
      ANALYTICS_FILTER_KEYS.search,
      ANALYTICS_FILTER_KEYS.platform,
      ANALYTICS_FILTER_KEYS.eventType,
      ANALYTICS_FILTER_KEYS.allTabs,
    ]);
    // Only use saved filter, do not use settings.analyticsFilter
    searchQuery = s[ANALYTICS_FILTER_KEYS.search] || '';
    platformQuery = s[ANALYTICS_FILTER_KEYS.platform] || '';
    eventTypeQuery = s[ANALYTICS_FILTER_KEYS.eventType] || '';
    showAllTabs = s[ANALYTICS_FILTER_KEYS.allTabs] !== undefined
      ? Boolean(s[ANALYTICS_FILTER_KEYS.allTabs])
      : true;
    searchParsed = parseSearchQuery(searchQuery);
    // Update UI controls if present
    const searchBox = document.getElementById('searchInput');
    if (searchBox) searchBox.value = searchQuery;
    const platformFilter = document.getElementById('ddlPlatformFilter');
    if (platformFilter) platformFilter.value = platformQuery;
    const eventTypeFilter = document.getElementById('ddlEventTypeFilter');
    if (eventTypeFilter) eventTypeFilter.value = eventTypeQuery;
    const allTabsToggle = document.getElementById('ddlAllTabsToggle');
    if (allTabsToggle) allTabsToggle.checked = showAllTabs;
  } catch (_) {}
}

// Register listeners after DOM is ready
document.addEventListener('DOMContentLoaded', async () => {
  const searchBox = document.getElementById('searchInput');
  if (searchBox) {
    searchBox.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      searchParsed = parseSearchQuery(searchQuery);
      persistAnalyticsFilters();
      renderDDL();
    });
  }
  const platformFilter = document.getElementById('ddlPlatformFilter');
  if (platformFilter) {
    platformFilter.addEventListener('change', (e) => {
      platformQuery = e.target.value || '';
      persistAnalyticsFilters();
      renderDDL();
    });
  }
  const eventTypeFilter = document.getElementById('ddlEventTypeFilter');
  if (eventTypeFilter) {
    eventTypeFilter.addEventListener('change', (e) => {
      eventTypeQuery = e.target.value || '';
      persistAnalyticsFilters();
      renderDDL();
    });
  }
  const allTabsToggle = document.getElementById('ddlAllTabsToggle');
  if (allTabsToggle) {
    allTabsToggle.addEventListener('change', (e) => {
      showAllTabs = Boolean(e.target.checked);
      persistAnalyticsFilters();
      renderDDL();
    });
  }
});

// ── Multi-criteria search parser (Fix 26) ─────────────────────────────────
// Parses raw search string into { include, exclude, mode }.
// Examples:
//   "wae, ddl"     → include: ['wae','ddl'],  mode: 'or'
//   "wae +ddl"     → include: ['wae','ddl'],  mode: 'and' (any +token forces AND)
//   "wae -test"    → include: ['wae'], exclude: ['test'], mode: 'or'
//   "+wae +ddl -test" → include: ['wae','ddl'], exclude: ['test'], mode: 'and'
// Default = OR. Single-term queries behave the same as before.
function parseSearchQuery(raw) {
  const out = { include: [], exclude: [], mode: 'or' };
  if (!raw) return out;
  // Split by commas or runs of whitespace; keep + and - prefixes attached
  const tokens = String(raw).toLowerCase().split(/[\s,]+/).map(t => t.trim()).filter(Boolean);
  let hasAndPrefix = false;
  tokens.forEach(t => {
    if (t.startsWith('-') && t.length > 1) {
      out.exclude.push(t.slice(1));
    } else if (t.startsWith('+') && t.length > 1) {
      out.include.push(t.slice(1));
      hasAndPrefix = true;
    } else {
      out.include.push(t);
    }
  });
  if (hasAndPrefix) out.mode = 'and';
  return out;
}

// Test if an event matches the parsed search criteria.
function matchesSearchCriteria(evt, parsed) {
  if (!parsed.include.length && !parsed.exclude.length) return true;
  const haystack = JSON.stringify(evt).toLowerCase();
  // Exclude wins: if any excluded term is found, reject
  for (const term of parsed.exclude) {
    if (haystack.includes(term)) return false;
  }
  if (!parsed.include.length) return true;
  if (parsed.mode === 'and') {
    return parsed.include.every(t => haystack.includes(t));
  }
  return parsed.include.some(t => haystack.includes(t));
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('en-US', { hour12: false });
}

// Escape user-supplied strings before embedding in innerHTML.
// Fixes a hygiene issue where LS keys / cookie names / URLs from pages could
// inject markup into the privileged popup context.
function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtData(data) {
  if (!data) return '';
  return Object.entries(data)
    // Keep 0, false, '' — only drop null/undefined
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => {
      const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return '<span class="k">' + escapeHtml(k) + ':</span><span class="v">' + escapeHtml(val) + '</span>';
    })
    .join('  ');
}

// Strip QAKit-internal bookkeeping keys and eliminate duplication between
// `_raw` (the deep-copy of the original push) and the lifted fields at top
// level.
//
// The interceptor stores each event as:
//   { _raw: <full original push>, page: ..., user: ..., eventDetails: ... }
// where the non-underscore fields are lifted copies of `_raw.<field>`.
//
// For display / export we want only the original push — so we return `_raw`
// when it exists (that IS the full payload). If `_raw` is missing, we return
// the object with internal keys removed.
function cleanEventData(data) {
  if (!data || typeof data !== 'object') return data;
  // If we have _raw, it already contains the original complete payload —
  // all the lifted fields are duplicates. Just return _raw.
  if (data._raw && typeof data._raw === 'object') {
    return data._raw;
  }
  // Otherwise strip known internal keys
  const INTERNAL_KEYS = new Set(['_raw', '_replayed', '_unserialisable', '__qkitOwn']);
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (INTERNAL_KEYS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

function normalizeJsonForDisplay(val, depth) {
  if (depth > 4) return val;
  if (typeof val === 'string') {
    const s = val.trim();
    if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
      try {
        return normalizeJsonForDisplay(JSON.parse(s), depth + 1);
      } catch { /* keep raw string */ }
    }
    return val;
  }
  if (Array.isArray(val)) return val.map(item => normalizeJsonForDisplay(item, depth + 1));
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = normalizeJsonForDisplay(v, depth + 1);
    }
    return out;
  }
  return val;
}

function highlightJsonHtml(jsonStr) {
  const tokenRe = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?|[{}\[\]]|,)/g;
  let out = '';
  let lastIdx = 0;
  let m;
  while ((m = tokenRe.exec(jsonStr)) !== null) {
    if (m.index > lastIdx) {
      out += escapeHtml(jsonStr.slice(lastIdx, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('"')) {
      if (tok.endsWith(':')) {
        const colonIdx = tok.lastIndexOf(':');
        out += '<span class="ddl-json-k">' + escapeHtml(tok.slice(0, colonIdx)) + '</span>' +
               '<span class="ddl-json-punct">' + escapeHtml(tok.slice(colonIdx)) + '</span>';
      } else {
        out += '<span class="ddl-json-s">' + escapeHtml(tok) + '</span>';
      }
    } else if (tok === 'true') {
      out += '<span class="ddl-json-bt">true</span>';
    } else if (tok === 'false') {
      out += '<span class="ddl-json-bf">false</span>';
    } else if (tok === 'null') {
      out += '<span class="ddl-json-null">null</span>';
    } else if (tok === '{' || tok === '}' || tok === '[' || tok === ']') {
      out += '<span class="ddl-json-brace">' + tok + '</span>';
    } else if (tok === ',') {
      out += '<span class="ddl-json-punct">,</span>';
    } else {
      out += '<span class="ddl-json-n">' + escapeHtml(tok) + '</span>';
    }
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < jsonStr.length) {
    out += escapeHtml(jsonStr.slice(lastIdx));
  }
  return out;
}

// HTML-escaped, syntax-highlighted JSON for <pre> display inside the UI.
function fmtFullJSON(data) {
  if (!data) return '{}';
  const cleaned = normalizeJsonForDisplay(cleanEventData(data), 0);
  return highlightJsonHtml(JSON.stringify(cleaned, null, 2));
}

// Raw JSON for clipboard / export — NOT HTML-escaped.
function fmtRawJSON(data) {
  if (!data) return '{}';
  const cleaned = cleanEventData(data);
  return JSON.stringify(cleaned, null, 2);
}

// Simple debounce used to batch rapid-fire re-renders (e.g. analytics events
// firing 50/sec from a GTM-heavy page).
function debounce(fn, wait) {
  let t;
  return function(...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

// ── UI Updates ────────────────────────────────────────────────────────────────

// Category → provider key map — used by both updateStats and renderDDL.
// 'click' / DOM-captured events are always shown (not in this map).
const CATEGORY_TO_PROVIDER = {
  'GTM':        'gtm',
  'GTM/_dl':    'gtm',
  'DDL':        'ddl',
  'GA4':        'ga4',
  'Adobe':      'adobe',
  'Adobe DL':   'adobedl',
  'Tealium':    'tealium',
  'Meta Pixel': 'meta',
  'Floodlight': 'floodlight',
  'Segment':    'segment',
};

// Returns the Set of enabled provider keys from settings (or all if settings unavailable).
function enabledProviderSet() {
  const providers = (typeof getSettings === 'function' && getSettings().analyticsProviders)
    || ['gtm','ga4','ddl','adobe','adobedl','tealium','meta','floodlight','segment'];
  return new Set(providers);
}

function getScopedAnalyticsEvents() {
  if (isWorkspacePanel && !showAllTabs && targetTabId) {
    return allEvents.filter(e => e.tabId === targetTabId);
  }
  return allEvents;
}

function updateStats() {
  const providerSet = enabledProviderSet();
  const scoped = getScopedAnalyticsEvents();
  const filtered = scoped.filter(e => {
    if (!matchesSearchCriteria(e, searchParsed)) return false;
    if (platformQuery  && e.category !== platformQuery)  return false;
    if (eventTypeQuery && e.event    !== eventTypeQuery) return false;
    const provider = CATEGORY_TO_PROVIDER[e.category];
    if (provider && !providerSet.has(provider)) return false;
    return true;
  });
  const total      = filtered.length;
  const clickCount = filtered.filter(e => e.category === 'click').length;
  const errCount   = scoped.filter(e => e.category === 'error' || e.category === 'console_error').length;
  const mockCount  = scoped.filter(e => e.category === 'mock_intercept').length;

  // Total visible events — what renderDDL would show with current provider set + no extra filters
  const providerTotal = scoped.filter(e => {
    const p = CATEGORY_TO_PROVIDER[e.category];
    return !p || providerSet.has(p);
  }).length;

  // ── Tab badges — show counts directly on the tab label ───────────────────
  function setTabBadge(tabId, count, color) {
    const tabEl = document.querySelector('.tab[data-tab="' + tabId + '"]');
    if (!tabEl) return;
    let badge = tabEl.querySelector('.tab-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'tab-badge';
      tabEl.appendChild(badge);
    }
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.style.background = color;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }

  setTabBadge('ddl',     total,      'var(--accent)');
  setTabBadge('net',     mockCount,  '#b06bff');
  setTabBadge('console', errCount,   'var(--warn)');

  // Analytics event count
  const ddlCountEl = document.getElementById('ddlEventCount');
  if (ddlCountEl) {
    const hasFilters = (searchParsed.include.length || searchParsed.exclude.length) || platformQuery || eventTypeQuery;
    ddlCountEl.textContent = hasFilters
      ? total + ' / ' + providerTotal + ' events'
      : providerTotal + ' events' + (clickCount ? ' · ' + clickCount + ' clicks' : '');
  }
}

function updateStatus() {
  const dot      = document.getElementById('dot');
  const badge    = document.getElementById('statusBadge');      // legacy (removed from DOM)
  const pauseBtn = document.getElementById('pauseBtn');
  const toggle   = document.getElementById('recToggle');
  const recLabel = document.getElementById('recLabel');

  if (!isAllowedTab) {
    dot.className = 'dot inactive';
    if (badge) { badge.className = 'status-badge inactive'; badge.textContent = 'INACTIVE'; }
    if (toggle) { toggle.classList.toggle('paused', paused); toggle.title = 'Domain not in scope — click to pause/resume global recording'; }
    if (recLabel) recLabel.textContent = 'OFF';
  } else if (paused) {
    dot.className = 'dot paused';
    if (badge) { badge.className = 'status-badge paused'; badge.textContent = 'PAUSED'; }
    if (toggle) { toggle.classList.add('paused'); toggle.title = 'Recording paused — click to resume'; }
    if (recLabel) recLabel.textContent = 'REC';
  } else {
    dot.className = 'dot';
    if (badge) { badge.className = 'status-badge'; badge.textContent = 'RECORDING'; }
    if (toggle) { toggle.classList.remove('paused'); toggle.title = 'Recording ON — click to pause'; }
    if (recLabel) recLabel.textContent = 'REC';
  }
  if (pauseBtn) {
    pauseBtn.disabled = false;
    pauseBtn.style.opacity = '';
    const lbl = pauseBtn.querySelector('.ddl-btn-label') || pauseBtn;
    lbl.textContent = paused ? 'Resume' : 'Pause';
    pauseBtn.classList.toggle('btn-accent', paused);
    pauseBtn.classList.toggle('btn-ghost', !paused);
    const svg = pauseBtn.querySelector('svg');
    if (svg) {
      svg.innerHTML = paused
        ? '<polygon points="6 4 20 12 6 20 6 4"/>'
        : '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
    }
  }
  // Refresh Home panel to reflect current recording state
  updateHomePanel();
}

// Show/hide footer based on active tab
function updateFooterVisibility() {
  const footer = document.getElementById('analyticsFooter');
  footer.classList.toggle('hidden', activeTab !== 'ddl');
}

// ── Analytics (DDL) rendering ─────────────────────────────────────────────────

async function renderDDL() {
  await restoreAnalyticsFilters();
  const list = document.getElementById('ddlList');
  list.replaceChildren();

  const scoped = getScopedAnalyticsEvents();

  // Populate event type dropdown with unique event names from current events
  const typeSelect = document.getElementById('ddlEventTypeFilter');
  if (typeSelect) {
    const currentType = typeSelect.value;
    const types = [...new Set(scoped.map(e => e.event).filter(Boolean))].sort();
    typeSelect.innerHTML = '<option value="">All types</option>' +
      types.map(t => '<option value="' + escapeHtml(t) + '"' + (t === currentType ? ' selected' : '') + '>' + escapeHtml(t) + '</option>').join('');
  }

  // Category → provider map for the provider filter (settings.analyticsProviders)
  // (CATEGORY_TO_PROVIDER and enabledProviderSet() are defined at module scope)
  const providerSet = enabledProviderSet();

  const filtered = scoped.filter(e => {
    if (!matchesSearchCriteria(e, searchParsed)) return false;
    if (platformQuery && e.category !== platformQuery) return false;
    if (eventTypeQuery && e.event !== eventTypeQuery) return false;
    // Honour provider filter — 'click' events are DOM-captured, always shown.
    const provider = CATEGORY_TO_PROVIDER[e.category];
    if (provider && !providerSet.has(provider)) return false;
    return true;
  });

  // Update total count
  updateStats();

  if (filtered.length === 0) {
    list.innerHTML =
      '<div class="empty">' +
        '<div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20v-6m6 6V10M6 20v-3"/><circle cx="12" cy="8" r="2"/><circle cx="18" cy="5" r="1.5"/><circle cx="6" cy="12" r="1.5"/></svg></div>' +
        '<div class="empty-text">No matching analytics events<br><span class="empty-sub">Browse the page or adjust your search and platform filters.</span></div>' +
      '</div>';
    return;
  }

  filtered.slice(-300).reverse().forEach(evt => {
    const color   = CATEGORY_COLORS[evt.category] || '#888';
    const fullStr = fmtFullJSON(evt.data);

    // Build a useful 1-line preview prioritising the most signal-dense fields.
    // Avoid _raw (noisy duplicate), nested objects rendered as [object Object].
    let previewStr = '';
    const d = evt.data || {};
    if (d.wae) {
      // WAE click events — show event name + cta
      const parts = [];
      if (d.wae.bannerName)  parts.push(d.wae.bannerName);
      if (d.wae.bannerCta)   parts.push('→ ' + d.wae.bannerCta);
      if (!parts.length && d.wae.event) parts.push(d.wae.event);
      previewStr = parts.join('  ');
    } else if (d.ecommerce) {
      // GTM/DDL ecommerce events — show currency + action step
      const ec = d.ecommerce;
      const parts = [];
      if (ec.currencyCode)               parts.push(ec.currencyCode);
      const action = ec.checkout?.actionField?.action
                   || ec.purchase?.actionField?.action
                   || ec.click?.actionField?.list || null;
      if (action)                        parts.push(action);
      const products = (ec.checkout?.products || ec.purchase?.actionField?.products
                     || ec.click?.products || ec.impressions || []);
      if (Array.isArray(products) && products.length) {
        parts.push(products.length + (products.length === 1 ? ' product' : ' products'));
      }
      previewStr = parts.join('  ·  ');
    } else if (d.eventDetails) {
      const ed = d.eventDetails;
      const parts = [];
      if (ed.category) parts.push(ed.category);
      if (ed.action)   parts.push(ed.action);
      if (ed.label)    parts.push(ed.label);
      previewStr = parts.join('  ·  ');
    } else if (d.eventInfo) {
      previewStr = d.eventInfo.eventName || d.eventInfo.eventAction || '';
    } else if (d.params && typeof d.params === 'object') {
      // GA4 gtag params
      previewStr = Object.entries(d.params)
        .filter(([k]) => !['send_to','groups'].includes(k))
        .slice(0, 3)
        .map(([k, v]) => k + ': ' + String(v).slice(0, 30))
        .join('  ');
    } else {
      // Generic fallback — first 2 non-noise keys
      previewStr = Object.entries(d)
        .filter(([k]) => !['_raw','_replayed','wae','ecommerce','eventDetails','eventInfo','page','user','component'].includes(k))
        .filter(([, v]) => typeof v !== 'object')
        .slice(0, 2)
        .map(([k, v]) => k + ': ' + String(v).slice(0, 40))
        .join('  ');
    }

    const preview = previewStr
      ? '<span class="ddl-preview-text">' + escapeHtml(previewStr.slice(0, 120)) + '</span>'
      : '<span class="ddl-preview-empty">—</span>';

    // Category label badge
    const catBadge = evt.category
      ? '<span class="ddl-cat-badge" style="background:' + color + '1f;color:' + color + '">' + escapeHtml(evt.category) + '</span>'
      : '';

    const div = document.createElement('div');
    div.className = 'ddl-entry';
    div.style.borderLeftColor = color;
    div.innerHTML =
      '<div class="ddl-header">' +
        '<div class="ddl-header-left">' +
          '<span class="ddl-event-name" style="color:' + color + '">' + escapeHtml(evt.event || '—') + '</span>' +
          catBadge +
        '</div>' +
        '<div class="ddl-header-actions">' +
          '<button type="button" class="ddl-action-btn ddl-copy-btn" title="Copy event JSON">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
            '<span class="ddl-btn-lbl">Copy</span>' +
          '</button>' +
          '<button type="button" class="ddl-action-btn ddl-toggle" title="Expand or collapse event payload">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>' +
            '<span class="ddl-btn-lbl">Expand</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="ddl-meta">' +
        '<span class="ddl-meta-prefix">#' + escapeHtml(evt.seq) + ' · ' + fmtTime(evt.timestamp) + ' ·</span>' +
        '<span class="ddl-meta-url" title="' + escapeHtml(evt.url || '') + '">' + escapeHtml((evt.url || '').split('/').slice(0, 4).join('/')) + '</span>' +
      '</div>' +
      '<div class="ddl-preview-row">' + (preview || '—') + '</div>' +
      '<pre class="ddl-full" style="display:none">' + fullStr + '</pre>';

    // Copy button
    const copyBtn = div.querySelector('.ddl-copy-btn');
    copyBtn?.addEventListener('click', e => {
      e.stopPropagation();
      const text = fmtRawJSON(evt.data); // raw text, not HTML-escaped
      navigator.clipboard?.writeText(text).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      });
      const lbl = copyBtn.querySelector('.ddl-btn-lbl') || copyBtn;
      const orig = lbl.textContent;
      lbl.textContent = 'Copied'; copyBtn.style.color = 'var(--accent)'; copyBtn.style.borderColor = 'var(--accent)';
      setTimeout(() => { lbl.textContent = orig; copyBtn.style.color = ''; copyBtn.style.borderColor = ''; }, 1400);
    });

    // Click anywhere on row to expand/collapse (item 6)
    function toggleExpand(e) {
      e.stopPropagation();
      const full    = div.querySelector('.ddl-full');
      const prevRow = div.querySelector('.ddl-preview-row');
      const toggle  = div.querySelector('.ddl-toggle');
      const tLbl    = toggle.querySelector('.ddl-btn-lbl') || toggle;
      const isOpen  = full.style.display !== 'none';
      full.style.display    = isOpen ? 'none'  : 'block';
      prevRow.style.display = isOpen ? 'block' : 'none';
      toggle.classList.toggle('is-open', !isOpen);
      tLbl.textContent      = isOpen ? 'Expand' : 'Collapse';
    }

    div.addEventListener('click', toggleExpand);
    div.querySelector('.ddl-toggle').addEventListener('click', toggleExpand);

    list.appendChild(div);
  });
}

// ── Console Errors rendering ─────────────────────────────────────────────────
let _consoleLevelFilter = 'all';

function renderConsoleErrors() {
  const list = document.getElementById('consoleList');
  if (!list) return;
  list.replaceChildren();

  // Update header label with configured paths
  const paths = (typeof getSettings === 'function') ? (getSettings().consolePaths || '/scripts/,/blocks/') : '/scripts/,/blocks/';
  const labelEl = document.getElementById('consolePathsLabel');
  if (labelEl) labelEl.textContent = paths;

  const errors = allEvents.filter(e => e.category === 'console_error');
  const searchQuery = (document.getElementById('consoleSearch')?.value || '').trim().toLowerCase();

  const filtered = errors.filter(evt => {
    const typeLabel = (evt.type || 'console.error').toLowerCase();
    const isWarn = typeLabel.includes('warn');
    if (_consoleLevelFilter === 'warn' && !isWarn) return false;
    if (_consoleLevelFilter === 'error' && isWarn) return false;
    if (!searchQuery) return true;
    const msg = (evt.data?.message || '').toLowerCase();
    const path = (evt.data?.path || '').toLowerCase();
    return msg.includes(searchQuery) || path.includes(searchQuery) || typeLabel.includes(searchQuery);
  });

  const countEl = document.getElementById('consoleCount');
  if (countEl) {
    if (errors.length === 0) {
      countEl.textContent = '';
    } else if (filtered.length !== errors.length) {
      countEl.textContent = filtered.length + ' of ' + errors.length;
    } else {
      countEl.textContent = errors.length + (errors.length === 1 ? ' item' : ' items');
    }
  }

  if (errors.length === 0) {
    list.innerHTML =
      '<div class="empty">' +
        '<div class="empty-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></div>' +
        '<div class="empty-text">No console errors from configured paths yet<br><span class="empty-sub">' + escapeHtml(paths) + '</span></div>' +
      '</div>';
    return;
  }

  if (filtered.length === 0) {
    list.innerHTML =
      '<div class="empty">' +
        '<div class="empty-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg></div>' +
        '<div class="empty-text">No matching console entries<br><span class="empty-sub">Try clearing the filter or switching severity.</span></div>' +
      '</div>';
    return;
  }

  filtered.slice(-60).reverse().forEach(evt => {
    const typeLabel = evt.type || 'console.error';
    const isWarn = typeLabel.toLowerCase().includes('warn');
    const msg = evt.data?.message || '';
    const path = evt.data?.path || '';

    const div = document.createElement('div');
    div.className = 'ddl-entry console-entry ' + (isWarn ? 'is-warn' : 'is-error');

    const copyId = 'copy-err-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    div.innerHTML =
      '<div class="ddl-header">' +
        '<div class="console-entry-left">' +
          '<span class="console-severity-badge">' + escapeHtml(typeLabel) + '</span>' +
          (path ? '<span class="console-path-chip" title="' + escapeHtml(path) + '">' + escapeHtml(path) + '</span>' : '') +
        '</div>' +
        '<div class="console-entry-right">' +
          '<span class="console-time">' + fmtTime(evt.timestamp) + '</span>' +
          '<button type="button" class="ddl-toggle ddl-action-btn" aria-expanded="false">Expand</button>' +
        '</div>' +
      '</div>' +
      '<div class="ddl-preview-row console-preview">' + escapeHtml(msg) + '</div>' +
      '<pre class="ddl-full console-full" style="display:none">' + escapeHtml(msg) + '</pre>' +
      '<div class="ddl-expanded-actions console-expanded-actions" style="display:none">' +
        '<button type="button" id="' + copyId + '" class="ddl-action-btn">Copy details</button>' +
        '<span class="console-hint">DevTools (F12) → Console to inspect stack</span>' +
      '</div>';

    function toggleExpand(e) {
      e.stopPropagation();
      const full    = div.querySelector('.ddl-full');
      const actions = div.querySelector('.ddl-expanded-actions');
      const prev    = div.querySelector('.ddl-preview-row');
      const toggle  = div.querySelector('.ddl-toggle');
      const isOpen  = full.style.display !== 'none';
      full.style.display    = isOpen ? 'none'  : 'block';
      actions.style.display = isOpen ? 'none'  : 'flex';
      prev.style.display    = isOpen ? '' : 'none';
      toggle.textContent    = isOpen ? 'Expand' : 'Collapse';
      toggle.setAttribute('aria-expanded', String(!isOpen));
    }
    div.addEventListener('click', toggleExpand);
    div.querySelector('.ddl-toggle').addEventListener('click', toggleExpand);

    // Wire copy button after DOM insertion
    list.appendChild(div);

    const copyBtn = document.getElementById(copyId);
    if (copyBtn) {
      copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const fullMsg = [
          'Type: ' + typeLabel,
          'Time: ' + fmtTime(evt.timestamp),
          'Path: ' + path,
          'URL:  ' + (evt.url || ''),
          '',
          msg,
        ].join('\n');
        navigator.clipboard?.writeText(fullMsg).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = fullMsg; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          document.execCommand('copy'); document.body.removeChild(ta);
        });
        copyBtn.textContent = '✓ Copied';
        copyBtn.style.color = 'var(--accent)';
        setTimeout(() => { copyBtn.textContent = 'Copy details'; copyBtn.style.color = ''; }, 1500);
      });
    }
  });
}

function render() {
  updateStats();
  updateStatus();
  updateFooterVisibility();
  if      (activeTab === 'ddl')     renderDDL();
  else if (activeTab === 'ls')      fetchAndRenderLS();
  else if (activeTab === 'console') renderConsoleErrors();
  else if (activeTab === 'cookies') { if (typeof loadCookies === 'function') loadCookies(); }
  // audit / geo / epoch / settings initialise lazily on first tab click
}

// ── Local Storage ─────────────────────────────────────────────────────────────

const TS_FIELDS = ['dismissedat', 'dismissed_at', 'expiry', 'expireat', 'expire_at', 'timestamp', 'createdat', 'updatedat'];
function isTimestampField(key) {
  return TS_FIELDS.includes(key.toLowerCase().replace(/[^a-z]/g, ''));
}

function fmtUnixTs(val) {
  if (!val) return null;
  let ms = Number(val);
  if (isNaN(ms)) return null;
  if (ms < 1e12) ms *= 1000;
  const d = new Date(ms);
  if (isNaN(d.getTime())) return null;
  const pad = n => String(n).padStart(2, '0');
  return pad(d.getDate()) + '/' + pad(d.getMonth()+1) + '/' + d.getFullYear() +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

async function sendToContentScript(tabId, msg) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, msg, (res) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(res);
      });
    } catch(e) { resolve(null); }
  });
}

async function execLS(tabId, operation) {
  try {
    // Each store honours its own configured target keys (empty = scan all).
    const TARGET_KEYS = storeTargetKeys();
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: (op, keys, storeType) => {
        const store = storeType === 'session' ? sessionStorage : localStorage;
        if (op.type === 'SCAN') {
          const found = {};
          if (keys.length === 0) {
            // No target keys configured — return ALL keys for this store
            for (let i = 0; i < store.length; i++) {
              const k = store.key(i);
              if (!k) continue;
              const raw = store.getItem(k);
              let parsed = null;
              try { parsed = raw !== null ? JSON.parse(raw) : null; } catch { parsed = raw; }
              found[k] = { raw, parsed, found: true };
            }
          } else {
            keys.forEach(k => {
              const raw = store.getItem(k);
              let parsed = null;
              try { parsed = raw !== null ? JSON.parse(raw) : null; } catch { parsed = raw; }
              found[k] = { raw, parsed, found: raw !== null };
            });
          }
          return { ls: found, currentUrl: location.href };
        }
        if (op.type === 'GET') {
          const result = {};
          (op.keys || keys).forEach(k => {
            const raw = store.getItem(k);
            let parsed = null;
            try { parsed = raw !== null ? JSON.parse(raw) : null; } catch { parsed = raw; }
            result[k] = { raw, found: raw !== null, parsed };
          });
          return { ls: result };
        }
        if (op.type === 'SET') {
          try {
            store.setItem(op.key, op.value);
            const raw = store.getItem(op.key);
            let parsed = null;
            try { parsed = JSON.parse(raw); } catch { parsed = raw; }
            return { ok: true, raw, parsed };
          } catch(e) { return { ok: false, error: e.message }; }
        }
        if (op.type === 'DELETE') {
          try {
            store.removeItem(op.key);
            return { ok: true };
          } catch(e) { return { ok: false, error: e.message }; }
        }
      },
      args: [operation, TARGET_KEYS, _storeType],
    });
    return results?.[0]?.result ?? null;
  } catch(e) {
    console.warn('execLS failed:', e.message);
    return null;
  }
}

async function getActiveTab() {
  return window.qakitGetTargetTab();
}

async function fetchAndRenderLS() {
  const container = document.getElementById('lsContent');
  container.innerHTML = '<div class="empty"><div class="empty-icon">⟳</div><div class="empty-text">Scanning ' + storeApiName() + '…</div></div>';

  const tab = await getActiveTab();

  // Req 5: Don't gate on isAllowedTab — re-check domain directly so Refresh
  // always works even if the domain check ran before settings loaded.
  if (!tab?.url || tab.url.startsWith('chrome://') || tab.url.startsWith('about:')) {
    container.innerHTML = '<div class="empty"><div class="empty-icon">🗄</div><div class="empty-text">Navigate to a web page first</div></div>';
    return;
  }

  // Try execLS first (direct script injection — most reliable, always fresh)
  let res = await execLS(tab.id, { type: 'SCAN' });
  if (!res || !res.ls) {
    // Fallback: send message to content script
    res = await sendToContentScript(tab.id, { action: 'SCAN_LS_URLS', targetKeys: storeTargetKeys(), storageType: _storeType });
  }

  if (!res || !res.ls) {
    container.innerHTML = '<div class="empty"><div class="empty-icon">⚠️</div><div class="empty-text">Could not read ' + storeApiName() + '.<br>Please reload the page and try again.</div></div>';
    return;
  }

  renderLSCards(res.ls, tab.id, res.currentUrl);
}

function buildCardBody(key, info) {
  if (!info.found) return '';
  const parsed = info.parsed;

  // Extra timestamp field names beyond the generic TS_FIELDS list
  const PUBLISH_FIELDS = ['publishedtime', 'published_time', 'publishtime', 'publish_time'];

  // Render a single value cell — handles nested objects/arrays recursively
  function renderValue(k, v, depth) {
    const keyNorm = k.toLowerCase().replace(/[^a-z]/g, '');
    const isTs    = isTimestampField(k) || PUBLISH_FIELDS.includes(keyNorm);
    const tsLabel = isTs ? fmtUnixTs(v) : null;
    const tsHTML  = tsLabel ? ' <span class="ls-ts-badge">🕐 ' + escapeHtml(tsLabel) + '</span>' : '';

    if (v !== null && typeof v === 'object' && depth < 2) {
      // Render nested object/array as an indented sub-table
      const subRows = Array.isArray(v)
        ? v.map((sv, si) => [String(si), sv])
        : Object.entries(v);

      const subHTML = subRows.map(([sk, sv]) => renderValue(sk, sv, depth + 1)).join('');
      return '<tr class="depth-' + depth + '">' +
        '<td class="td-key td-depth-' + depth + '">' + escapeHtml(k) + '</td>' +
        '<td class="td-val"><table class="ls-nested-table">' + subHTML + '</table></td></tr>';
    }

    const valStr = v === null ? '<span class="ls-null">null</span>' :
                   v === undefined ? '<span class="ls-null">undefined</span>' :
                   escapeHtml(String(v));

    return '<tr class="depth-' + depth + '">' +
      '<td class="td-key td-depth-' + depth + '">' + escapeHtml(k) + '</td>' +
      '<td class="td-val">' + valStr + tsHTML + '</td></tr>';
  }

  let tableHTML = '';
  if (parsed !== null && typeof parsed === 'object') {
    const rows = Array.isArray(parsed)
      ? parsed.map((v, i) => [String(i), v])
      : Object.entries(parsed);

    const rowsHTML = rows.map(([k, v]) => renderValue(k, v, 0)).join('');
    tableHTML = '<table class="ls-parsed-table">' + rowsHTML + '</table>';
  } else {
    const tsLabel = isTimestampField(key) ? fmtUnixTs(info.raw) : null;
    const tsHTML  = tsLabel ? ' <span class="ls-ts-badge">🕐 ' + escapeHtml(tsLabel) + '</span>' : '';
    tableHTML = '<pre class="ls-value-raw">' + escapeHtml(info.raw || '') + '</pre>' + tsHTML;
  }

  return '<div class="ls-card-body">' + tableHTML +
    '<details class="ls-edit-details">' +
    '<summary class="ls-edit-summary">' +
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
      '<span>Edit Value</span>' +
    '</summary>' +
    '<div class="ls-edit-section">' +
    '<textarea class="ls-edit-area" rows="4">' + escapeHtml(info.raw || '') + '</textarea>' +
    '<div class="ls-edit-actions">' +
    '<button type="button" class="ls-btn ls-btn-save">' +
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>' +
      '<span>Save to ' + storeApiName() + '</span>' +
    '</button>' +
    '<button type="button" class="ls-btn ls-btn-format">Format JSON</button>' +
    '<span class="ls-edit-hint">Writes directly to ' + storeApiName() + '</span>' +
    '</div></div></details></div>';
}

function rebindCardEvents(card, key) {
  const formatBtn = card.querySelector('.ls-btn-format');
  formatBtn?.addEventListener('click', () => {
    const textarea = card.querySelector('.ls-edit-area');
    if (!textarea) return;
    try {
      const parsed = JSON.parse(textarea.value);
      textarea.value = JSON.stringify(parsed, null, 2);
      showLsToast('Formatted JSON ✓');
    } catch {
      showLsToast('Value is not valid JSON', true);
    }
  });
  const saveBtn = card.querySelector('.ls-btn-save');
  if (!saveBtn) return;
  const newBtn = saveBtn.cloneNode(true);
  saveBtn.parentNode.replaceChild(newBtn, saveBtn);
  newBtn.addEventListener('click', async () => {
    const textarea = card.querySelector('.ls-edit-area');
    const newVal   = textarea ? textarea.value.trim() : '';
    if (!newVal) return;
    const tab = await getActiveTab();
    let res = await sendToContentScript(tab.id, { action: 'SET_LS', key, value: newVal, storageType: _storeType });
    if (!res) res = await execLS(tab.id, { type: 'SET', key, value: newVal });
    if (res && res.ok) {
      const newInfo = { raw: res.raw, found: true, parsed: res.parsed };
      const body = card.querySelector('.ls-card-body');
      if (body) {
        const tmp = document.createElement('div');
        tmp.innerHTML = buildCardBody(key, newInfo);
        if (tmp.firstElementChild) body.replaceWith(tmp.firstElementChild);
      }
      rebindCardEvents(card, key);
      showLsToast('Saved ✓');
    } else {
      showLsToast('Error: ' + ((res && res.error) || 'unknown'), true);
    }
  });
}

let _lastLSData = {};
function renderLSCards(ls, tabId, currentUrl) {
  _lastLSData = ls || {};
  const container = document.getElementById('lsContent');
  container.replaceChildren();

  // Update origin label in header (Fix 17b)
  const originEl = document.getElementById('lsOrigin');
  if (originEl) {
    try {
      const u = new URL(currentUrl || '');
      originEl.textContent = u.origin;
    } catch { originEl.textContent = currentUrl || '—'; }
  }

  const allKeys = Object.keys(ls).filter(k => ls[k]?.found).sort();
  const countEl = document.getElementById('lsCount');
  if (countEl) countEl.textContent = allKeys.length + ' keys';

  if (allKeys.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML = '<div class="empty-icon">◎</div><div class="empty-text">' + storeLabel() + ' is empty for this origin</div>';
    container.appendChild(empty);
    return;
  }

  // Generate one collapsed row per key
  function previewFor(info) {
    if (info?.parsed && typeof info.parsed === 'object') {
      if (Array.isArray(info.parsed)) return '[ ' + info.parsed.length + ' items ]';
      return '{ ' + Object.keys(info.parsed).length + ' keys }';
    }
    const raw = String(info?.raw ?? '');
    if (raw.length === 0) return '(empty)';
    return raw.length + ' chars';
  }

  allKeys.forEach(key => {
    const info = ls[key];
    const row = document.createElement('div');
    row.className = 'ls-row';
    row.dataset.testid = 'ls-row';
    row.dataset.key = key;
    row.dataset.preview = String(info?.raw ?? '');

    row.innerHTML =
      '<div class="ls-row-header" data-testid="ls-row-header">' +
        '<span class="ls-row-toggle">▸</span>' +
        '<span class="ls-row-key">' + escapeHtml(key) + '</span>' +
        '<span class="ls-row-meta">' + previewFor(info) + '</span>' +
        '<button class="ls-row-action ls-btn-copy" data-testid="ls-row-copy" title="Copy value" aria-label="Copy value">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
        '</button>' +
        '<button class="ls-row-action ls-btn-load" data-testid="ls-row-load" title="Reload" aria-label="Reload key">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>' +
        '</button>' +
        '<button class="ls-row-action ls-btn-delete" data-testid="ls-row-delete" title="Delete" aria-label="Delete key">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="ls-row-body" data-testid="ls-row-body"></div>';

    // Lazy-render body on first expand
    let bodyRendered = false;
    const bodyEl = row.querySelector('.ls-row-body');
    const headerEl = row.querySelector('.ls-row-header');

    function renderBody() {
      const tmp = document.createElement('div');
      tmp.innerHTML = buildCardBody(key, info);
      bodyEl.replaceChildren();
      if (tmp.firstElementChild) bodyEl.appendChild(tmp.firstElementChild);
      rebindCardEvents(row, key);
      bodyRendered = true;
    }

    headerEl.addEventListener('click', (e) => {
      // Don't toggle when clicking action buttons
      if (e.target.closest('.ls-row-action')) return;
      if (!bodyRendered) renderBody();
      row.classList.toggle('expanded');
      const t = row.querySelector('.ls-row-toggle');
      if (t) t.textContent = row.classList.contains('expanded') ? '▾' : '▸';
    });

    // Copy raw value
    row.querySelector('.ls-btn-copy')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(String(info?.raw ?? ''));
        showLsToast('Value copied ✓');
      } catch {
        showLsToast('Could not copy value', true);
      }
    });

    // Reload single key
    row.querySelector('.ls-btn-load').addEventListener('click', async (e) => {
      e.stopPropagation();
      const tab = await getActiveTab();
      let res = await sendToContentScript(tab.id, { action: 'GET_LS', keys: [key], storageType: _storeType });
      if (!res?.ls) res = await execLS(tab.id, { type: 'GET', keys: [key] });
      if (res?.ls?.[key]) {
        const newInfo = res.ls[key];
        if (!newInfo.found) {
          row.remove();
          showLsToast(key + ' no longer in ' + storeApiName());
          return;
        }
        Object.assign(info, newInfo);
        row.querySelector('.ls-row-meta').textContent = previewFor(newInfo);
        row.dataset.preview = String(newInfo?.raw ?? '');
        if (bodyRendered) renderBody();
        showLsToast('Reloaded ✓');
      }
    });

    // Delete with two-step confirm
    const deleteBtn = row.querySelector('.ls-btn-delete');
    deleteBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (deleteBtn.dataset.confirming !== 'true') {
        deleteBtn.dataset.confirming = 'true';
        deleteBtn.textContent = '✓?';
        deleteBtn.style.background = 'var(--warn)';
        deleteBtn.style.color = '#fff';
        setTimeout(() => {
          if (deleteBtn.dataset.confirming === 'true') {
            deleteBtn.dataset.confirming = 'false';
            deleteBtn.textContent = '🗑';
            deleteBtn.style.background = '';
            deleteBtn.style.color = '';
          }
        }, 3000);
        return;
      }
      deleteBtn.dataset.confirming = 'false';
      const tab = await getActiveTab();
      let res = await sendToContentScript(tab.id, { action: 'DELETE_LS', key, storageType: _storeType });
      if (!res) res = await execLS(tab.id, { type: 'DELETE', key });
      if (res?.ok) {
        row.remove();
        showLsToast('Deleted ✓');
        // Update counts
        const remaining = document.querySelectorAll('#lsContent .ls-row').length;
        if (countEl) countEl.textContent = remaining + ' keys';
      }
    });

    container.appendChild(row);
  });
}

// showLsToast is also exposed as window.showLsToast for cross-module use
function showLsToast(msg, isError) {
  const t = document.createElement('div');
  t.setAttribute('role', 'status');
  t.setAttribute('aria-live', 'polite');
  t.style.cssText = 'position:fixed;bottom:40px;left:50%;transform:translateX(-50%);' +
    'background:' + (isError ? 'var(--warn)' : 'var(--accent)') + ';color:#fff;' +
    'font-weight:700;font-size:11px;padding:6px 14px;border-radius:6px;' +
    'box-shadow:0 4px 12px rgba(0,0,0,.2);' +
    'z-index:9999;white-space:nowrap;pointer-events:none;letter-spacing:.03em;';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2000);
}
window.showLsToast = showLsToast;

async function openWorkspace(route, sub) {
  try {
    const tab = await window.qakitGetTargetTab();
    const url = new URL(chrome.runtime.getURL('workspace.html'));
    if (tab?.id && /^https?:/.test(tab.url || '')) url.searchParams.set('target', String(tab.id));
    if (sub) url.searchParams.set('sub', sub);
    if (route) url.hash = route;
    await chrome.tabs.create({ url: url.href });
  } catch (error) {
    console.error('[QAKit] Could not open workspace', error);
    showLsToast('Could not open workspace', true);
  }
}

document.getElementById('openWorkspaceBtn')?.addEventListener('click', () => openWorkspace());
document.getElementById('homeWorkspaceBanner')?.addEventListener('click', () => openWorkspace());
document.getElementById('rulesOpenWindowBtn')?.addEventListener('click', async () => {
  try {
    const type = document.getElementById('rulesQuickType')?.value || 'redirect-request';
    const draft = { type };
    if (type === 'redirect-request') {
      draft.urlPattern = (document.getElementById('rulesRedirectPattern')?.value || '').trim();
      draft.matchType = document.getElementById('rulesRedirectMatchType')?.value || 'wildcard';
      draft.redirectUrl = (document.getElementById('rulesQuickRedirectUrl')?.value || '').trim();
      draft.groupId = (document.getElementById('rulesRedirectGroupId')?.value || '').trim();
      draft.preserveQueryParams = !!document.getElementById('rulesRedirectPreserveQuery')?.checked;
      draft.bypassCors = !!document.getElementById('rulesRedirectBypassCors')?.checked;
    } else if (type === 'cancel-request') {
      draft.urlPattern = (document.getElementById('rulesBlockPattern')?.value || '').trim();
      draft.matchType = document.getElementById('rulesBlockMatchType')?.value || 'wildcard';
      draft.groupId = (document.getElementById('rulesBlockGroupId')?.value || '').trim();
    } else if (type === 'modify-header') {
      draft.urlPattern = (document.getElementById('rulesHeaderPattern')?.value || '').trim();
      draft.matchType = document.getElementById('rulesHeaderMatchType')?.value || 'wildcard';
      draft.header = (document.getElementById('rulesQuickHeader')?.value || '').trim();
      draft.op = document.getElementById('rulesQuickHeaderOp')?.value || 'set';
      draft.target = document.getElementById('rulesQuickTarget')?.value || 'request';
      draft.value = (document.getElementById('rulesQuickHeaderValue')?.value || '').trim();
      draft.groupId = (document.getElementById('rulesHeaderGroupId')?.value || '').trim();
    }
    if (draft.urlPattern || draft.redirectUrl || draft.header) {
      await chrome.storage.session?.set?.({ qakitWorkspaceRuleDraft: draft });
    }
  } catch {}
  openWorkspace('rules');
});
document.getElementById('openUtilsTabBtn')?.addEventListener('click', () => {
  const sub = document.querySelector('.util-subtab.active')?.dataset.sub || 'jwt';
  openWorkspace('encode', sub);
});


// ── Tab switching ─────────────────────────────────────────────────────────────
// Panel labels for the ← Back nav bar
const PANEL_LABELS = {
  pagetools:  'Page Kit Tools',
  inspect:    'Element Inspector',
  responsive: 'Responsive Preview',
  meta:       'Page Metadata',
  audit:      'Page Audit',
  ddl:        'Analytics',
  net:        'Network Mock',
  rules:      'Network Rules',
  headers:    'Headers Modifier',
  ls:         'Storage',
  time:       'Time & Epoch',
  utils:      'Encode & Decode',
  cookies:    'Cookie Manager',
  console:    'Console Errors',
  geo:        'Override Geolocation',
  envmarker:  'Environment Marker',
  tools:      'Developer Tools',
  settings:   'Settings',
};

function ensurePanelNav(panelEl, tabId) {
  if (tabId === 'home') return;
  const label = PANEL_LABELS[tabId] || tabId;
  let nav = panelEl.querySelector('.panel-nav');
  if (!nav) {
    nav = document.createElement('div');
    nav.className = 'panel-nav';
    nav.dataset.testid = 'panel-nav-' + tabId;
    nav.innerHTML =
      '<button class="panel-nav-back" id="panelBackBtn-'+tabId+'" data-testid="panel-back-btn-'+tabId+'">← Home</button>' +
      '<span class="panel-nav-title" id="panelNavTitle-'+tabId+'" data-testid="panel-nav-title-'+tabId+'">'+label+'</span>';
    panelEl.insertBefore(nav, panelEl.firstChild);
    nav.querySelector('.panel-nav-back').addEventListener('click', () => switchToTab('home'));
  }
  // For pagetools, update the title to reflect the active sub-tab
  if (tabId === 'pagetools') {
    const activeSubTab = panelEl.querySelector('.pt-subtab.active');
    const sub = activeSubTab?.dataset?.sub;
    const subLabels = { inspect: 'Element Inspector', screenshot: 'Screenshots', responsive: 'Responsive Preview', meta: 'Page Metadata' };
    const titleEl = nav.querySelector('.panel-nav-title');
    if (titleEl && sub && subLabels[sub]) titleEl.textContent = subLabels[sub];
  }
}

function switchToTab(tabId) {
  const rulesPopover = document.getElementById('homeRulesSubPopover');
  if (tabId !== 'home' && rulesPopover?.matches(':popover-open')) {
    try { rulesPopover.hidePopover(); } catch (_) {}
  }

  // Deactivate all panels (slide back off-screen)
  document.querySelectorAll('.panel').forEach(p => {
    if (p.id !== 'panel-home') p.classList.remove('active');
  });
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));

  // Track previous tab so Settings close can return to it
  if (tabId === 'settings' && activeTab !== 'settings') {
    window._prevTab = activeTab;
  }

  activeTab = tabId;
  const panelEl = document.getElementById('panel-' + tabId);

  if (tabId === 'home') {
    // Home: no overlay — just ensure nothing else is active
    const homePanel = document.getElementById('panel-home');
    if (homePanel) homePanel.classList.add('active');
  } else {
    // Tool panel: ensure ← Back bar, then slide in
    if (panelEl) {
      ensurePanelNav(panelEl, tabId);
      // Force a reflow so the slide transition plays
      panelEl.offsetHeight; // eslint-disable-line
      panelEl.classList.add('active');
    }
    // Keep Home panel visible behind (it stays at z-index:1 / translateX(0))
    const homePanel = document.getElementById('panel-home');
    if (homePanel) homePanel.classList.add('active');
  }

  // Tab bar stays hidden always in Option 2 — but keep tab .active for badge/JS compat
  const tabEl = document.querySelector('.tab[data-tab="' + tabId + '"]');
  if (tabEl) tabEl.classList.add('active');

  persistActiveTab(tabId);
  render();

  if (tabId === 'rules' && typeof refreshUnifiedRulesPanel === 'function') {
    setTimeout(refreshUnifiedRulesPanel, 80);
  }
}

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => switchToTab(tab.dataset.tab));
});

// Clickable stats — conditional on count (updateStats toggles .stat-clickable)
document.getElementById('statErrorsCell')?.addEventListener('click', () => {
  if (document.getElementById('statErrorsCell').classList.contains('stat-clickable')) switchToTab('console');
});
document.getElementById('statMocksCell')?.addEventListener('click', () => {
  if (document.getElementById('statMocksCell').classList.contains('stat-clickable')) switchToTab('net');
});
document.getElementById('statTotalCell')?.addEventListener('click', () => {
  if (document.getElementById('statTotalCell').classList.contains('stat-clickable')) switchToTab('ddl');
});
document.getElementById('statClicksCell')?.addEventListener('click', () => {
  if (document.getElementById('statClicksCell').classList.contains('stat-clickable')) switchToTab('ddl');
});

const LAST_TAB_KEY = 'qakit_last_active_tab';

// ── Persist last active tab so popup reopens on the user's last tab ────────────
function persistActiveTab(tabId) {
  if (isWorkspacePanel) return;
  chrome.storage.local.set({ [LAST_TAB_KEY]: tabId }).catch(() => {});
}

async function restoreLastTab() {
  try {
    const s = await chrome.storage.local.get(LAST_TAB_KEY);
    const last = s[LAST_TAB_KEY];
    // 'screenshot' no longer exists as a top-level tab — redirect to home (Fix 45d)
    const obsolete = ['screenshot'];
    if (last && !obsolete.includes(last) && document.querySelector('.tab[data-tab="' + last + '"]')) {
      switchToTab(last);
    }
  } catch(_) {}
}
async function checkCurrentTab() {
  const tab = await window.qakitGetTargetTab();
  targetTabId = tab?.id || (isWorkspacePanel ? (Number(new URLSearchParams(location.search).get('target')) || null) : null);
  if (!tab?.url) { isAllowedTab = false; updateStatus(); updateFooterVisibility(); return; }

  // Always load latest settings before domain check — fixes race where
  // settings.js hasn't finished loading when popup first opens
  let matchFn = window.domainsMatchUrl;
  if (!matchFn) {
    // Settings not yet loaded — read directly from storage
    try {
      const stored = await chrome.storage.local.get('qa_tools_settings');
      const rawDomains = (stored.qa_tools_settings?.domains || '').trim();
      if (!rawDomains) {
        matchFn = (url) => url && url.startsWith('http');
      } else {
        const patterns = rawDomains.split(',').map(s => s.trim()).filter(Boolean);
        matchFn = (url) => {
          if (!url) return false;
          try {
            const hn = new URL(url).hostname;
            return patterns.some(pat => {
              const r = new RegExp(pat.replace(/\./g, '\\.').replace(/\*/g, '.*'));
              return r.test(hn);
            });
          } catch { return false; }
        };
      }
    } catch {
      matchFn = (url) => url && url.startsWith('http');
    }
  }

  isAllowedTab = matchFn(tab.url);
  updateStatus();
  updateFooterVisibility();
}

// ── Load events from background ───────────────────────────────────────────────

async function loadEvents() {
  chrome.runtime.sendMessage({ action: 'GET_EVENTS' }, async (res) => {
    if (res) {
      allEvents = res.events || [];
      paused    = res.paused || false;
      await restoreAnalyticsFilters();
      render();
    }
  });
}

// ── Listen for new events ─────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'NEW_EVENT') {
    allEvents.push(msg.event);
    if (activeTab === 'ddl') renderDDL();
    else updateStats();
  }
  if (msg.action === 'NEW_CONSOLE_ERROR') {
    // Req 7: deduplicate — skip if identical message+type already recorded
    const isDupe = allEvents.some(e =>
      e.category === 'console_error' &&
      e.type === msg.event.type &&
      e.data?.message === msg.event.data?.message &&
      e.url === msg.event.url
    );
    if (!isDupe) {
      allEvents.push(msg.event);
      if (activeTab === 'console') renderConsoleErrors();
      updateStats();
    }
  }
});

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg, isError) {
  showLsToast(msg, isError);
}

// ═══════════════════════════════════════════════════════════════════════════
// HOME PANEL
// ═══════════════════════════════════════════════════════════════════════════

let _homeSessionStart = Date.now();

function formatSessionAge() {
  const ms = Date.now() - _homeSessionStart;
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  return h + 'h ' + (m % 60) + 'm';
}

function formatRecentTime(isoStr) {
  try {
    const then = new Date(isoStr).getTime();
    const ms = Date.now() - then;
    if (ms < 60000) return 'just now';
    const m = Math.floor(ms / 60000);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h';
    return Math.floor(h / 24) + 'd';
  } catch { return ''; }
}

// Populate Home panel with live session data. Called whenever state changes.
function updateHomePanel() {
  if (isWorkspacePanel || isRulesWindow) return;
  const panel = document.getElementById('panel-home');
  if (!panel) return;

  // Domain + scope badge
  try {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      const domainEl = document.getElementById('homeDomain');
      const scopeEl  = document.getElementById('homeScopeBadge');
      if (!domainEl || !scopeEl) return;
      if (!tab || !tab.url || tab.url.startsWith('chrome://')) {
        domainEl.textContent = 'no page';
        scopeEl.textContent = 'OUT OF SCOPE';
        scopeEl.classList.add('out');
      } else {
        try {
          domainEl.textContent = new URL(tab.url).hostname;
        } catch { domainEl.textContent = tab.url; }
        if (isAllowedTab) {
          scopeEl.textContent = 'IN SCOPE';
          scopeEl.classList.remove('out');
        } else {
          scopeEl.textContent = 'OUT OF SCOPE';
          scopeEl.classList.add('out');
        }
      }
    }).catch(() => {});
  } catch (_) {}

  // Session age
  const sessionEl = document.getElementById('homeSession');
  if (sessionEl) sessionEl.textContent = 'session · ' + formatSessionAge();

  // Metrics — read from existing allEvents state
  const evs = (typeof allEvents !== 'undefined' && Array.isArray(allEvents)) ? allEvents : [];
  const clicks = evs.filter(e => e.event === 'click' || e.category === 'click').length;
  const errors = evs.filter(e =>
    e.type === 'console.error' || e.type === 'window.error' ||
    e.type === 'unhandledrejection' || e.category === 'console' ||
    e.event === 'console.error'
  ).length;

  const evEl = document.getElementById('homeEvents');
  const erEl = document.getElementById('homeErrors');
  if (evEl) evEl.textContent = evs.length;
  if (erEl) erEl.textContent = errors;

  // Status strip — show errors only when count > 0
  const errStrip   = document.getElementById('homeStatErrors');
  const errSep     = document.getElementById('homeStatErrorsSep');
  if (errStrip) errStrip.style.display = errors > 0 ? '' : 'none';
  if (errSep)   errSep.style.display   = errors > 0 ? '' : 'none';

  // Tile hint for analytics events
  const hintEvents = document.getElementById('homeHintEvents');
  if (hintEvents) hintEvents.textContent = evs.length + (evs.length === 1 ? ' event' : ' events');

  // Mocks — show dot on Net Mock tile when active count > 0
  chrome.storage.local.get('qnet_rules').then(s => {
    const activeMocks = (s.qnet_rules || []).filter(r => r.active).length;
    const hintMocks = document.getElementById('homeHintMocks');
    if (hintMocks) hintMocks.textContent = activeMocks + (activeMocks === 1 ? ' rule active' : ' rules active');
    const mockDot = document.getElementById('homeMockDot');
    if (mockDot) mockDot.style.display = activeMocks > 0 ? '' : 'none';
  }).catch(() => {});

  chrome.runtime.sendMessage({ action: 'GET_UNIFIED_RULES' }, (res) => {
    const hintUnified = document.getElementById('homeHintUnifiedRules');
    if (!hintUnified) return;
    if (!res?.ok || !Array.isArray(res.rules)) {
      hintUnified.textContent = 'unavailable';
      return;
    }
    const count = res.rules.length;
    hintUnified.textContent = count + (count === 1 ? ' unified rule' : ' unified rules');
  });

  // Last audit grade — show pill in status strip + tile when present
  chrome.storage.local.get('qa_audit_last').then(s => {
    const last = s.qa_audit_last;
    const auditStrip = document.getElementById('homeStatAudit');
    const auditSep   = document.getElementById('homeStatAuditSep');
    const stripPill  = document.getElementById('homeAuditPill');
    const tilePill   = document.getElementById('homeAuditTilePill');
    const hintAudit  = document.getElementById('homeHintAudit');
    if (last && last.score != null && last.grade) {
      if (auditStrip) auditStrip.style.display = '';
      if (auditSep)   auditSep.style.display   = '';
      if (stripPill) {
        stripPill.textContent = last.grade + ' ' + last.score;
        stripPill.className = 'audit-pill grade-' + last.grade.toLowerCase();
      }
      if (tilePill) {
        tilePill.style.display = '';
        tilePill.textContent = last.grade;
        tilePill.className = 'audit-pill grade-' + last.grade.toLowerCase();
      }
      if (hintAudit) hintAudit.textContent = last.grade + ' · ' + last.score;
    } else {
      if (auditStrip) auditStrip.style.display = 'none';
      if (auditSep)   auditSep.style.display   = 'none';
      if (tilePill)   tilePill.style.display   = 'none';
      if (hintAudit)  hintAudit.textContent = 'a11y · perf · sec';
    }
  }).catch(() => {});

  // Cookies count — strip + list tile
  chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    if (!tab?.url) return;
    try {
      const domain = new URL(tab.url).hostname;
      chrome.cookies.getAll({ domain }).then(cookies => {
        const hintCookies  = document.getElementById('homeHintCookies');
        const hintCookies2 = document.getElementById('homeHintCookies2');
        if (hintCookies)  hintCookies.textContent  = '🍪 ' + cookies.length;
        if (hintCookies2) hintCookies2.textContent = cookies.length + (cookies.length === 1 ? ' cookie' : ' cookies');
      }).catch(() => {});
    } catch (_) {}
  }).catch(() => {});

  // Geo override — show in strip only when active
  chrome.storage.local.get('qakit_geo_override').then(s => {
    const override = s.qakit_geo_override;
    const geoStrip   = document.getElementById('homeStatGeo');
    const geoSep     = document.getElementById('homeStatGeoSep');
    const hintGeo    = document.getElementById('homeHintGeo');
    const hintGeo2   = document.getElementById('homeHintGeo2');
    const isActive = override && override.active && override.label;
    if (geoStrip) geoStrip.style.display = isActive ? '' : 'none';
    if (geoSep)   geoSep.style.display   = isActive ? '' : 'none';
    if (isActive) {
      if (hintGeo)  hintGeo.textContent  = override.label;
      if (hintGeo2) {
        hintGeo2.textContent = override.label + ' override';
        hintGeo2.className = 'home-list-hint active';
      }
    } else {
      if (hintGeo)  hintGeo.textContent  = '—';
      if (hintGeo2) {
        hintGeo2.textContent = 'no override';
        hintGeo2.className = 'home-list-hint';
      }
    }
  }).catch(() => {});

  // Storage key count
  chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    if (!tab?.id) return;
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => Object.keys(localStorage).length,
    }).then(([res]) => {
      const hintStorage = document.getElementById('homeHintStorage');
      if (hintStorage && res?.result != null) {
        hintStorage.textContent = res.result + (res.result === 1 ? ' key' : ' keys');
      }
    }).catch(() => {});
  }).catch(() => {});

  // Env Marker — show dot when any enabled env matches the current URL
  chrome.storage.local.get(['qakit_env_marker_envs']).then(s => {
    const envs = s.qakit_env_marker_envs || [];
    const enabledCount = envs.filter(e => e.enabled).length;
    const hintEnv = document.getElementById('homeHintEnv');
    const envDot  = document.getElementById('homeEnvDot');
    if (hintEnv) {
      hintEnv.textContent = enabledCount + (enabledCount === 1 ? ' env' : ' envs') + ' enabled';
    }
    if (envDot) envDot.style.display = enabledCount > 0 ? '' : 'none';
  }).catch(() => {});

  // Contextual alerts
  const alertsEl = document.getElementById('homeAlerts');
  if (alertsEl) {
    const parts = [];
    if (errors > 0) {
      parts.push(
        '<div class="home-alert err" data-goto="console">' +
        '<span class="home-alert-icon">⚠</span>' +
        '<div style="flex:1"><div class="home-alert-title">' + errors + ' console error' + (errors === 1 ? '' : 's') + '</div>' +
        '<div class="home-alert-detail">Review →</div></div></div>'
      );
    }
    const auditResult = window.__lastAuditResult;
    if (auditResult && auditResult.issueCount > 0) {
      parts.push(
        '<div class="home-alert audit" data-goto="audit">' +
        '<span class="home-alert-icon">📋</span>' +
        '<div style="flex:1"><div class="home-alert-title">Audit · ' + auditResult.when + '</div>' +
        '<div class="home-alert-detail">' + auditResult.issueCount + ' issues →</div></div></div>'
      );
    }
    if (parts.length) {
      alertsEl.innerHTML = parts.join('');
      alertsEl.style.display = 'flex';
    } else {
      alertsEl.style.display = 'none';
      alertsEl.replaceChildren();
    }
  }

  // Recent activity — last 3 non-DOM events + screenshots
  const recentEl = document.getElementById('homeRecent');
  if (recentEl) {
    const recent = [];
    // Walk backwards through allEvents to pick interesting ones
    const interesting = evs.filter(e => {
      const t = e.type || e.event || '';
      return /^(console\.|window\.error|unhandledrejection|page\.|navigation)/.test(t) ||
             e.category === 'Screenshot' || e.category === 'Audit';
    }).slice(-3).reverse();

    if (interesting.length === 0) {
      recentEl.innerHTML = '<div class="home-empty">No recent activity yet. Use the tools above to get started.</div>';
    } else {
      recentEl.innerHTML = interesting.map(e => {
        const iconMap = { 'console.error': '⚠', 'window.error': '⚠', 'unhandledrejection': '⚠',
                          'Audit': '📋', 'Screenshot': '⬚', 'navigation': '↗', 'page.view': '↗' };
        const icon = iconMap[e.type] || iconMap[e.event] || iconMap[e.category] || '•';
        const name = e.event || e.type || '—';
        const meta = e.data?.label || e.data?.message || e.url?.split('?')[0] || '';
        const time = formatRecentTime(e.timestamp);
        return '<div class="home-recent-item">' +
          '<span class="home-recent-icon">' + icon + '</span>' +
          '<span class="home-recent-text">' + escapeHtml(String(name)) +
            ' <span class="home-recent-text-meta">' + escapeHtml(String(meta).slice(0, 40)) + '</span></span>' +
          '<span class="home-recent-time">' + time + '</span></div>';
      }).join('');
    }
  }
}

// Metric tile click handlers — route to the relevant tab.
// CLICKS tile additionally pre-filters the Analytics platform dropdown to
// 'click' so the user lands directly on click events.
document.querySelectorAll('#panel-home .home-metric.clickable').forEach(tile => {
  tile.addEventListener('click', () => {
    const targetTab = tile.dataset.tab;
    if (!targetTab) return;
    switchToTab(targetTab);
    // If user clicked the CLICKS tile, pre-filter Analytics to click category
    if (tile.id === 'homeClicks' || tile.querySelector('#homeClicks')) {
      setTimeout(() => {
        const platformFilter = document.getElementById('ddlPlatformFilter');
        if (platformFilter) {
          platformFilter.value = 'click';
          platformFilter.dispatchEvent(new Event('change'));
        }
      }, 80);
    }
  });
});

// ── Network Rules API bridge (Phase 1 foundation) ─────────────────────────
// Exposed on window for upcoming Rules workspace UI and interim manual testing.
window.qakitUnifiedRulesApi = {
  list: async () => chrome.runtime.sendMessage({ action: 'GET_UNIFIED_RULES' }),
  upsert: async (rule) => chrome.runtime.sendMessage({ action: 'UPSERT_UNIFIED_RULE', rule }),
  remove: async (id) => chrome.runtime.sendMessage({ action: 'DELETE_UNIFIED_RULE', id }),
  toggle: async (id, enabled) => chrome.runtime.sendMessage({ action: 'TOGGLE_UNIFIED_RULE', id, enabled }),
  exportPack: async () => chrome.runtime.sendMessage({ action: 'EXPORT_UNIFIED_RULES' }),
  dryRunImport: async (pack, strategy) => chrome.runtime.sendMessage({ action: 'DRY_RUN_IMPORT_UNIFIED_RULES', pack, strategy }),
  importPack: async (pack, strategy) => chrome.runtime.sendMessage({ action: 'IMPORT_UNIFIED_RULES', pack, strategy }),
  setPaused: async (paused) => chrome.runtime.sendMessage({ action: 'SET_UNIFIED_RULES_PAUSED', paused }),
  setGroupState: async (groupId, enabled) => chrome.runtime.sendMessage({ action: 'SET_UNIFIED_GROUP_STATE', groupId, enabled }),
};

const USER_AGENT_PRESETS = {
  device: [
    { group: 'Android', options: [
      ['android-phone', 'Android Phone', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'],
      ['android-tablet', 'Android Tablet', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
    ] },
    { group: 'Apple', options: [
      ['iphone', 'Apple iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'],
      ['ipad', 'Apple iPad', 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'],
    ] },
    { group: 'Windows', options: [
      ['windows-phone', 'Windows Phone', 'Mozilla/5.0 (Windows Phone 10.0; Android 6.0.1; Microsoft; Lumia 950) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/52.0.2743.116 Mobile Safari/537.36 Edge/15.14977'],
    ] },
  ],
  browser: [
    { group: 'Google Chrome', options: [
      ['chrome-windows', 'Chrome on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
      ['chrome-mac', 'Chrome on Macintosh', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
      ['chrome-linux', 'Chrome on Linux', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
    ] },
    { group: 'Mozilla Firefox', options: [
      ['firefox-windows', 'Firefox on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'],
      ['firefox-mac', 'Firefox on Macintosh', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'],
      ['firefox-linux', 'Firefox on Linux', 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'],
    ] },
  ],
};

const REDIRECT_PRESETS = [
  {
    id: 'api-localhost',
    label: 'API → Localhost',
    name: 'API to Localhost',
    matchType: 'wildcard',
    urlPattern: 'https://api.example.com/v1/*',
    redirectMode: 'url',
    redirectUrl: 'http://localhost:3000/v1/$1',
    preserveQueryParams: true,
    bypassCors: true,
    requestType: 'xhr',
  },
  {
    id: 'cdn-local',
    label: 'JS/CSS → Local Asset',
    name: 'CDN Asset to Local Dev',
    matchType: 'wildcard',
    urlPattern: 'https://cdn.example.com/assets/*',
    redirectMode: 'url',
    redirectUrl: 'http://localhost:5173/assets/$1',
    preserveQueryParams: false,
    bypassCors: true,
    requestType: 'script,stylesheet',
  },
  {
    id: 'map-remote',
    label: 'Host Swap (Map Remote)',
    name: 'Staging Host Swap',
    matchType: 'wildcard',
    urlPattern: '*://prod.example.com/*',
    redirectMode: 'map_remote',
    redirectUrl: 'https://staging.example.com',
    preserveQueryParams: true,
    bypassCors: false,
    requestType: 'all',
  },
];

const REPLACE_STRING_PRESETS = [
  {
    id: 'v1-to-v2',
    label: 'API v1 → v2',
    name: 'API v1 to v2',
    urlPattern: '^https://api\\.example\\.com/v1/(.*)$',
    replacement: 'https://api.example.com/v2/$1',
    requestType: 'xhr',
  },
  {
    id: 'prod-to-staging',
    label: 'Prod → Staging',
    name: 'Prod to Staging',
    urlPattern: '^https://api\\.example\\.com/(.*)$',
    replacement: 'https://staging.example.com/$1',
    requestType: 'all',
  },
  {
    id: 'unminify-js',
    label: '.min.js → .js',
    name: 'Unminified JS',
    urlPattern: '^(https://cdn\\.example\\.com/.*)\\.min\\.js$',
    replacement: '$1.js',
    requestType: 'script',
  },
];

const QUERY_PARAM_PRESETS = [
  {
    id: 'add-debug',
    label: 'Add ?debug=1',
    name: 'Enable Debug Flag',
    matchType: 'wildcard',
    urlPattern: '*://*.example.com/*',
    queryMode: 'set',
    paramName: 'debug',
    paramValue: '1',
    requestType: 'all',
  },
  {
    id: 'qa-source',
    label: 'Set utm_source=qa',
    name: 'QA UTM Source',
    matchType: 'wildcard',
    urlPattern: '*://*.example.com/*',
    queryMode: 'set',
    paramName: 'utm_source',
    paramValue: 'qa-workspace',
    requestType: 'all',
  },
  {
    id: 'strip-utm',
    label: 'Remove utm_source',
    name: 'Strip utm_source',
    matchType: 'wildcard',
    urlPattern: '*://*/*',
    queryMode: 'remove',
    paramName: 'utm_source',
    paramValue: '',
    requestType: 'all',
  },
];

const MODIFY_REQUEST_BODY_PRESETS = [
  {
    id: 'body-test-flag',
    label: 'Inject testMode JSON',
    name: 'Inject testMode Body',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    body: '{\n  "testMode": true\n}',
    requestType: 'xhr',
  },
  {
    id: 'body-empty-json',
    label: 'Empty JSON {}',
    name: 'Empty JSON Body',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    body: '{}',
    requestType: 'xhr',
  },
];

const MODIFY_API_RESPONSE_PRESETS = [
  {
    id: 'mock-200-ok',
    label: 'Mock 200 JSON',
    name: 'Mock 200 OK Response',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    responseStatus: '200',
    contentType: 'application/json',
    responseBody: '{\n  "ok": true,\n  "data": []\n}',
    serveLocally: true,
    requestType: 'xhr',
  },
  {
    id: 'mock-500-err',
    label: 'Simulate 500 Error',
    name: 'Simulate 500 Error',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    responseStatus: '500',
    contentType: 'application/json',
    responseBody: '{\n  "error": "Internal Server Error"\n}',
    serveLocally: true,
    requestType: 'xhr',
  },
  {
    id: 'mock-401-unauth',
    label: 'Simulate 401 Unauthorized',
    name: 'Simulate 401 Unauthorized',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    responseStatus: '401',
    contentType: 'application/json',
    responseBody: '{\n  "error": "Unauthorized"\n}',
    serveLocally: true,
    requestType: 'xhr',
  },
];

const MODIFY_HEADER_PRESETS = [
  {
    id: 'hdr-bearer-auth',
    label: 'Add Bearer Auth',
    name: 'Add Bearer Authorization',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    header: 'Authorization',
    op: 'set',
    target: 'request',
    value: 'Bearer dev-token',
    requestType: 'xhr',
  },
  {
    id: 'hdr-allow-cors',
    label: 'Allow CORS (*)',
    name: 'Allow CORS Response Header',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    header: 'Access-Control-Allow-Origin',
    op: 'set',
    target: 'response',
    value: '*',
    requestType: 'xhr',
  },
  {
    id: 'hdr-no-cache',
    label: 'Disable Cache',
    name: 'Disable Response Cache',
    matchType: 'wildcard',
    urlPattern: '*://example.com/*',
    header: 'Cache-Control',
    op: 'set',
    target: 'response',
    value: 'no-store',
    requestType: 'all',
  },
];

const USER_AGENT_QUICK_PRESETS = [
  {
    id: 'ua-iphone',
    label: 'iPhone (Mobile)',
    name: 'Emulate iPhone',
    matchType: 'wildcard',
    urlPattern: '*://example.com/*',
    userAgentMode: 'device',
    userAgentPreset: 'iphone',
    requestType: 'all',
  },
  {
    id: 'ua-android',
    label: 'Android Phone',
    name: 'Emulate Android Phone',
    matchType: 'wildcard',
    urlPattern: '*://example.com/*',
    userAgentMode: 'device',
    userAgentPreset: 'android-phone',
    requestType: 'all',
  },
  {
    id: 'ua-firefox-linux',
    label: 'Firefox (Linux)',
    name: 'Emulate Firefox Linux',
    matchType: 'wildcard',
    urlPattern: '*://example.com/*',
    userAgentMode: 'browser',
    userAgentPreset: 'firefox-linux',
    requestType: 'all',
  },
];

const INSERT_SCRIPTS_PRESETS = [
  {
    id: 'script-console-log',
    label: 'Console Log Helper',
    name: 'Page Load Logger',
    urlPattern: '*://example.com/*',
    scripts: [
      { language: 'javascript', codeSource: 'code', runAt: 'document_idle', code: 'console.log("[QAKit] Loaded:", location.href);' },
    ],
    requestType: 'all',
  },
  {
    id: 'script-outline-css',
    label: 'Highlight Outlines (CSS)',
    name: 'Layout Outline CSS',
    urlPattern: '*://example.com/*',
    scripts: [
      { language: 'css', codeSource: 'code', runAt: 'document_idle', code: '* {\n  outline: 1px solid rgba(11, 135, 99, 0.25);\n}' },
    ],
    requestType: 'all',
  },
];

const CANCEL_REQUEST_PRESETS = [
  {
    id: 'block-analytics',
    label: 'Block Analytics',
    name: 'Block Analytics Calls',
    matchType: 'wildcard',
    urlPattern: '*://*/*analytics*',
    requestType: 'xhr',
  },
  {
    id: 'block-third-party-ads',
    label: 'Block Ad Scripts',
    name: 'Block DoubleClick Ads',
    matchType: 'wildcard',
    urlPattern: '*://*.doubleclick.net/*',
    requestType: 'all',
  },
  {
    id: 'block-images',
    label: 'Block Images',
    name: 'Block Page Images',
    matchType: 'wildcard',
    urlPattern: '*://*/*',
    requestType: 'image',
  },
];

const DELAY_REQUEST_PRESETS = [
  {
    id: 'delay-slow-3g',
    label: 'Slow 3G (1.5s)',
    name: 'Simulate Slow 3G',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    delayMs: '1500',
    requestType: 'xhr',
  },
  {
    id: 'delay-timeout-5s',
    label: 'Timeout Stress (5s)',
    name: 'Simulate 5s Latency',
    matchType: 'wildcard',
    urlPattern: '*://api.example.com/*',
    delayMs: '5000',
    requestType: 'xhr',
  },
];

const WORKSPACE_RULE_PRESETS = {
  'redirect-request': REDIRECT_PRESETS,
  'replace-string': REPLACE_STRING_PRESETS,
  'query-param': QUERY_PARAM_PRESETS,
  'modify-request-body': MODIFY_REQUEST_BODY_PRESETS,
  'modify-api-response': MODIFY_API_RESPONSE_PRESETS,
  'modify-header': MODIFY_HEADER_PRESETS,
  'user-agent': USER_AGENT_QUICK_PRESETS,
  'insert-scripts': INSERT_SCRIPTS_PRESETS,
  'cancel-request': CANCEL_REQUEST_PRESETS,
  'delay-request': DELAY_REQUEST_PRESETS,
};

const DNR_TARGETING_RULE_TYPES = new Set([
  'redirect-request',
  'replace-string',
  'query-param',
  'modify-header',
  'user-agent',
  'cancel-request',
]);

function evaluateQueryParamPreview(pattern, mode, queryMode, paramName, paramValue, sampleUrl) {
  const res = evaluateRedirectPreview(pattern, mode, '', 'url', false, sampleUrl);
  let resolvedUrl = '';
  if (res.matched && paramName) {
    try {
      const parsed = new URL(sampleUrl);
      if (queryMode === 'remove') parsed.searchParams.delete(paramName);
      else parsed.searchParams.set(paramName, paramValue || '');
      resolvedUrl = parsed.href;
    } catch {
      resolvedUrl = '';
    }
  }
  return { matched: res.matched, resolvedUrl, error: res.error };
}

let _editingWorkspaceRuleId = null;

function evaluateRedirectPreview(pattern, mode, redirectTemplate, redirectMode, preserveQuery, sampleUrl) {
  let matched = false;
  let groups = [];
  let error = '';
  try {
    if (mode === 'contains') {
      matched = sampleUrl.includes(pattern);
    } else if (mode === 'exact') {
      matched = sampleUrl === pattern;
    } else if (mode === 'regex') {
      const re = new RegExp(pattern);
      const m = sampleUrl.match(re);
      matched = !!m;
      if (m) groups = m.slice(1);
    } else {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '(.*)');
      const re = new RegExp('^' + escaped + '$');
      const m = sampleUrl.match(re);
      matched = !!m;
      if (m) groups = m.slice(1);
    }
  } catch (e) {
    error = e?.message || 'Invalid pattern';
  }

  let resolvedUrl = '';
  let loopWarning = false;
  if (matched && redirectTemplate) {
    if (redirectMode === 'map_remote') {
      try {
        const src = new URL(sampleUrl);
        const dest = new URL(redirectTemplate);
        const basePath = dest.pathname && dest.pathname !== '/' ? dest.pathname.replace(/\/+$/, '') : '';
        resolvedUrl = dest.origin + basePath + src.pathname + (preserveQuery ? src.search : (dest.search || ''));
      } catch {
        resolvedUrl = redirectTemplate;
      }
    } else {
      resolvedUrl = redirectTemplate.replace(/\$(\d+)/g, (_, n) => groups[Number(n) - 1] ?? '');
      if (preserveQuery && !/\$[1-9]\d*/.test(redirectTemplate) && !resolvedUrl.includes('?')) {
        try {
          const src = new URL(sampleUrl);
          if (src.search) resolvedUrl += src.search;
        } catch {}
      }
    }
    try {
      if (resolvedUrl && resolvedUrl !== sampleUrl) {
        if (mode === 'contains') loopWarning = resolvedUrl.includes(pattern);
        else if (mode === 'exact') loopWarning = resolvedUrl === pattern;
        else if (mode === 'regex') loopWarning = new RegExp(pattern).test(resolvedUrl);
        else {
          const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '(.*)');
          loopWarning = new RegExp('^' + escaped + '$').test(resolvedUrl);
        }
      }
    } catch {}
  }

  return { matched, groups, resolvedUrl, loopWarning, error };
}

const WORKSPACE_RULE_TYPES = {
  'redirect-request': {
    title: 'Redirect Request',
    description: 'Reroute matching requests to another URL, local server, or environment. Reuse matched * parts with $1, $2.',
    requestType: 'all',
    fields: [
      { key: 'redirectUrl', label: 'Redirect destination', placeholder: 'http://localhost:3000/v1/$1 (or static URL)', required: true, wide: true },
    ],
  },
  'replace-string': {
    title: 'Replace String',
    description: 'Rewrite matching parts of a URL using RE2 regular expressions and $1, $2 capture groups.',
    requestType: 'all',
    patternLabel: 'Request URL regular expression',
    patternPlaceholder: '^https://api\\.example\\.com/v1/(.*)$',
    matchType: 'regex',
    fields: [
      { key: 'replacement', label: 'Replace with', placeholder: 'https://staging.example.com/$1', required: true, wide: true },
    ],
  },
  'query-param': {
    title: 'Query Param',
    description: 'Add, replace, or remove a query parameter on matching requests.',
    requestType: 'all',
    fields: [
      { key: 'queryMode', label: 'Action', type: 'select', value: 'set', options: [['set', 'Add or replace'], ['remove', 'Remove']] },
      { key: 'paramName', label: 'Parameter name', placeholder: 'utm_source', required: true },
      { key: 'paramValue', label: 'Parameter value', placeholder: 'qa-workspace', wide: true },
    ],
  },
  'modify-request-body': {
    title: 'Modify Request Body',
    description: 'Override the body sent with matching POST, PUT, or PATCH requests.',
    requestType: 'xhr',
    fields: [
      { key: 'body', label: 'Static replacement request body', type: 'textarea', placeholder: '{"testMode":true}', wide: true, help: 'The entered text replaces the full request body.' },
    ],
  },
  'modify-api-response': {
    title: 'Modify API Response',
    description: 'Replace the body returned by matching Fetch and XMLHttpRequest calls.',
    requestType: 'xhr',
    fields: [
      { key: 'responseStatus', label: 'Response status (optional)', type: 'number', placeholder: 'Keep original status', min: '200', max: '599' },
      { key: 'contentType', label: 'Content type', value: 'application/json' },
      { key: 'responseBody', label: 'Replacement response body', type: 'textarea', placeholder: '{"success":true}', wide: true },
      { key: 'serveLocally', label: 'Serve without contacting the server', type: 'checkbox', checkboxCard: true, wide: true, help: 'Return this mock response immediately without hitting the real server.' },
    ],
  },
  'modify-header': {
    title: 'Modify Headers',
    description: 'Set, append, or remove request and response headers.',
    requestType: 'all',
    fields: [
      { key: 'header', label: 'Header name', placeholder: 'X-QAKit-Test', required: true },
      { key: 'op', label: 'Operation', type: 'select', value: 'set', options: [['set', 'Set'], ['add', 'Append'], ['remove', 'Remove']] },
      { key: 'target', label: 'Apply to', type: 'select', value: 'request', options: [['request', 'Request'], ['response', 'Response'], ['both', 'Request and response']] },
      { key: 'value', label: 'Header value', placeholder: 'enabled', wide: true },
    ],
  },
  'user-agent': {
    title: 'User-Agent',
    description: 'Set a User-Agent request header using a browser, device, or custom value.',
    requestType: 'all',
    fields: [
      { key: 'userAgentMode', label: 'User-Agent type', type: 'select', value: 'custom', options: [['device', 'Device'], ['browser', 'Browser'], ['custom', 'Custom']] },
      { key: 'userAgentPreset', label: 'User-Agent preset', type: 'select', options: [['', 'Choose a preset']] },
      { key: 'userAgent', label: 'User-Agent value', type: 'textarea', placeholder: 'Mozilla/5.0 ...', required: true, wide: true, help: 'Changes the request header only; browser properties and User-Agent Client Hints are not changed. Presets are example versions.' },
    ],
  },
  'insert-scripts': {
    title: 'Insert Scripts',
    description: 'Run custom JavaScript or CSS, or load a source URL, on matching pages.',
    requestType: 'all',
    patternLabel: 'Page match pattern',
    patternPlaceholder: '*://example.com/*',
    fields: [],
  },
  'cancel-request': {
    title: 'Cancel Request',
    description: 'Block matching requests before they reach their destination.',
    requestType: 'all',
    fields: [],
  },
  'delay-request': {
    title: 'Delay Network Requests',
    description: 'Add a delay before matching Fetch and XMLHttpRequest calls are sent.',
    requestType: 'xhr',
    fields: [
      { key: 'delayMs', label: 'Delay (milliseconds)', type: 'number', value: '1000', min: '1', max: '5000', required: true, help: 'Fetch/XHR delays are capped at 5,000 ms.' },
    ],
  },
};

function workspaceRuleFieldMarkup(field) {
  const id = 'workspaceRule_' + field.key;
  const testId = 'workspace-rule-' + field.key;
  const common = `id="${id}" name="${field.key}" data-testid="${testId}"`;
  if (field.type === 'checkbox' && field.checkboxCard) {
    return `<label class="rules-ws-checkbox-card" for="${id}"><input ${common} type="checkbox"${field.value ? ' checked' : ''}><span class="rules-ws-checkbox-card-copy"><strong>${field.label}</strong>${field.help ? `<span>${field.help}</span>` : ''}</span></label>`;
  }
  const errorId = `${id}_error`;
  let control;
  if (field.type === 'select') {
    const options = field.options.map(([value, label]) =>
      `<option value="${value}"${value === field.value ? ' selected' : ''}>${label}</option>`
    ).join('');
    control = `<select ${common}>${options}</select>`;
  } else if (field.type === 'textarea') {
    control = `<textarea ${common} placeholder="${field.placeholder || ''}"${field.required ? ' required' : ''} data-error="${errorId}" aria-invalid="false">${escapeHtml(field.value || '')}</textarea>`;
  } else if (field.type === 'checkbox') {
    control = `<input ${common} type="checkbox"${field.value ? ' checked' : ''}>`;
  } else {
    control = `<input ${common} type="${field.type || 'text'}" value="${escapeHtml(String(field.value ?? ''))}" placeholder="${field.placeholder || ''}"${field.min ? ` min="${field.min}"` : ''}${field.max ? ` max="${field.max}"` : ''}${field.required ? ' required' : ''} data-error="${errorId}" aria-invalid="false">`;
  }
  return `<div class="rules-workspace-field${field.wide ? ' wide' : ''}"><label for="${id}">${field.label}</label>${control}<span id="${errorId}" class="rules-field-error" hidden></span>${field.help ? `<span class="help">${field.help}</span>` : ''}</div>`;
}

function initWorkspaceScriptEditor(fields, existingScripts = null) {
  const container = document.createElement('div');
  container.className = 'rules-workspace-field wide';
  container.innerHTML = '<div id="workspaceScriptBlocks" data-testid="workspace-script-blocks"></div><button type="button" id="workspaceAddScript" data-testid="workspace-add-script">+ Insert custom script</button>' +
    '<p class="help">Enter custom code without script/style tags, or supply a trusted HTTP(S) URL. Relative URLs resolve against the matching page. URL loads follow page security policies and may send cookies or referrer information to the source server. Scripts run with access to the page. Blocks run in order within each insertion phase; use window for shared values.</p>';
  fields.querySelector('.rules-workspace-field-grid').appendChild(container);
  const list = container.querySelector('#workspaceScriptBlocks');
  let nextId = 0;
  const addBlock = (initialScript = null) => {
    const id = 'workspaceScript' + nextId++;
    const block = document.createElement('section');
    block.className = 'workspace-script-block';
    block.dataset.testid = 'workspace-script-block';
    block.innerHTML = `<div class="workspace-script-options">
      <label>Language<select data-script-language data-testid="workspace-script-language"><option value="javascript">JavaScript</option><option value="css">CSS</option></select></label>
      <label>Code source<select data-script-source data-testid="workspace-script-source"><option value="code">Custom code</option><option value="url">URL</option></select></label>
      <label>Insert<select data-script-timing data-testid="workspace-script-timing"><option value="document_idle">After page load</option><option value="document_start">As soon as possible</option></select></label>
      </div><label class="workspace-script-source" data-script-url-field hidden>Source URL<input data-script-url data-testid="workspace-script-url" type="text" placeholder="https://example.com/script.js or /assets/script.js" spellcheck="false"></label>
      <div class="workspace-script-toolbar">
      <button type="button" data-script-action="copy" data-testid="workspace-script-copy">Copy code</button>
      <button type="button" data-script-action="format" data-testid="workspace-script-format">Pretty print</button>
      <button type="button" data-script-action="expand" data-testid="workspace-script-expand" aria-expanded="false">Expand</button>
      <button type="button" data-script-action="remove" data-testid="workspace-script-remove">Remove</button>
      </div><label for="${id}" data-script-code-label>Code</label><textarea id="${id}" data-script-code data-testid="workspace-script-code" spellcheck="false"></textarea>
      <div class="workspace-script-footer"><span data-script-count data-testid="workspace-script-count">0 characters</span><span data-script-status data-testid="workspace-script-status" role="status" aria-live="polite"></span></div>`;
    const editor = block.querySelector('textarea');
    const language = block.querySelector('[data-script-language]');
    const source = block.querySelector('[data-script-source]');
    const timing = block.querySelector('[data-script-timing]');
    const sourceUrl = block.querySelector('[data-script-url]');
    const status = block.querySelector('[data-script-status]');
    let customCode = initialScript?.code || '';
    if (initialScript) {
      if (initialScript.language) language.value = initialScript.language;
      if (initialScript.codeSource) source.value = initialScript.codeSource;
      if (initialScript.runAt) timing.value = initialScript.runAt;
      if (initialScript.sourceUrl) sourceUrl.value = initialScript.sourceUrl;
      if (source.value === 'code') editor.value = customCode;
    }
    let previousSource = source.value;
    const updateCount = () => { block.querySelector('[data-script-count]').textContent = editor.value.length + ' characters'; };
    const updateSource = () => {
      if (previousSource === 'code') customCode = editor.value;
      previousSource = source.value;
      const isUrl = source.value === 'url';
      const isCss = language.value === 'css';
      block.querySelector('[data-script-url-field]').hidden = !isUrl;
      sourceUrl.disabled = !isUrl;
      sourceUrl.placeholder = isCss ? 'https://example.com/style.css or /assets/style.css' : 'https://example.com/script.js or /assets/script.js';
      editor.readOnly = isUrl;
      editor.placeholder = isCss
        ? '/* Example CSS */\nbody {\n  outline: 2px solid #00a67d;\n}'
        : '// Example JavaScript\nconsole.log("Hello from QAKit");';
      editor.value = isUrl
        ? isCss
          ? `<link rel="stylesheet" href="${escapeHtml(sourceUrl.value.trim() || '{{styleURL}}')}">`
          : `<script src="${escapeHtml(sourceUrl.value.trim() || '{{scriptURL}}')}" type="text/javascript"></script>`
        : customCode;
      block.querySelector('[data-script-code-label]').textContent = isUrl ? 'Code preview (read-only)' : 'Code';
      block.querySelector('[data-script-action="format"]').disabled = isUrl;
      status.textContent = '';
      updateCount();
    };
    editor.addEventListener('input', () => { updateCount(); status.textContent = ''; });
    language.addEventListener('change', updateSource);
    source.addEventListener('change', updateSource);
    sourceUrl.addEventListener('input', updateSource);
    updateSource();
    block.addEventListener('click', async event => {
      const button = event.target.closest('button[data-script-action]');
      if (!button) return;
      const action = button.dataset.scriptAction;
      if (action === 'remove') {
        block.remove();
      } else if (action === 'expand') {
        const expanded = block.classList.toggle('expanded');
        button.setAttribute('aria-expanded', String(expanded));
        button.textContent = expanded ? 'Collapse' : 'Expand';
      } else {
        try {
          if (action === 'copy') {
            await navigator.clipboard.writeText(editor.value);
            status.textContent = 'Code copied.';
          } else if (action === 'format') {
            const formatter = language.value === 'css' ? window.css_beautify : window.js_beautify;
            if (typeof formatter !== 'function') throw new Error('The local code formatter could not be loaded.');
            editor.value = formatter(editor.value, { indent_size: 2, end_with_newline: true });
            updateCount();
            status.textContent = 'Code formatted.';
          }
        } catch (error) {
          status.textContent = 'Could not ' + (action === 'copy' ? 'copy' : 'format') + ' code: ' + error.message;
        }
      }
    });
    list.appendChild(block);
  };
  const setScripts = scripts => {
    list.replaceChildren();
    if (Array.isArray(scripts) && scripts.length) {
      scripts.forEach(script => addBlock(script));
    } else {
      addBlock();
    }
  };
  fields._setWorkspaceScripts = setScripts;
  container.querySelector('#workspaceAddScript').addEventListener('click', () => addBlock());
  setScripts(existingScripts);
}

function renderWorkspaceRuleForm(type, existingRule = null) {
  const definition = WORKSPACE_RULE_TYPES[type];
  if (!definition) return;
  _editingWorkspaceRuleId = existingRule?.id ? String(existingRule.id) : null;
  const title = document.getElementById('rulesWorkspaceTitle');
  const description = document.getElementById('rulesWorkspaceDescription');
  const fields = document.getElementById('rulesWorkspaceFields');
  const message = document.getElementById('rulesWorkspaceMessage');
  if (!title || !description || !fields || !message) return;

  title.textContent = definition.title;
  description.textContent = definition.description;
  message.textContent = '';
  if (isWorkspacePanel && typeof applyWorkspaceHeaderIcon === 'function') {
    const ruleToneMap = {
      'redirect-request': 'emerald',
      'replace-string': 'blue',
      'query-param': 'indigo',
      'modify-request-body': 'violet',
      'modify-api-response': 'amber',
      'modify-header': 'cyan',
      'user-agent': 'slate',
      'insert-scripts': 'emerald',
      'cancel-request': 'rose',
      'delay-request': 'amber',
    };
    applyWorkspaceHeaderIcon(
      document.querySelector('#panel-rules .rules-workspace-page-header > div:first-child'),
      type,
      ruleToneMap[type] || 'emerald'
    );
  }

  const isRedirect = type === 'redirect-request';
  const isReplaceString = type === 'replace-string';
  const isQueryParam = type === 'query-param';
  const isUrlRewrite = isRedirect || isReplaceString || isQueryParam;
  const existingSrc = existingRule?.source || {};
  const existingAct = existingRule?.action || {};
  const matchType = existingSrc.matchType || definition.matchType || 'wildcard';
  const matchOptions = type === 'insert-scripts'
    ? [['wildcard', 'Chrome match pattern']]
    : [['wildcard', 'Wildcard'], ['contains', 'Contains'], ['exact', 'Equals'], ['regex', 'Regular expression']];
  const requestTypes = [['all', 'All requests'], ['xhr', 'Fetch / XHR'], ['doc', 'Documents'], ['script', 'Scripts'], ['image', 'Images']];
  const initialReqType = Array.isArray(existingSrc.requestType)
    ? 'all'
    : (existingSrc.requestType || definition.requestType);
  const matchFields = [
    ...(definition.matchType ? [] : [{ key: 'matchType', label: 'Match type', type: 'select', value: matchType, options: matchOptions }]),
    {
      key: 'urlPattern',
      label: definition.patternLabel || 'URL pattern',
      placeholder: definition.patternPlaceholder || '*://example.com/api/*',
      value: existingSrc.urlPattern || '',
      required: true,
      wide: true,
      help: type === 'insert-scripts'
        ? 'Use Chrome match-pattern syntax, for example *://example.com/*.'
        : isReplaceString
          ? 'RE2 regex — (...) groups become $1, $2 in replacement.'
          : 'Use * as a wildcard (e.g. *://api.example.com/v1/*).',
    },
    ...(type === 'insert-scripts' ? [] : [{ key: 'requestType', label: 'Request type', type: 'select', value: initialReqType, options: requestTypes }]),
  ];
  const detailFields = [
    { key: 'name', label: 'Rule name', value: existingRule?.name || (definition.title + ' rule'), required: true },
    { key: 'groupId', label: 'Rule group', value: existingRule?.groupId || 'default', placeholder: 'default' },
    { key: 'priority', label: 'Priority', type: 'number', value: String(existingRule?.priority || 100), min: '1', max: '9999', help: 'Higher runs first' },
    { key: 'description', label: 'Description (optional)', type: 'textarea', value: existingRule?.metadata?.description || '', placeholder: 'What should this rule help you test?', wide: true },
  ];
  const specificFields = definition.fields.length > 0
    ? definition.fields.map(f => {
        if (isRedirect && f.key === 'redirectUrl') {
          return workspaceRuleFieldMarkup({ ...f, value: existingAct.redirectUrl || existingAct.to || '' });
        }
        if (isReplaceString && f.key === 'replacement') {
          return workspaceRuleFieldMarkup({ ...f, value: existingAct.replacement || '' });
        }
        if (f.key in existingAct) {
          return workspaceRuleFieldMarkup({ ...f, value: existingAct[f.key] ?? f.value });
        }
        return workspaceRuleFieldMarkup(f);
      }).join('')
    : (type === 'insert-scripts'
        ? ''
        : '<div class="rules-ws-empty-action"><span aria-hidden="true">⊘</span><span><strong>Block request:</strong> Matching requests are cancelled immediately before leaving the browser.</span></div>');

  const editBannerHtml = _editingWorkspaceRuleId
    ? '<div class="rules-redirect-editing-banner" data-testid="rules-editing-banner">' +
        '<span><strong>Editing rule:</strong> ' + escapeHtml(existingRule?.name || _editingWorkspaceRuleId) + '</span>' +
        '<button type="button" class="btn-ghost" id="rulesCancelEditBtn" data-testid="rules-cancel-edit-btn" style="padding:2px 8px;min-height:22px;font-size:11px">Cancel Edit</button>' +
      '</div>'
    : '';

  const activePresets = WORKSPACE_RULE_PRESETS[type] || null;
  const presetsTestId = isRedirect ? 'rules-redirect-presets' : 'rules-' + type + '-presets';
  const presetsHtml = activePresets && !_editingWorkspaceRuleId
    ? '<div class="rules-redirect-presets" data-testid="' + presetsTestId + '">' +
        '<span class="rules-redirect-presets-label">Presets:</span>' +
        activePresets.map(p =>
          '<button type="button" class="rules-redirect-preset-pill" data-rule-preset="' + p.id + '" data-testid="rules-preset-' + p.id + '">' + escapeHtml(p.label) + '</button>'
        ).join('') +
      '</div>'
    : '';

  const redirectModeVal = existingAct.redirectMode || 'url';
  const preserveQueryChecked = existingAct.preserveQueryParams === true ? ' checked' : '';
  const bypassCorsChecked = existingAct.bypassCors === true ? ' checked' : '';
  const redirectExtraHtml = isRedirect
    ? '<span class="rules-redirect-options">' +
        '<span class="rules-mode-segmented" role="radiogroup" aria-label="Redirect mode" data-testid="workspace-rule-redirect-mode">' +
          '<label class="rules-mode-seg" title="Replace URL using pattern and $1, $2 capture groups">' +
            '<input type="radio" name="redirectMode" value="url" data-testid="workspace-rule-redirect-mode-url"' + (redirectModeVal !== 'map_remote' ? ' checked' : '') + '>' +
            '<span>Pattern ($1)</span>' +
          '</label>' +
          '<label class="rules-mode-seg" title="Swap only the origin/base path while keeping the request path">' +
            '<input type="radio" name="redirectMode" value="map_remote" data-testid="workspace-rule-redirect-mode-map"' + (redirectModeVal === 'map_remote' ? ' checked' : '') + '>' +
            '<span>Host Swap</span>' +
          '</label>' +
        '</span>' +
        '<label class="rules-redirect-toggle-pill" title="Preserve original URL query parameters on the redirected destination">' +
          '<input type="checkbox" name="preserveQueryParams" id="workspaceRule_preserveQueryParams" data-testid="workspace-rule-preserve-query"' + preserveQueryChecked + '> Preserve query' +
        '</label>' +
        '<label class="rules-redirect-toggle-pill" title="Inject Access-Control-Allow-Origin headers on the redirected destination so local/cross-origin calls succeed">' +
          '<input type="checkbox" name="bypassCors" id="workspaceRule_bypassCors" data-testid="workspace-rule-bypass-cors"' + bypassCorsChecked + '> Auto-fix CORS' +
        '</label>' +
      '</span>'
    : '';

  const existingRtypes = Array.isArray(existingSrc.requestType) ? existingSrc.requestType : [];
  const allAdvRtypes = [
    ['xmlhttprequest', 'XHR / Fetch'],
    ['script', 'Script'],
    ['stylesheet', 'CSS'],
    ['main_frame', 'Document'],
    ['sub_frame', 'Iframe'],
    ['image', 'Image'],
    ['font', 'Font'],
    ['media', 'Media'],
    ['websocket', 'WebSocket'],
    ['other', 'Other'],
  ];
  const hasDnrTargeting = DNR_TARGETING_RULE_TYPES.has(type);
  const advInitiallyOpen = !!(existingSrc.initiatorDomains || existingSrc.excludedRequestDomains || existingRtypes.length);
  const advTargetingHtml = hasDnrTargeting
    ? '<div class="rules-redirect-adv" id="rulesRedirectAdv"' + (advInitiallyOpen ? '' : ' hidden') + '>' +
        '<div class="rules-redirect-adv-body">' +
          '<div class="rules-rtype-chips" role="group" aria-label="Specific resource types">' +
            allAdvRtypes.map(([val, lbl]) =>
              '<label class="rules-rtype-chip"><input type="checkbox" name="advResourceType" value="' + val + '"' + (existingRtypes.includes(val) ? ' checked' : '') + '> <span>' + lbl + '</span></label>'
            ).join('') +
          '</div>' +
          '<label class="rules-workspace-field"><span class="label">Initiator domains (optional)</span>' +
            '<input type="text" name="initiatorDomains" id="workspaceRule_initiatorDomains" class="rules-ws-mono" placeholder="app.example.com, localhost" value="' + escapeHtml(Array.isArray(existingSrc.initiatorDomains) ? existingSrc.initiatorDomains.join(', ') : (existingSrc.initiatorDomains || '')) + '">' +
          '</label>' +
          '<label class="rules-workspace-field"><span class="label">Exclude request domains (optional)</span>' +
            '<input type="text" name="excludedRequestDomains" id="workspaceRule_excludedRequestDomains" class="rules-ws-mono" placeholder="auth.example.com" value="' + escapeHtml(Array.isArray(existingSrc.excludedRequestDomains) ? existingSrc.excludedRequestDomains.join(', ') : (existingSrc.excludedRequestDomains || '')) + '">' +
          '</label>' +
        '</div>' +
      '</div>'
    : '';

  const matchColClass = matchFields.length === 1 ? ' cols-1' : matchFields.length === 2 ? ' cols-2' : '';
  fields.innerHTML =
    editBannerHtml +
    presetsHtml +
    '<div class="rules-ws-stage">' +
      '<div class="rules-ws-stage-head">' +
        '<span class="rules-ws-stage-title">1 · When Request Matches</span>' +
        '<span style="display:inline-flex;align-items:center;gap:6px">' +
          (hasDnrTargeting ? '<button type="button" class="btn-ghost rules-ws-test-toggle" id="rulesAdvToggleBtn" data-testid="rules-adv-toggle-btn" aria-expanded="' + String(advInitiallyOpen) + '" aria-controls="rulesRedirectAdv">+ Targeting</button>' : '') +
          '<button type="button" class="btn-ghost rules-ws-test-toggle" id="rulesTestToggleBtn" data-testid="rules-test-toggle-btn" aria-expanded="false" aria-controls="rulesPatternTester">Test URL</button>' +
        '</span>' +
      '</div>' +
      '<div class="rules-workspace-match-row' + matchColClass + '">' + matchFields.map(workspaceRuleFieldMarkup).join('') + '</div>' +
      advTargetingHtml +
      '<div class="rules-pattern-tester-wrap" id="rulesPatternTester" data-testid="rules-pattern-tester" hidden>' +
        '<div class="rules-pattern-tester">' +
          '<input type="url" class="net-input" id="workspaceRuleTestUrl" data-testid="workspace-rule-test-url" placeholder="Paste sample URL to test match &amp; resolved output (e.g. https://api.example.com/v1/users?page=2)" aria-label="Test sample URL">' +
          '<button type="button" class="btn-ghost rules-ws-test-toggle" id="rulesTestUseTabBtn" data-testid="rules-test-use-tab-btn" title="Fill with the active browser tab URL">Use tab URL</button>' +
          '<span class="rules-pattern-badge" id="workspaceRuleTestResult" data-testid="workspace-rule-test-result">Enter URL to test</span>' +
        '</div>' +
        (isUrlRewrite
          ? '<div class="rules-tester-output" id="workspaceRuleTestOutput" data-testid="workspace-rule-test-output" hidden>' +
              '<span class="rules-tester-groups" id="workspaceRuleTestGroups"></span>' +
              '<span class="rules-tester-resolved" id="workspaceRuleTestResolved"></span>' +
            '</div>'
          : '') +
      '</div>' +
    '</div>' +
    '<div class="rules-ws-stage" style="margin-top:6px">' +
      '<div class="rules-ws-stage-head">' +
        '<span class="rules-ws-stage-title">2 · Then Apply Action' +
          ((isRedirect || isReplaceString) ? '<span class="rules-capture-chips" id="workspaceRedirectCaptureChips" aria-label="Insert capture group"></span>' : '') +
        '</span>' +
        redirectExtraHtml +
      '</div>' +
      '<div class="rules-workspace-field-grid">' + specificFields + '</div>' +
    '</div>' +
    '<div class="rules-ws-stage" style="margin-top:6px">' +
      '<div class="rules-ws-stage-head"><span class="rules-ws-stage-title">3 · Organize &amp; Save</span></div>' +
      '<div class="rules-workspace-details-row">' + detailFields.map(workspaceRuleFieldMarkup).join('') + '</div>' +
    '</div>';

  fields.querySelector('#workspaceRule_urlPattern')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_redirectUrl')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_replacement')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_paramName')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_paramValue')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_header')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_value')?.classList.add('rules-ws-mono');
  fields.querySelector('#workspaceRule_contentType')?.classList.add('rules-ws-mono');

  fields.querySelector('#rulesCancelEditBtn')?.addEventListener('click', () => {
    renderWorkspaceRuleForm(type, null);
  });

  const advToggleBtn = fields.querySelector('#rulesAdvToggleBtn');
  const advEl = fields.querySelector('#rulesRedirectAdv');
  const syncTargetingCount = () => {
    if (!advToggleBtn || !advEl) return;
    const checkedTypes = advEl.querySelectorAll('input[name="advResourceType"]:checked').length;
    const initVal = (advEl.querySelector('#workspaceRule_initiatorDomains')?.value || '').trim();
    const exclVal = (advEl.querySelector('#workspaceRule_excludedRequestDomains')?.value || '').trim();
    const activeCount = checkedTypes + (initVal ? 1 : 0) + (exclVal ? 1 : 0);
    advToggleBtn.textContent = activeCount ? `+ Targeting (${activeCount})` : '+ Targeting';
    advToggleBtn.classList.toggle('has-active', activeCount > 0);
    advToggleBtn.setAttribute('aria-expanded', String(!advEl.hidden));
  };
  advToggleBtn?.addEventListener('click', () => {
    if (!advEl) return;
    advEl.hidden = !advEl.hidden;
    syncTargetingCount();
  });
  advEl?.addEventListener('change', syncTargetingCount);
  advEl?.addEventListener('input', syncTargetingCount);
  syncTargetingCount();

  const getRedirectMode = () =>
    fields.querySelector('input[name="redirectMode"]:checked')?.value || 'url';

  let syncRedirectModeUI = () => {};
  if (isRedirect) {
    const destInput = fields.querySelector('#workspaceRule_redirectUrl');
    const destField = destInput?.closest('.rules-workspace-field');
    const destLabel = destField?.querySelector('label');
    const bypassCorsInput = fields.querySelector('#workspaceRule_bypassCors');
    let corsHintEl = destField?.querySelector('.rules-cors-origin-hint');
    if (destField && !corsHintEl) {
      corsHintEl = document.createElement('span');
      corsHintEl.className = 'help rules-cors-origin-hint';
      corsHintEl.hidden = true;
      destField.appendChild(corsHintEl);
    }
    syncRedirectModeUI = () => {
      const mode = getRedirectMode();
      const isMap = mode === 'map_remote';
      if (destLabel) destLabel.textContent = isMap ? 'Target host / base URL' : 'Redirect destination';
      if (destInput) {
        destInput.placeholder = isMap
          ? 'https://staging.example.com (or https://staging.example.com/api)'
          : 'http://localhost:3000/v1/$1 (or static URL)';
      }
      const chipsEl = fields.querySelector('#workspaceRedirectCaptureChips');
      if (chipsEl) chipsEl.hidden = isMap;
      if (corsHintEl) {
        const destVal = (destInput?.value || '').trim();
        const dynamicOrigin = !isMap && bypassCorsInput?.checked && /^https?:\/\/[^/]*\$[1-9]/i.test(destVal);
        corsHintEl.hidden = !dynamicOrigin;
        if (dynamicOrigin) {
          corsHintEl.textContent = 'Tip: Auto-fix CORS works best with an explicit destination host (e.g. http://localhost:3000/$1) rather than a capture group in the domain.';
        }
      }
    };
    fields.querySelectorAll('input[name="redirectMode"]').forEach(r => r.addEventListener('change', syncRedirectModeUI));
    destInput?.addEventListener('input', syncRedirectModeUI);
    bypassCorsInput?.addEventListener('change', syncRedirectModeUI);
    syncRedirectModeUI();
  }

  if (isUrlRewrite) {
    const patternInput = fields.querySelector('#workspaceRule_urlPattern');
    const targetInput = fields.querySelector('#workspaceRule_redirectUrl') || fields.querySelector('#workspaceRule_replacement');
    const matchSelect = fields.querySelector('#workspaceRule_matchType');
    const chipsEl = fields.querySelector('#workspaceRedirectCaptureChips');

    const syncCaptureChips = () => {
      if (!chipsEl || !patternInput) return;
      const mode = matchSelect?.value || (isReplaceString ? 'regex' : 'wildcard');
      const pat = patternInput.value || '';
      let count = 0;
      if (mode === 'wildcard') count = (pat.match(/\*/g) || []).length;
      else if (mode === 'regex') count = (pat.match(/\((?!\?:)/g) || []).length;
      count = Math.min(count, 6);
      if (!count) {
        chipsEl.replaceChildren();
        return;
      }
      chipsEl.innerHTML =
        '<span style="font-size:10.5px;font-weight:600;color:var(--muted);text-transform:none;letter-spacing:0;margin-right:2px">Reuse matched parts:</span>' +
        Array.from({ length: count }, (_, i) =>
          '<button type="button" class="rules-capture-chip" data-capture="$' + (i + 1) + '" title="Insert $' + (i + 1) + ' — inserts the ' + (i + 1) + (i === 0 ? 'st' : i === 1 ? 'nd' : i === 2 ? 'rd' : 'th') + ' matched * (or regex group) from your URL pattern">$' + (i + 1) + '</button>'
        ).join('');
    };

    chipsEl?.addEventListener('click', e => {
      const btn = e.target.closest('.rules-capture-chip');
      if (!btn || !targetInput) return;
      const token = btn.getAttribute('data-capture') || '';
      const start = targetInput.selectionStart ?? targetInput.value.length;
      const end = targetInput.selectionEnd ?? targetInput.value.length;
      targetInput.value = targetInput.value.slice(0, start) + token + targetInput.value.slice(end);
      targetInput.focus();
      targetInput.setSelectionRange(start + token.length, start + token.length);
      targetInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    patternInput?.addEventListener('input', syncCaptureChips);
    matchSelect?.addEventListener('change', syncCaptureChips);
    syncCaptureChips();
  }

  fields.querySelectorAll('[data-rule-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const presetId = btn.getAttribute('data-rule-preset');
      const preset = (activePresets || []).find(p => p.id === presetId);
      if (!preset) return;
      fields.querySelectorAll('[data-rule-preset]').forEach(b => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      const setVal = (sel, val) => {
        const el = fields.querySelector(sel);
        if (el && val !== undefined) el.value = val;
      };
      setVal('#workspaceRule_name', preset.name);
      if (preset.matchType) setVal('#workspaceRule_matchType', preset.matchType);
      setVal('#workspaceRule_urlPattern', preset.urlPattern);
      if (isRedirect) {
        const targetMode = preset.redirectMode || 'url';
        const radio = fields.querySelector(`input[name="redirectMode"][value="${targetMode}"]`);
        if (radio) radio.checked = true;
        setVal('#workspaceRule_redirectUrl', preset.redirectUrl);
        const pq = fields.querySelector('#workspaceRule_preserveQueryParams');
        const bc = fields.querySelector('#workspaceRule_bypassCors');
        if (pq) pq.checked = !!preset.preserveQueryParams;
        if (bc) bc.checked = !!preset.bypassCors;
        syncRedirectModeUI();
      } else if (isReplaceString) {
        setVal('#workspaceRule_replacement', preset.replacement);
      } else if (isQueryParam) {
        setVal('#workspaceRule_queryMode', preset.queryMode);
        setVal('#workspaceRule_paramName', preset.paramName);
        setVal('#workspaceRule_paramValue', preset.paramValue);
        fields.querySelector('#workspaceRule_queryMode')?.dispatchEvent(new Event('change'));
      } else if (type === 'modify-request-body') {
        setVal('#workspaceRule_body', preset.body);
      } else if (type === 'modify-api-response') {
        setVal('#workspaceRule_responseStatus', preset.responseStatus);
        setVal('#workspaceRule_contentType', preset.contentType);
        setVal('#workspaceRule_responseBody', preset.responseBody);
        const sl = fields.querySelector('#workspaceRule_serveLocally');
        if (sl) sl.checked = !!preset.serveLocally;
      } else if (type === 'modify-header') {
        setVal('#workspaceRule_header', preset.header);
        setVal('#workspaceRule_op', preset.op);
        setVal('#workspaceRule_target', preset.target);
        setVal('#workspaceRule_value', preset.value);
        fields.querySelector('#workspaceRule_op')?.dispatchEvent(new Event('change'));
      } else if (type === 'user-agent') {
        setVal('#workspaceRule_userAgentMode', preset.userAgentMode);
        fields.querySelector('#workspaceRule_userAgentMode')?.dispatchEvent(new Event('change'));
        setVal('#workspaceRule_userAgentPreset', preset.userAgentPreset);
        fields.querySelector('#workspaceRule_userAgentPreset')?.dispatchEvent(new Event('change'));
      } else if (type === 'insert-scripts') {
        fields._setWorkspaceScripts?.(preset.scripts);
      } else if (type === 'delay-request') {
        setVal('#workspaceRule_delayMs', preset.delayMs);
      }
      const reqSel = fields.querySelector('#workspaceRule_requestType');
      if (reqSel && preset.requestType) reqSel.value = preset.requestType.includes(',') ? 'all' : preset.requestType;
      if (hasDnrTargeting && preset.requestType?.includes(',')) {
        const wanted = preset.requestType.split(',');
        fields.querySelectorAll('input[name="advResourceType"]').forEach(chk => {
          chk.checked = wanted.includes(chk.value);
        });
      }
      fields.querySelector('#workspaceRule_matchType')?.dispatchEvent(new Event('change'));
      fields.querySelector('#workspaceRule_urlPattern')?.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  const matchSelectEl = fields.querySelector('#workspaceRule_matchType');
  const urlHelpEl = fields.querySelector('#workspaceRule_urlPattern')?.closest('.rules-workspace-field')?.querySelector('.help');
  if (matchSelectEl && urlHelpEl) {
    const MATCH_HINTS = {
      wildcard: 'Use * to match & reuse URL parts ($1 = 1st *, $2 = 2nd *).',
      contains: 'Matches any URL containing this text (e.g. /api/v1/users).',
      exact: 'Matches only this exact full URL.',
      regex: 'RE2 regular expression — (...) groups become $1, $2 in destination.',
    };
    const updateMatchHint = () => {
      urlHelpEl.textContent = MATCH_HINTS[matchSelectEl.value] || MATCH_HINTS.wildcard;
    };
    matchSelectEl.addEventListener('change', updateMatchHint);
    updateMatchHint();
  }

  if (type === 'modify-header') {
    const opSelect = fields.querySelector('#workspaceRule_op');
    const valInput = fields.querySelector('#workspaceRule_value');
    const valField = valInput?.closest('.rules-workspace-field');
    if (opSelect && valInput && valField) {
      const syncHeaderVal = () => {
        const isRemove = opSelect.value === 'remove';
        valField.hidden = isRemove;
        valInput.disabled = isRemove;
      };
      opSelect.addEventListener('change', syncHeaderVal);
      syncHeaderVal();
    }
  }

  if (type === 'query-param') {
    const modeSelect = fields.querySelector('#workspaceRule_queryMode');
    const valInput = fields.querySelector('#workspaceRule_paramValue');
    const valField = valInput?.closest('.rules-workspace-field');
    if (modeSelect && valInput && valField) {
      const syncParamVal = () => {
        const isRemove = modeSelect.value === 'remove';
        valField.hidden = isRemove;
        valInput.disabled = isRemove;
      };
      modeSelect.addEventListener('change', syncParamVal);
      syncParamVal();
    }
  }

  const tester = fields.querySelector('#rulesPatternTester');
  const testToggle = fields.querySelector('#rulesTestToggleBtn');
  if (tester && testToggle) {
    const patternInput = fields.querySelector('#workspaceRule_urlPattern');
    const matchSelect = fields.querySelector('#workspaceRule_matchType');
    const redirectInput = fields.querySelector('#workspaceRule_redirectUrl');
    const replacementInput = fields.querySelector('#workspaceRule_replacement');
    const preserveQueryEl = fields.querySelector('#workspaceRule_preserveQueryParams');
    const queryModeEl = fields.querySelector('#workspaceRule_queryMode');
    const paramNameEl = fields.querySelector('#workspaceRule_paramName');
    const paramValueEl = fields.querySelector('#workspaceRule_paramValue');
    const sampleInput = tester.querySelector('#workspaceRuleTestUrl');
    const useTabBtn = tester.querySelector('#rulesTestUseTabBtn');
    const badge = tester.querySelector('#workspaceRuleTestResult');
    const outputBox = tester.querySelector('#workspaceRuleTestOutput');
    const groupsEl = tester.querySelector('#workspaceRuleTestGroups');
    const resolvedEl = tester.querySelector('#workspaceRuleTestResolved');
    testToggle.addEventListener('click', () => {
      tester.hidden = !tester.hidden;
      testToggle.setAttribute('aria-expanded', String(!tester.hidden));
      if (!tester.hidden) sampleInput.focus();
    });
    const updateMatchPreview = () => {
      const sample = sampleInput.value.trim();
      const pattern = (patternInput?.value || '').trim();
      if (!sample) {
        badge.className = 'rules-pattern-badge';
        badge.textContent = 'Enter URL to test';
        if (outputBox) outputBox.hidden = true;
        return;
      }
      const mode = matchSelect ? matchSelect.value : matchType;
      if (isRedirect || isReplaceString) {
        const res = evaluateRedirectPreview(
          pattern,
          isReplaceString ? 'regex' : mode,
          ((isRedirect ? redirectInput?.value : replacementInput?.value) || '').trim(),
          isRedirect ? getRedirectMode() : 'url',
          isRedirect ? (preserveQueryEl?.checked === true) : false,
          sample
        );
        if (res.loopWarning) {
          badge.className = 'rules-pattern-badge warn';
          badge.textContent = '⚠ Redirect loop risk';
        } else {
          badge.className = 'rules-pattern-badge ' + (res.matched ? 'match' : 'nomatch');
          badge.textContent = res.matched ? '✓ Matches' : '✕ No match';
        }
        if (outputBox && groupsEl && resolvedEl) {
          outputBox.hidden = !res.matched;
          if (res.matched) {
            groupsEl.innerHTML = res.groups.map((g, idx) =>
              '<span class="rules-tester-group-tag">$' + (idx + 1) + '=' + escapeHtml(g || '""') + '</span>'
            ).join('');
            resolvedEl.textContent = res.resolvedUrl ? ('→ ' + res.resolvedUrl) : 'Enter a replacement/destination to preview output';
          }
        }
        return;
      }
      if (isQueryParam) {
        const res = evaluateQueryParamPreview(
          pattern,
          mode,
          queryModeEl?.value || 'set',
          (paramNameEl?.value || '').trim(),
          (paramValueEl?.value || '').trim(),
          sample
        );
        badge.className = 'rules-pattern-badge ' + (res.matched ? 'match' : 'nomatch');
        badge.textContent = res.matched ? '✓ Matches' : '✕ No match';
        if (outputBox && groupsEl && resolvedEl) {
          outputBox.hidden = !res.matched;
          if (res.matched) {
            groupsEl.replaceChildren();
            resolvedEl.textContent = res.resolvedUrl ? ('→ ' + res.resolvedUrl) : 'Enter a parameter name to preview output';
          }
        }
        return;
      }
      let matched = false;
      try {
        if (mode === 'contains') matched = sample.includes(pattern);
        else if (mode === 'exact') matched = sample === pattern;
        else if (mode === 'regex') matched = new RegExp(pattern).test(sample);
        else {
          const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
          matched = new RegExp('^' + escaped + '$').test(sample);
        }
      } catch (_) {
        matched = false;
      }
      badge.className = 'rules-pattern-badge ' + (matched ? 'match' : 'nomatch');
      badge.textContent = matched ? '✓ Matches' : '✕ No match';
    };
    useTabBtn?.addEventListener('click', async () => {
      try {
        const tab = await window.qakitGetTargetTab?.();
        if (tab?.url && /^https?:/.test(tab.url)) {
          sampleInput.value = tab.url;
          updateMatchPreview();
          sampleInput.focus();
        } else {
          badge.className = 'rules-pattern-badge';
          badge.textContent = 'No http(s) tab active';
        }
      } catch {
        badge.className = 'rules-pattern-badge';
        badge.textContent = 'Tab URL unavailable';
      }
    });
    patternInput?.addEventListener('input', updateMatchPreview);
    matchSelect?.addEventListener('change', updateMatchPreview);
    redirectInput?.addEventListener('input', updateMatchPreview);
    replacementInput?.addEventListener('input', updateMatchPreview);
    fields.querySelectorAll('input[name="redirectMode"]').forEach(r => r.addEventListener('change', updateMatchPreview));
    preserveQueryEl?.addEventListener('change', updateMatchPreview);
    queryModeEl?.addEventListener('change', updateMatchPreview);
    paramNameEl?.addEventListener('input', updateMatchPreview);
    paramValueEl?.addEventListener('input', updateMatchPreview);
    sampleInput.addEventListener('input', updateMatchPreview);
  }

  // Accessible inline validation: sync :user-invalid + custom RE2/URL checks with aria-invalid & aria-describedby
  const syncFieldValidity = (el, customMsg = '') => {
    if (!el || !el.dataset?.error) return;
    if (typeof el.setCustomValidity === 'function') el.setCustomValidity(customMsg);
    const errEl = fields.querySelector('#' + el.dataset.error);
    const isInvalid = Boolean(customMsg) || (typeof el.matches === 'function' && el.matches(':user-invalid'));
    el.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');
    if (errEl) {
      const msgText = customMsg || (isInvalid ? (el.validationMessage || 'This field is required.') : '');
      errEl.textContent = msgText;
      errEl.hidden = !isInvalid || !msgText;
      const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== el.dataset.error);
      if (isInvalid && msgText) ids.push(el.dataset.error);
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    }
  };
  fields._syncFieldValidity = syncFieldValidity;

  const patternFieldEl = fields.querySelector('#workspaceRule_urlPattern');
  const matchFieldEl = fields.querySelector('#workspaceRule_matchType');
  const validateRegexPattern = async () => {
    if (!patternFieldEl) return;
    const mode = definition.matchType || matchFieldEl?.value || 'wildcard';
    const val = patternFieldEl.value.trim();
    if (mode !== 'regex' || !val) {
      syncFieldValidity(patternFieldEl, '');
      return;
    }
    try {
      new RegExp(val);
    } catch {
      syncFieldValidity(patternFieldEl, 'Enter a valid regular expression.');
      return;
    }
    if (chrome.declarativeNetRequest?.isRegexSupported) {
      try {
        const re2Check = await chrome.declarativeNetRequest.isRegexSupported({ regex: val, isCaseSensitive: true });
        if (re2Check && !re2Check.isSupported) {
          syncFieldValidity(patternFieldEl, 'Not RE2-compatible: ' + (re2Check.reason || 'unsupported syntax'));
          return;
        }
      } catch {}
    }
    syncFieldValidity(patternFieldEl, '');
  };
  patternFieldEl?.addEventListener('input', validateRegexPattern);
  matchFieldEl?.addEventListener('change', validateRegexPattern);

  fields.querySelectorAll('[data-error]').forEach(el => {
    const onCheck = () => {
      if (el === patternFieldEl && (definition.matchType || matchFieldEl?.value) === 'regex') {
        validateRegexPattern();
        return;
      }
      syncFieldValidity(el, '');
    };
    el.addEventListener('blur', onCheck);
    el.addEventListener('change', onCheck);
    el.addEventListener('input', () => {
      if (el.getAttribute('aria-invalid') === 'true') onCheck();
    });
  });

  if (type === 'insert-scripts') initWorkspaceScriptEditor(fields, existingAct.scripts);

  if (type === 'user-agent') {
    const mode = fields.querySelector('#workspaceRule_userAgentMode');
    const preset = fields.querySelector('#workspaceRule_userAgentPreset');
    const agent = fields.querySelector('#workspaceRule_userAgent');
    const presetField = preset.closest('.rules-workspace-field');
    let customValue = agent.value;
    let previousMode = mode.value;
    mode.addEventListener('change', () => {
      if (previousMode === 'custom') customValue = agent.value;
      previousMode = mode.value;
      const isCustom = mode.value === 'custom';
      presetField.hidden = isCustom;
      preset.disabled = isCustom;
      preset.replaceChildren(new Option('Choose a preset', ''));
      for (const group of USER_AGENT_PRESETS[mode.value] || []) {
        const optgroup = document.createElement('optgroup');
        optgroup.label = group.group;
        group.options.forEach(([id, label]) => optgroup.appendChild(new Option(label, id)));
        preset.appendChild(optgroup);
      }
      agent.readOnly = !isCustom;
      agent.value = isCustom ? customValue : '';
    });
    preset.addEventListener('change', () => {
      const options = USER_AGENT_PRESETS[mode.value].flatMap(group => group.options);
      agent.value = options.find(([id]) => id === preset.value)?.[2] || '';
    });
    mode.dispatchEvent(new Event('change'));
  }

  const url = new URL(location.href);
  url.searchParams.set('ruleType', type);
  history.replaceState(null, '', url);
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'qakit-workspace-rule-type-changed', ruleType: type }, '*');
  }
}

async function isUserScriptsAvailable() {
  try {
    if (!chrome.userScripts) return false;
    await chrome.userScripts.getScripts();
    return true;
  } catch {
    return false;
  }
}

async function requestUserScriptsAccess() {
  if (!chrome.userScripts && chrome.permissions?.request) {
    try {
      const granted = await chrome.permissions.request({ permissions: ['userScripts'] });
      if (!granted) {
        throw new Error('Enable the User Scripts permission and the Allow User Scripts setting on the QAKit details page in chrome://extensions.');
      }
    } catch (error) {
      if (error?.message?.includes('Enable the User Scripts permission')) throw error;
      // Ignore if userScripts is already a required manifest permission
    }
  }
  if (!(await isUserScriptsAvailable())) {
    throw new Error('Turn on Allow User Scripts for QAKit in chrome://extensions, then try again.');
  }
}

async function saveWorkspaceRule(event) {
  event.preventDefault();
  const type = new URLSearchParams(location.search).get('ruleType') || 'redirect-request';
  const definition = WORKSPACE_RULE_TYPES[type];
  const form = document.getElementById('rulesWorkspaceForm');
  const message = document.getElementById('rulesWorkspaceMessage');
  const fieldsWrap = document.getElementById('rulesWorkspaceFields');
  const read = key => form.elements.namedItem(key)?.value?.trim() || '';
  const fail = (text, fieldKey = '') => {
    message.textContent = text;
    message.style.color = 'var(--warn)';
    if (fieldKey) {
      const targetEl = form.elements.namedItem(fieldKey);
      if (targetEl && typeof targetEl.focus === 'function') {
        fieldsWrap?._syncFieldValidity?.(targetEl, text);
        targetEl.focus();
      }
    }
  };
  const urlPattern = read('urlPattern');
  const matchType = definition.matchType || read('matchType') || 'wildcard';
  if (!read('name')) return fail('Enter a rule name.', 'name');
  if (!urlPattern) return fail('Enter a URL pattern.', 'urlPattern');
  if (matchType === 'regex') {
    try { new RegExp(urlPattern); } catch { return fail('Enter a valid regular expression.', 'urlPattern'); }
    if (chrome.declarativeNetRequest?.isRegexSupported) {
      try {
        const re2Check = await chrome.declarativeNetRequest.isRegexSupported({ regex: urlPattern, isCaseSensitive: true });
        if (re2Check && !re2Check.isSupported) {
          return fail('Regex is not RE2-compatible for browser rules: ' + (re2Check.reason || 'unsupported syntax'), 'urlPattern');
        }
      } catch {}
    }
  }

  const value = key => read(key);
  let action = {};
  if (type === 'redirect-request') {
    const destination = value('redirectUrl');
    const redirectMode = value('redirectMode') || 'url';
    try {
      const sampleDest = destination.replace(/\$[1-9]\d*/g, 'sample');
      const parsed = new URL(sampleDest);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('scheme');
    } catch { return fail('Enter a valid http or https redirect destination (capture groups like $1 are supported).', 'redirectUrl'); }
    action = {
      redirectUrl: destination,
      redirectMode,
      preserveQueryParams: form.elements.namedItem('preserveQueryParams')?.checked === true,
      bypassCors: form.elements.namedItem('bypassCors')?.checked === true,
    };
  } else if (type === 'replace-string') {
    const replacement = value('replacement');
    if (!replacement) return fail('Enter a replacement URL.');
    try {
      const sampleDest = replacement.replace(/\$[1-9]\d*/g, 'sample');
      const parsed = new URL(sampleDest);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('scheme');
    } catch { return fail('Enter a valid http or https replacement URL (capture groups like $1 are supported).'); }
    action = { replacement };
  } else if (type === 'query-param') {
    if (!value('paramName')) return fail('Enter a query parameter name.');
    const queryMode = value('queryMode') || 'set';
    if (queryMode === 'set' && !value('paramValue')) return fail('Enter a value for the query parameter.');
    action = { queryMode, paramName: value('paramName'), paramValue: value('paramValue') };
  } else if (type === 'modify-request-body') {
    action = { body: value('body') };
  } else if (type === 'modify-api-response') {
    const rawStatus = value('responseStatus');
    const responseStatus = rawStatus ? Number(rawStatus) : null;
    if (responseStatus !== null && (!Number.isInteger(responseStatus) || responseStatus < 200 || responseStatus > 599)) return fail('Enter a response status from 200 to 599 or leave it blank.');
    action = {
      ...(responseStatus === null ? {} : { responseStatus }),
      contentType: value('contentType') || 'application/json',
      responseBody: value('responseBody'),
      serveLocally: form.elements.namedItem('serveLocally')?.checked === true,
    };
  } else if (type === 'modify-header') {
    const header = value('header');
    const op = value('op') || 'set';
    if (!header) return fail('Enter a header name.');
    if (op !== 'remove' && !value('value')) return fail('Enter a header value or choose Remove.');
    action = { header, op, target: value('target') || 'request', value: value('value') };
  } else if (type === 'user-agent') {
    if (!value('userAgent')) return fail(value('userAgentMode') === 'custom' ? 'Enter a User-Agent value.' : 'Choose a User-Agent preset.');
    action = { userAgent: value('userAgent') };
  } else if (type === 'insert-scripts') {
    const scripts = Array.from(form.querySelectorAll('.workspace-script-block'), block => ({
      language: block.querySelector('[data-script-language]').value,
      codeSource: block.querySelector('[data-script-source]').value,
      ...(block.querySelector('[data-script-source]').value === 'url'
        ? { sourceUrl: block.querySelector('[data-script-url]').value.trim() }
        : { code: block.querySelector('[data-script-code]').value }),
      runAt: block.querySelector('[data-script-timing]').value,
    }));
    if (!scripts.length) return fail('Add a script block before saving.');
    for (const script of scripts) {
      if (script.codeSource === 'url') {
        try {
          if (!script.sourceUrl) throw new Error('empty');
          const parsed = new URL(script.sourceUrl, 'https://example.invalid/');
          if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('scheme or credentials');
        } catch { return fail('Enter an HTTP(S) or relative source URL without embedded credentials.'); }
      } else {
        if (!script.code.trim()) return fail('Add code to every custom code block before saving.');
        if (/^\s*<(?:script|style)\b/i.test(script.code)) return fail('Enter code only, without script or style tags.');
      }
    }
    if (matchType !== 'wildcard' || !/^(?:\*|https?):\/\/(?:\*|\*\.[a-z0-9.-]+|[a-z0-9.-]+)\/.*$/i.test(urlPattern)) {
      return fail('Use a valid Chrome match pattern, such as *://example.com/*.');
    }
    try { await requestUserScriptsAccess(); } catch (error) { return fail(error.message); }
    action = { scripts };
  } else if (type === 'delay-request') {
    const delayMs = Number(value('delayMs'));
    if (!Number.isInteger(delayMs) || delayMs < 1 || delayMs > 5000) return fail('Enter a delay from 1 to 5,000 milliseconds.');
    action = { delayMs };
  }

  const hasDnrTargeting = DNR_TARGETING_RULE_TYPES.has(type);
  const advRtypes = hasDnrTargeting
    ? Array.from(form.querySelectorAll('input[name="advResourceType"]:checked')).map(el => el.value)
    : [];
  const initiatorDomains = hasDnrTargeting ? value('initiatorDomains') : '';
  const excludedRequestDomains = hasDnrTargeting ? value('excludedRequestDomains') : '';

  const rule = {
    ...(_editingWorkspaceRuleId ? { id: _editingWorkspaceRuleId } : {}),
    type,
    name: value('name'),
    enabled: true,
    priority: Number(value('priority')) || 100,
    groupId: value('groupId') || 'default',
    source: {
      urlPattern,
      matchType,
      requestType: advRtypes.length ? advRtypes : (type === 'insert-scripts' ? 'all' : value('requestType') || definition.requestType),
      ...(initiatorDomains ? { initiatorDomains } : {}),
      ...(excludedRequestDomains ? { excludedRequestDomains } : {}),
    },
    action,
    metadata: { source: 'workspace-rules', description: value('description') },
  };
  const saveBtn = form.querySelector('[data-testid="rules-workspace-save-btn"]');
  if (saveBtn?.disabled) return;
  if (saveBtn) saveBtn.disabled = true;

  try {
    if (!_editingWorkspaceRuleId) {
      let existingRules = Array.from(_unifiedRulesById.values());
      try {
        const listed = await window.qakitUnifiedRulesApi.list();
        if (listed?.ok && Array.isArray(listed.rules)) existingRules = listed.rules;
      } catch {}
      const canonical = obj => JSON.stringify(
        Object.keys(obj || {}).sort().reduce((acc, k) => { acc[k] = obj[k]; return acc; }, {})
      );
      const duplicate = existingRules.find(existing =>
        existing.type === rule.type &&
        String(existing.source?.urlPattern || '') === String(rule.source.urlPattern || '') &&
        String(existing.source?.matchType || 'wildcard') === String(rule.source.matchType || 'wildcard') &&
        canonical(existing.action) === canonical(rule.action)
      );
      if (duplicate) {
        return fail('An identical rule already exists ("' + (duplicate.name || duplicate.id) + '"). Edit it below or change the pattern.');
      }
    }

    message.textContent = 'Saving rule…';
    message.style.color = 'var(--muted)';
    const result = await window.qakitUnifiedRulesApi.upsert(rule);
    if (!result?.ok) return fail(result?.error || 'Could not save this rule.');
    if (Array.isArray(result.rules)) {
      _unifiedRulesById.clear();
      result.rules.forEach(r => { if (r?.id) _unifiedRulesById.set(String(r.id), r); });
    } else if (result.rule?.id) {
      _unifiedRulesById.set(String(result.rule.id), result.rule);
    }
    const wasEditing = !!_editingWorkspaceRuleId;
    _editingWorkspaceRuleId = null;
    if (wasEditing) renderWorkspaceRuleForm(type, null);
    message.textContent = wasEditing ? 'Rule updated and enabled.' : 'Rule saved and enabled.';
    message.style.color = 'var(--accent)';
    refreshAllUnifiedRulesViews();
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

function initWorkspaceRulesUi() {
  if (!isWorkspacePanel) return;
  if (new URLSearchParams(location.search).get('panel') !== 'rules') return;
  const shell = document.getElementById('rulesWorkspaceShell');
  const form = document.getElementById('rulesWorkspaceForm');
  const mount = document.getElementById('rulesManageMount');
  const manager = document.getElementById('rulesManageSection');
  if (!shell || !form || !mount || !manager) return;
  shell.hidden = false;
  mount.appendChild(manager);
  manager.open = false;
  window.addEventListener('message', event => {
    if (event.source !== window.parent) return;
    if (event.data?.type === 'qakit-workspace-rule-type' && WORKSPACE_RULE_TYPES[event.data.ruleType]) {
      renderWorkspaceRuleForm(event.data.ruleType);
    }
  });
  form.addEventListener('submit', saveWorkspaceRule);
  document.getElementById('rulesWorkspaceResetBtn')?.addEventListener('click', () => {
    const currentType = new URLSearchParams(location.search).get('ruleType') || 'redirect-request';
    renderWorkspaceRuleForm(WORKSPACE_RULE_TYPES[currentType] ? currentType : 'redirect-request');
  });
  document.getElementById('rulesJumpBtn')?.addEventListener('click', () => {
    manager.open = true;
    mount.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const requestedType = new URLSearchParams(location.search).get('ruleType');
  const initialType = WORKSPACE_RULE_TYPES[requestedType] ? requestedType : 'redirect-request';
  renderWorkspaceRuleForm(initialType);

  chrome.storage.session?.get?.('qakitWorkspaceRuleDraft').then(res => {
    const draft = res?.qakitWorkspaceRuleDraft;
    if (!draft || !WORKSPACE_RULE_TYPES[draft.type]) return;
    chrome.storage.session?.remove?.('qakitWorkspaceRuleDraft').catch(() => {});
    const fakeExisting = {
      name: draft.type === 'redirect-request' && draft.urlPattern ? ('Redirect ' + draft.urlPattern) : undefined,
      groupId: draft.groupId || 'default',
      source: {
        urlPattern: draft.urlPattern || '',
        matchType: draft.matchType || 'wildcard',
      },
      action: draft.type === 'redirect-request'
        ? {
            redirectUrl: draft.redirectUrl || '',
            preserveQueryParams: !!draft.preserveQueryParams,
            bypassCors: !!draft.bypassCors,
          }
        : draft.type === 'modify-header'
          ? { header: draft.header || '', op: draft.op || 'set', target: draft.target || 'request', value: draft.value || '' }
          : {},
    };
    renderWorkspaceRuleForm(draft.type, fakeExisting);
    // Clear _editingWorkspaceRuleId since this is a new draft, not an existing saved rule
    _editingWorkspaceRuleId = null;
    const banner = document.querySelector('[data-testid="rules-editing-banner"]');
    if (banner) banner.remove();
  }).catch(() => {});
}

function refreshAllUnifiedRulesViews() {
  refreshUnifiedRulesPanel();
}

function unifiedRuleSearchText(rule) {
  const parts = [
    rule.name,
    rule.type,
    rule.groupId,
    rule.source?.urlPattern,
    rule.source?.matchType,
    rule.action?.header,
    rule.action?.redirectUrl,
    rule.action?.replacement,
    rule.action?.paramName,
    rule.action?.userAgent,
    rule.action?.responseBody,
    rule.metadata?.description,
  ]
    .filter(Boolean)
    .map(v => String(v).toLowerCase());
  return parts.join(' ');
}

const _unifiedRulesById = new Map();
let _editingUnifiedRuleId = null;
const RULES_PANEL_PREFS_KEY = 'qakit_rules_panel_prefs_v1';
const _rulesPanelState = {
  groupFilter: 'all',
  filteredIds: [],
  selectedIds: [],
};

function selectedRuleIdSet() {
  return new Set(_rulesPanelState.selectedIds || []);
}

function syncSelectedRulesWithCurrentRules(currentRules) {
  const valid = new Set((currentRules || []).map(r => String(r.id || '')).filter(Boolean));
  _rulesPanelState.selectedIds = (_rulesPanelState.selectedIds || []).filter(id => valid.has(id));
}

function setRuleSelected(ruleId, selected) {
  const id = String(ruleId || '');
  if (!id) return;
  const next = selectedRuleIdSet();
  if (selected) next.add(id);
  else next.delete(id);
  _rulesPanelState.selectedIds = Array.from(next);
  updateRulesSelectedCount();
}

function updateRulesSelectedCount() {
  const el = document.getElementById('rulesSelectedCount');
  const count = (_rulesPanelState.selectedIds || []).length;
  if (el) el.textContent = 'selected=' + count;
  const bulk = document.getElementById('rulesBulkBar');
  if (bulk) bulk.style.display = count > 0 ? 'flex' : 'none';
}

function setRulesComposerOpen(open) {
  const block = document.getElementById('rulesComposerBlock');
  const newBtn = document.getElementById('rulesNewBtn');
  if (block) block.style.display = open ? '' : 'none';
  if (newBtn) newBtn.textContent = open ? 'Close Composer' : '+ New Rule';
  if (open) {
    updateRulesQuickComposerUI();
    validateRulesQuickComposer(false);
  }
}

function setRulesQuickType(type) {
  const t = String(type || 'cancel-request');
  const select = document.getElementById('rulesQuickType');
  if (select) select.value = t;

  document.querySelectorAll('#rulesTypeTiles .rules-type-tile').forEach((btn) => {
    const active = btn.getAttribute('data-rules-type') === t;
    btn.style.borderColor = active ? 'var(--accent)' : 'var(--border)';
    btn.style.color = active ? 'var(--accent)' : 'var(--text)';
    btn.style.background = active ? 'color-mix(in srgb, var(--accent) 14%, var(--surface))' : 'var(--surface)';
  });

  const headerPanel = document.getElementById('rulesBuilderHeaders');
  const redirectPanel = document.getElementById('rulesBuilderRedirect');
  const blockPanel = document.getElementById('rulesBuilderBlock');
  if (headerPanel) headerPanel.style.display = t === 'modify-header' ? '' : 'none';
  if (redirectPanel) redirectPanel.style.display = t === 'redirect-request' ? '' : 'none';
  if (blockPanel) blockPanel.style.display = t === 'cancel-request' ? '' : 'none';

  updateRulesQuickComposerUI();
}

function setRulesQuickMatchType(matchType) {
  const m = String(matchType || 'wildcard');
  const type = document.getElementById('rulesQuickType')?.value || 'cancel-request';
  const matchFieldId =
    type === 'modify-header' ? 'rulesHeaderMatchType' :
    type === 'redirect-request' ? 'rulesRedirectMatchType' :
    'rulesBlockMatchType';
  const select = document.getElementById(matchFieldId);
  if (select) select.value = m;
}

function updateRulesQuickComposerUI() {
  const type = document.getElementById('rulesQuickType')?.value || 'cancel-request';
  const op = document.getElementById('rulesQuickHeaderOp')?.value || 'set';

  const hintEl = document.getElementById('rulesComposerHint');
  const headerValueWrapEl = document.getElementById('rulesQuickHeaderValueWrap');
  const createBtn = document.getElementById('rulesQuickCreateBtn');

  if (hintEl) {
    if (type === 'redirect-request') hintEl.textContent = 'Redirect matching requests to another destination URL.';
    else if (type === 'modify-header') hintEl.textContent = 'Change request/response headers for matching traffic.';
    else hintEl.textContent = 'Block matching requests during testing.';
  }

  if (headerValueWrapEl) headerValueWrapEl.style.display = (type === 'modify-header' && op !== 'remove') ? '' : 'none';

  if (createBtn) {
    if (type === 'redirect-request') createBtn.textContent = 'Save Redirect Rule';
    else if (type === 'modify-header') createBtn.textContent = 'Save Header Rule';
    else createBtn.textContent = 'Save Block Rule';
  }

  validateRulesQuickComposer(false);
}

function setRulesComposerValidation(message, isError) {
  const el = document.getElementById('rulesComposerValidation');
  if (!el) return;
  el.textContent = message || '';
  el.style.color = isError ? 'var(--warn)' : 'var(--muted)';
}

function validateRulesQuickComposer(showToast) {
  const type = document.getElementById('rulesQuickType')?.value || 'cancel-request';
  const urlPattern = (
    type === 'modify-header'
      ? document.getElementById('rulesHeaderPattern')?.value
      : type === 'redirect-request'
        ? document.getElementById('rulesRedirectPattern')?.value
        : document.getElementById('rulesBlockPattern')?.value
  ) || '';
  const urlPatternTrimmed = urlPattern.trim();
  const redirectUrl = (document.getElementById('rulesQuickRedirectUrl')?.value || '').trim();
  const header = (document.getElementById('rulesQuickHeader')?.value || '').trim();
  const op = (document.getElementById('rulesQuickHeaderOp')?.value || 'set').trim();
  const value = (document.getElementById('rulesQuickHeaderValue')?.value || '').trim();

  if (!urlPatternTrimmed) {
    const msg = 'Add a URL pattern to match requests.';
    setRulesComposerValidation(msg, true);
    if (showToast) showLsToast('Enter a URL pattern', true);
    return { ok: false, message: msg };
  }

  if (type === 'redirect-request' && !redirectUrl) {
    const msg = 'Enter the destination URL for redirect.';
    setRulesComposerValidation(msg, true);
    if (showToast) showLsToast('Enter a redirect URL', true);
    return { ok: false, message: msg };
  }

  if (type === 'modify-header' && !header) {
    const msg = 'Enter a header name for this rule.';
    setRulesComposerValidation(msg, true);
    if (showToast) showLsToast('Enter a header name', true);
    return { ok: false, message: msg };
  }

  if (type === 'modify-header' && op !== 'remove' && !value) {
    const msg = 'Enter a header value or switch operation to remove.';
    setRulesComposerValidation(msg, true);
    if (showToast) showLsToast('Enter a header value', true);
    return { ok: false, message: msg };
  }

  const okMsg =
    type === 'redirect-request'
      ? 'Ready to create redirect rule.'
      : type === 'modify-header'
        ? 'Ready to create header rule.'
        : 'Ready to create block rule.';
  setRulesComposerValidation(okMsg, false);
  return { ok: true, message: okMsg };
}

function applyRulesQuickTemplate(templateId) {
  const id = String(templateId || '');
  const headerPatternEl = document.getElementById('rulesHeaderPattern');
  const redirectPatternEl = document.getElementById('rulesRedirectPattern');
  const blockPatternEl = document.getElementById('rulesBlockPattern');
  const redirectEl = document.getElementById('rulesQuickRedirectUrl');
  const headerEl = document.getElementById('rulesQuickHeader');
  const headerOpEl = document.getElementById('rulesQuickHeaderOp');
  const headerTargetEl = document.getElementById('rulesQuickTarget');
  const headerValueEl = document.getElementById('rulesQuickHeaderValue');
  const headerMatchEl = document.getElementById('rulesHeaderMatchType');
  const redirectMatchEl = document.getElementById('rulesRedirectMatchType');
  const blockMatchEl = document.getElementById('rulesBlockMatchType');

  if (id === 'block-tracking') {
    setRulesQuickType('cancel-request');
    if (blockPatternEl) blockPatternEl.value = '*://*.doubleclick.net/*';
    if (blockMatchEl) blockMatchEl.value = 'wildcard';
  } else if (id === 'block-thirdparty') {
    setRulesQuickType('cancel-request');
    if (blockPatternEl) blockPatternEl.value = '*://cdn.thirdparty.com/*';
    if (blockMatchEl) blockMatchEl.value = 'wildcard';
  } else if (id === 'redirect-local') {
    setRulesQuickType('redirect-request');
    if (redirectPatternEl) redirectPatternEl.value = '*://api.example.com/*';
    if (redirectMatchEl) redirectMatchEl.value = 'wildcard';
    if (redirectEl) redirectEl.value = 'http://localhost:3000';
  } else if (id === 'redirect-staging') {
    setRulesQuickType('redirect-request');
    if (redirectPatternEl) redirectPatternEl.value = '*://api.example.com/*';
    if (redirectMatchEl) redirectMatchEl.value = 'wildcard';
    if (redirectEl) redirectEl.value = 'https://staging-api.example.com';
  } else if (id === 'header-auth') {
    setRulesQuickType('modify-header');
    if (headerPatternEl) headerPatternEl.value = '*://api.example.com/*';
    if (headerMatchEl) headerMatchEl.value = 'wildcard';
    if (headerEl) headerEl.value = 'Authorization';
    if (headerOpEl) headerOpEl.value = 'set';
    if (headerTargetEl) headerTargetEl.value = 'request';
    if (headerValueEl) headerValueEl.value = 'Bearer test-token';
  } else if (id === 'header-remove-csp') {
    setRulesQuickType('modify-header');
    if (headerPatternEl) headerPatternEl.value = '*://*/*';
    if (headerMatchEl) headerMatchEl.value = 'wildcard';
    if (headerEl) headerEl.value = 'Content-Security-Policy';
    if (headerOpEl) headerOpEl.value = 'remove';
    if (headerTargetEl) headerTargetEl.value = 'response';
    if (headerValueEl) headerValueEl.value = '';
  }

  updateRulesQuickComposerUI();
}

function bindRulesPanelDelegatedActions() {
  if (window.__qakitRulesDelegatedBound) return;
  window.__qakitRulesDelegatedBound = true;

  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!target || !(target instanceof Element)) return;

    const launchTile = target.closest('#panel-rules .rules-launch-tile');
    if (launchTile) {
      e.preventDefault();
      const id = launchTile.id;
      setRulesComposerOpen(true);
      if (id === 'rulesQuickLaunchHeaderBtn') setRulesQuickType('modify-header');
      else if (id === 'rulesQuickLaunchRedirectBtn') setRulesQuickType('redirect-request');
      else setRulesQuickType('cancel-request');
      return;
    }

    const typeTile = target.closest('#panel-rules .rules-type-tile');
    if (typeTile) {
      e.preventDefault();
      const type = typeTile.getAttribute('data-rules-type') || 'cancel-request';
      setRulesQuickType(type);
      return;
    }

    const matchChip = target.closest('#panel-rules .rules-match-chip');
    if (matchChip) {
      e.preventDefault();
      const matchType = matchChip.getAttribute('data-rules-match') || 'wildcard';
      setRulesQuickMatchType(matchType);
      return;
    }

    const templateBtn = target.closest('#panel-rules .rules-template-btn');
    if (templateBtn) {
      e.preventDefault();
      const templateId = templateBtn.getAttribute('data-rules-template') || '';
      applyRulesQuickTemplate(templateId);
    }
  });
}

function describeUnifiedRule(rule) {
  const r = rule || {};
  const src = r.source || {};
  const action = r.action || {};
  const pattern = String(src.urlPattern || '*');
  if (r.type === 'cancel-request') {
    return 'Block requests matching ' + pattern;
  }
  if (r.type === 'redirect-request') {
    const to = String(action.redirectUrl || action.to || '(missing target)');
    return 'Redirect ' + pattern + ' to ' + to;
  }
  if (r.type === 'modify-header') {
    const op = String(action.op || 'set');
    const header = String(action.header || 'header');
    const target = String(action.target || 'request');
    if (op === 'remove') return 'Remove ' + header + ' on ' + target + ' for ' + pattern;
    return (op === 'add' ? 'Add ' : 'Set ') + header + ' on ' + target + ' for ' + pattern;
  }
  if (r.type === 'replace-string') return 'Replace URL text in ' + pattern;
  if (r.type === 'query-param') return (action.queryMode === 'remove' ? 'Remove' : 'Set') + ' query parameter ' + (action.paramName || '') + ' on ' + pattern;
  if (r.type === 'modify-request-body') return 'Override request body for ' + pattern;
  if (r.type === 'modify-api-response') return 'Replace API response for ' + pattern;
  if (r.type === 'user-agent') return 'Set User-Agent for ' + pattern;
  if (r.type === 'insert-scripts') return 'Insert page scripts on ' + pattern;
  if (r.type === 'delay-request') return 'Delay ' + pattern + ' by ' + (action.delayMs || 0) + ' ms';
  return String(r.name || 'Custom rule');
}

async function loadRulesPanelPrefs() {
  try {
    const s = await chrome.storage.local.get(RULES_PANEL_PREFS_KEY);
    const prefs = s?.[RULES_PANEL_PREFS_KEY] || {};
    _rulesPanelState.groupFilter = String(prefs.groupFilter || 'all');

    const filterTextEl = document.getElementById('rulesFilterText');
    const filterTypeEl = document.getElementById('rulesFilterType');
    const sortEl = document.getElementById('rulesSortBy');
    if (filterTextEl && typeof prefs.filterText === 'string') filterTextEl.value = prefs.filterText;
    if (filterTypeEl && typeof prefs.filterType === 'string') filterTypeEl.value = prefs.filterType;
    if (sortEl && typeof prefs.sortBy === 'string') sortEl.value = prefs.sortBy;
  } catch {}
}

function persistRulesPanelPrefs() {
  const filterTextEl = document.getElementById('rulesFilterText');
  const filterTypeEl = document.getElementById('rulesFilterType');
  const sortEl = document.getElementById('rulesSortBy');
  const prefs = {
    groupFilter: _rulesPanelState.groupFilter || 'all',
    filterText: filterTextEl?.value || '',
    filterType: filterTypeEl?.value || 'all',
    sortBy: sortEl?.value || 'priority-asc',
  };
  chrome.storage.local.set({ [RULES_PANEL_PREFS_KEY]: prefs }).catch(() => {});
}

function renderRulesGroupChips(rules, groupStates) {
  const chipsEl = document.getElementById('rulesGroupChips');
  if (!chipsEl) return;

  const counts = new Map();
  (rules || []).forEach((r) => {
    const gid = String(r.groupId || 'default');
    counts.set(gid, (counts.get(gid) || 0) + 1);
  });
  const allCount = (rules || []).length;
  const groups = Array.from(counts.keys()).sort((a, b) => a.localeCompare(b));

  const allActive = _rulesPanelState.groupFilter === 'all';
  let html =
    '<button class="btn-ghost rules-group-chip" data-group="all" style="padding:2px 7px;font-size:8px;' +
    (allActive ? 'border-color:var(--accent);color:var(--accent);' : '') +
    '">all (' + allCount + ')</button>';

  html += groups.map((gid) => {
    const active = _rulesPanelState.groupFilter === gid;
    const enabled = (groupStates || {})[gid] !== false;
    return (
      '<button class="btn-ghost rules-group-chip" data-group="' + escapeHtml(gid) + '" style="padding:2px 7px;font-size:8px;' +
      (active ? 'border-color:var(--accent);color:var(--accent);' : '') +
      '">' + escapeHtml(gid) + ' (' + counts.get(gid) + ') ' + (enabled ? 'on' : 'off') + '</button>'
    );
  }).join('');

  chipsEl.innerHTML = html;
  chipsEl.querySelectorAll('.rules-group-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      _rulesPanelState.groupFilter = btn.getAttribute('data-group') || 'all';
      persistRulesPanelPrefs();
      refreshUnifiedRulesPanel();
    });
  });
}

async function bulkToggleRuleIds(ids, enabled, label) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) {
    showLsToast('No rules to update', true);
    return;
  }

  let okCount = 0;
  for (const id of list) {
    const out = await window.qakitUnifiedRulesApi.toggle(id, !!enabled);
    if (out?.ok) okCount++;
  }
  showLsToast((label || 'Updated') + ' ' + okCount + ' / ' + list.length + ' rule(s)');
  refreshAllUnifiedRulesViews();
}

async function bulkDeleteRuleIds(ids, label) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) {
    showLsToast('No rules to delete', true);
    return;
  }
  const confirmed = typeof window.confirmEnvAction === 'function'
    ? await window.confirmEnvAction({ title: 'Delete Rules', message: 'Delete ' + list.length + ' rule(s)?', confirmLabel: 'Delete' })
    : confirm('Delete ' + list.length + ' rule(s)?');
  if (!confirmed) return;

  let okCount = 0;
  for (const id of list) {
    const out = await window.qakitUnifiedRulesApi.remove(id);
    if (out?.ok) okCount++;
  }
  showLsToast((label || 'Deleted') + ' ' + okCount + ' / ' + list.length + ' rule(s)');
  _rulesPanelState.selectedIds = (_rulesPanelState.selectedIds || []).filter(id => !list.includes(id));
  updateRulesSelectedCount();
  refreshAllUnifiedRulesViews();
}

function updateRulesEditTypeUI() {
  const type = document.getElementById('rulesEditType')?.value || 'cancel-request';
  const headerBlock = document.getElementById('rulesEditHeaderBlock');
  const redirectBlock = document.getElementById('rulesEditRedirectBlock');
  const actionJsonBlock = document.getElementById('rulesEditActionJsonBlock');
  const valueRow = document.getElementById('rulesEditValueRow');
  const op = document.getElementById('rulesEditHeaderOp')?.value || 'set';
  if (headerBlock) headerBlock.style.display = type === 'modify-header' ? '' : 'none';
  if (redirectBlock) redirectBlock.style.display = type === 'redirect-request' ? '' : 'none';
  if (actionJsonBlock) actionJsonBlock.style.display = ['modify-header', 'redirect-request', 'cancel-request'].includes(type) ? 'none' : '';
  if (valueRow) valueRow.style.display = (type === 'modify-header' && op !== 'remove') ? '' : 'none';
}

function closeRulesEditModal() {
  const modal = document.getElementById('rulesEditModal');
  if (modal) modal.style.display = 'none';
  _editingUnifiedRuleId = null;
}

function openRulesEditModal(ruleId) {
  const rule = _unifiedRulesById.get(String(ruleId));
  if (!rule) {
    showLsToast('Rule not found in cache', true);
    return;
  }

  _editingUnifiedRuleId = String(rule.id || '');
  const modal = document.getElementById('rulesEditModal');
  const setVal = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value == null ? '' : String(value);
  };

  setVal('rulesEditName', rule.name || '');
  setVal('rulesEditType', rule.type || 'cancel-request');
  setVal('rulesEditPriority', Number.isFinite(rule.priority) ? rule.priority : 100);
  setVal('rulesEditGroup', rule.groupId || 'default');
  setVal('rulesEditPattern', rule.source?.urlPattern || '*');
  setVal('rulesEditMatchType', rule.source?.matchType || 'wildcard');
  setVal('rulesEditReqType', rule.source?.requestType || 'all');

  setVal('rulesEditHeader', rule.action?.header || '');
  setVal('rulesEditHeaderOp', rule.action?.op || 'set');
  setVal('rulesEditTarget', rule.action?.target || 'request');
  setVal('rulesEditValue', rule.action?.value || '');
  setVal('rulesEditRedirectUrl', rule.action?.redirectUrl || rule.action?.to || '');
  setVal('rulesEditActionJson', JSON.stringify(rule.action || {}, null, 2));

  updateRulesEditTypeUI();
  if (modal) modal.style.display = 'flex';
}

async function saveRulesEditModal() {
  if (!_editingUnifiedRuleId) return;
  const existing = _unifiedRulesById.get(_editingUnifiedRuleId);
  if (!existing) {
    showLsToast('Rule no longer exists', true);
    return;
  }

  const type = (document.getElementById('rulesEditType')?.value || 'cancel-request').trim();
  const name = (document.getElementById('rulesEditName')?.value || '').trim();
  const groupId = (document.getElementById('rulesEditGroup')?.value || '').trim() || 'default';
  const urlPattern = (document.getElementById('rulesEditPattern')?.value || '').trim();
  const matchType = (document.getElementById('rulesEditMatchType')?.value || 'wildcard').trim();
  const requestType = (document.getElementById('rulesEditReqType')?.value || 'all').trim();
  const priorityRaw = Number.parseInt(document.getElementById('rulesEditPriority')?.value || '100', 10);
  const priority = Number.isFinite(priorityRaw) ? priorityRaw : 100;

  if (!name) {
    showLsToast('Rule name is required', true);
    return;
  }
  if (!urlPattern) {
    showLsToast('URL pattern is required', true);
    return;
  }

  let action = {};
  if (type === 'redirect-request') {
    const redirectUrl = (document.getElementById('rulesEditRedirectUrl')?.value || '').trim();
    if (!redirectUrl) {
      showLsToast('Redirect URL is required', true);
      return;
    }
    action = { redirectUrl };
  } else if (type === 'modify-header') {
    const header = (document.getElementById('rulesEditHeader')?.value || '').trim();
    const op = (document.getElementById('rulesEditHeaderOp')?.value || 'set').trim();
    const target = (document.getElementById('rulesEditTarget')?.value || 'request').trim();
    const value = (document.getElementById('rulesEditValue')?.value || '').trim();
    if (!header) {
      showLsToast('Header name is required', true);
      return;
    }
    if (op !== 'remove' && !value) {
      showLsToast('Header value is required for set/add', true);
      return;
    }
    action = {
      header,
      op,
      target,
      ...(op !== 'remove' ? { value } : {}),
    };
  } else if (!['cancel-request', 'redirect-request'].includes(type)) {
    try {
      action = JSON.parse(document.getElementById('rulesEditActionJson')?.value || '{}');
      if (!action || typeof action !== 'object' || Array.isArray(action)) throw new Error('Action must be an object');
    } catch (error) {
      showLsToast('Enter valid action JSON: ' + error.message, true);
      return;
    }
  }

  const rule = {
    id: existing.id,
    type,
    name,
    enabled: existing.enabled !== false,
    priority,
    groupId,
    source: {
      urlPattern,
      matchType,
      requestType,
    },
    action,
    metadata: {
      ...(existing.metadata || {}),
      updatedBy: 'rules-panel-edit',
    },
    createdAt: existing.createdAt,
  };

  const out = await window.qakitUnifiedRulesApi.upsert(rule);
  if (!out?.ok) {
    showLsToast('Save failed: ' + (out?.error || 'unknown'), true);
    return;
  }
  showLsToast('Rule saved ✓');
  closeRulesEditModal();
  refreshAllUnifiedRulesViews();
}

async function refreshUnifiedRulesPanel() {
  const statusEl = document.getElementById('rulesStatus');
  const listEl = document.getElementById('rulesList');
  const pauseBtn = document.getElementById('rulesPauseBtn');
  const textFilterEl = document.getElementById('rulesFilterText');
  const typeFilterEl = document.getElementById('rulesFilterType');
  const sortEl = document.getElementById('rulesSortBy');
  if (!statusEl || !listEl || !window.qakitUnifiedRulesApi) return;

  statusEl.textContent = 'Loading unified rules...';
  try {
    const res = await window.qakitUnifiedRulesApi.list();
    if (!res?.ok) {
      statusEl.textContent = 'Failed to load rules: ' + (res?.error || 'unknown');
      return;
    }

    const rules = Array.isArray(res.rules) ? res.rules : [];
    _unifiedRulesById.clear();
    rules.forEach(rule => {
      if (rule.id) _unifiedRulesById.set(String(rule.id), rule);
    });
    const info = res.info || {};
    const paused = !!info.paused;
    const groupStates = info.groupStates || {};
    if (pauseBtn) pauseBtn.textContent = paused ? '▶ Resume All' : '⏸ Pause All';
    const manageBadge = document.getElementById('rulesManageCountBadge');
    const headerBadge = document.getElementById('rulesHeaderCountBadge');
    if (manageBadge) manageBadge.textContent = String(rules.length);
    if (headerBadge) headerBadge.textContent = String(rules.length);

    const q = (textFilterEl?.value || '').trim().toLowerCase();
    const typeFilter = typeFilterEl?.value || 'all';
    const sortMode = sortEl?.value || 'priority-asc';
    const groupFilter = _rulesPanelState.groupFilter || 'all';

    renderRulesGroupChips(rules, groupStates);

    let filtered = rules.slice();
    if (typeFilter !== 'all') filtered = filtered.filter(r => r.type === typeFilter);
    if (groupFilter !== 'all') filtered = filtered.filter(r => String(r.groupId || 'default') === groupFilter);
    if (q) filtered = filtered.filter(r => unifiedRuleSearchText(r).includes(q));

    if (sortMode === 'priority-desc') {
      filtered.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    } else if (sortMode === 'name-asc') {
      filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    } else if (sortMode === 'name-desc') {
      filtered.sort((a, b) => String(b.name || '').localeCompare(String(a.name || '')));
    } else {
      filtered.sort((a, b) => (a.priority || 0) - (b.priority || 0));
    }

    statusEl.textContent =
      rules.length + ' rules · ' + filtered.length + ' shown · group ' + groupFilter +
      (paused ? ' · rule set paused' : '');

    _rulesPanelState.filteredIds = filtered
      .map(r => String(r.id || ''))
      .filter(Boolean);

    const selectedIds = selectedRuleIdSet();

    if (filtered.length === 0) {
      listEl.innerHTML = '<div style="padding:8px 10px;font-size:9px;color:var(--muted)">No matching rules</div>';
      return;
    }

    listEl.innerHTML = filtered.map((r) => {
      const id = escapeHtml(String(r.id || ''));
      const name = escapeHtml(String(r.name || 'Untitled Rule'));
      const type = escapeHtml(String(r.type || 'custom'));
      const typeLabel = escapeHtml(WORKSPACE_RULE_TYPES[r.type]?.title || String(r.type || 'custom'));
      const group = escapeHtml(String(r.groupId || 'default'));
      const pattern = escapeHtml(String(r.source?.urlPattern || '*'));
      const summary = escapeHtml(describeUnifiedRule(r));
      const enabled = r.enabled !== false;
      const groupEnabled = groupStates[String(r.groupId || 'default')] !== false;
      const effective = enabled && groupEnabled && !paused;
      const hitCount = Number(r.metadata?.diagnostics?.hitCount || 0);
      const priority = Number.isFinite(r.priority) ? r.priority : 100;
      const selected = selectedIds.has(String(r.id || ''));
      if (isWorkspacePanel) {
        const statusLabel = effective ? 'Active' : (!enabled ? 'Disabled' : (paused ? 'Paused' : 'Group off'));
        const statusClass = effective ? 'status-on' : (enabled ? 'status-paused' : '');
        return (
          '<div class="rules-ws-card' + (enabled ? '' : ' is-disabled') + '" data-testid="rules-list-item">' +
            '<div class="rules-ws-card-left">' +
              '<input type="checkbox" class="rules-select" data-testid="rules-select" data-rule-id="' + id + '" ' + (selected ? 'checked' : '') + ' title="Select rule" />' +
              '<div class="rules-ws-card-body">' +
                '<div class="rules-ws-card-top">' +
                  '<span class="rules-ws-card-name">' + name + '</span>' +
                  '<span class="rules-ws-pill ' + statusClass + '">' + statusLabel + '</span>' +
                  '<span class="rules-ws-pill">' + typeLabel + '</span>' +
                  '<span class="rules-ws-pill">Group: ' + group + '</span>' +
                  '<span class="rules-ws-pill">P' + priority + '</span>' +
                  '<span class="rules-ws-pill' + (hitCount > 0 ? ' hits-active' : '') + '">' + hitCount + (hitCount === 1 ? ' hit' : ' hits') + '</span>' +
                '</div>' +
                '<div class="rules-ws-card-summary">' + summary + '</div>' +
                '<div><code class="rules-ws-card-pattern" title="' + pattern + '">' + pattern + '</code></div>' +
              '</div>' +
            '</div>' +
            '<div class="rules-ws-card-actions">' +
              '<button class="btn-ghost rules-toggle" data-testid="rules-toggle" data-rule-id="' + id + '" data-enabled="' + (enabled ? '1' : '0') + '">' + (enabled ? 'Disable' : 'Enable') + '</button>' +
              '<button class="btn-ghost rules-edit" data-testid="rules-edit" data-rule-id="' + id + '">Edit</button>' +
              '<button class="btn-ghost rules-clone" data-testid="rules-clone" data-rule-id="' + id + '">Duplicate</button>' +
              '<button class="btn-ghost rules-delete" data-testid="rules-delete" data-rule-id="' + id + '" style="color:var(--warn)">Delete</button>' +
            '</div>' +
          '</div>'
        );
      }
      return (
        '<div data-testid="rules-list-item" style="padding:8px 10px;border-bottom:1px solid var(--border)">' +
          '<div style="display:flex;align-items:center;gap:6px">' +
            '<input type="checkbox" class="rules-select" data-testid="rules-select" data-rule-id="' + id + '" ' + (selected ? 'checked' : '') + ' title="Select rule" />' +
            '<span style="font-size:9.5px;font-weight:700;color:var(--text);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + summary + '</span>' +
            '<button class="btn-ghost rules-toggle" data-testid="rules-toggle" data-rule-id="' + id + '" data-enabled="' + (enabled ? '1' : '0') + '" style="padding:2px 7px;font-size:8.5px">' + (enabled ? 'Disable' : 'Enable') + '</button>' +
            '<button class="btn-ghost rules-edit" data-testid="rules-edit" data-rule-id="' + id + '" style="padding:2px 7px;font-size:8.5px">Edit</button>' +
            '<button class="btn-ghost rules-clone" data-testid="rules-clone" data-rule-id="' + id + '" style="padding:2px 7px;font-size:8.5px">Duplicate</button>' +
            '<button class="btn-ghost rules-delete" data-testid="rules-delete" data-rule-id="' + id + '" style="padding:2px 7px;font-size:8.5px;color:var(--warn)">Delete</button>' +
          '</div>' +
          '<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:4px;font-size:8px;color:var(--muted)">' +
            '<span>name=' + name + '</span>' +
            '<span>type=' + type + '</span>' +
            '<span>group=' + group + '</span>' +
            '<span>priority=' + priority + '</span>' +
            '<span>effective=' + (effective ? 'on' : 'off') + '</span>' +
            '<span>hits=' + hitCount + '</span>' +
          '</div>' +
          '<div style="margin-top:3px;font-size:8px;color:var(--muted);font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + pattern + '</div>' +
        '</div>'
      );
    }).join('');

    listEl.querySelectorAll('.rules-toggle').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-rule-id');
        const enabled = btn.getAttribute('data-enabled') === '1';
        const out = await window.qakitUnifiedRulesApi.toggle(id, !enabled);
        if (!out?.ok) {
          showLsToast('Toggle failed: ' + (out?.error || 'unknown'), true);
          return;
        }
        showLsToast('Rule updated ✓');
        refreshAllUnifiedRulesViews();
      });
    });

    listEl.querySelectorAll('.rules-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-rule-id');
        if (!id) return;
        const confirmed = typeof window.confirmEnvAction === 'function'
          ? await window.confirmEnvAction({ title: 'Delete Rule', message: 'Delete this unified rule?', confirmLabel: 'Delete' })
          : confirm('Delete this unified rule?');
        if (!confirmed) return;
        const out = await window.qakitUnifiedRulesApi.remove(id);
        if (!out?.ok) {
          showLsToast('Delete failed: ' + (out?.error || 'unknown'), true);
          return;
        }
        showLsToast('Rule deleted ✓');
        refreshAllUnifiedRulesViews();
      });
    });

    listEl.querySelectorAll('.rules-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-rule-id');
        if (!id) return;
        const rule = _unifiedRulesById.get(String(id));
        if (isWorkspacePanel && WORKSPACE_RULE_TYPES[rule?.type]) {
          renderWorkspaceRuleForm(rule.type, rule);
          document.getElementById('rulesWorkspaceForm')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        openRulesEditModal(id);
      });
    });

    listEl.querySelectorAll('.rules-select').forEach(chk => {
      chk.addEventListener('change', () => {
        const id = chk.getAttribute('data-rule-id');
        if (!id) return;
        setRuleSelected(id, !!chk.checked);
      });
    });

    listEl.querySelectorAll('.rules-clone').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-rule-id');
        if (!id) return;
        const out = await cloneUnifiedRule(id);
        if (!out?.ok) {
          showLsToast('Duplicate failed: ' + (out?.error || 'unknown'), true);
          return;
        }
        showLsToast('Rule duplicated ✓');
        refreshAllUnifiedRulesViews();
      });
    });
  } catch (e) {
    statusEl.textContent = 'Unified rules error: ' + e.message;
  }
}

async function importUnifiedRulesPackFromFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const pack = JSON.parse(text);
    const preview = await window.qakitUnifiedRulesApi.dryRunImport(pack, 'merge');
    if (!preview?.ok) {
      showLsToast('Import preview failed: ' + (preview?.error || 'invalid pack'), true);
      return;
    }

    const s = preview.summary || {};
    const ok = confirm(
      'Import rules pack?\n\n' +
      'Current: ' + (s.currentCount || 0) + '\n' +
      'Incoming: ' + (s.incomingCount || 0) + '\n' +
      'New: ' + (s.newCount || 0) + '\n' +
      'Update: ' + (s.updateCount || 0) + '\n' +
      'After merge: ' + (s.nextCount || 0)
    );
    if (!ok) return;

    const imported = await window.qakitUnifiedRulesApi.importPack(pack, 'merge');
    if (!imported?.ok) {
      showLsToast('Import failed: ' + (imported?.error || 'unknown'), true);
      return;
    }
    showLsToast('Rules pack imported ✓');
    refreshAllUnifiedRulesViews();
  } catch (e) {
    showLsToast('Import parse failed: ' + e.message, true);
  }
}

async function createUnifiedQuickRule(config) {
  const cfg = config || {};
  const type = String(cfg.type || 'cancel-request');
  const matchType = String(cfg.matchType || 'wildcard');
  const urlPattern = String(cfg.urlPattern || '*');
  const groupId = String(cfg.groupId || 'default');
  const redirectUrl = String(cfg.redirectUrl || '');
  const header = String(cfg.header || '');
  const op = String(cfg.op || 'set');
  const target = String(cfg.target || 'request');
  const value = String(cfg.value || '');

  let name = 'Rule ' + urlPattern;
  let action = {};

  if (type === 'cancel-request') {
    name = 'Block ' + urlPattern;
  } else if (type === 'redirect-request') {
    name = 'Redirect ' + urlPattern;
    action = {
      redirectUrl,
      ...(cfg.preserveQueryParams ? { preserveQueryParams: true } : {}),
      ...(cfg.bypassCors ? { bypassCors: true } : {}),
    };
  } else if (type === 'modify-header') {
    name = 'Header ' + op + ' ' + header;
    action = {
      header,
      op,
      target,
      ...(op !== 'remove' ? { value } : {}),
    };
  }

  const rule = {
    type,
    name,
    enabled: true,
    priority: 200,
    groupId,
    source: {
      urlPattern,
      matchType,
      requestType: 'all',
    },
    action,
    metadata: {
      createdBy: 'unified-quick-create',
    },
  };
  return window.qakitUnifiedRulesApi.upsert(rule);
}

async function cloneUnifiedRule(ruleId) {
  const existing = _unifiedRulesById.get(String(ruleId));
  if (!existing) return { ok: false, error: 'rule not found' };

  const baseName = String(existing.name || 'Untitled Rule');
  const clone = {
    ...existing,
    id: undefined,
    name: baseName + ' (copy)',
    enabled: true,
    metadata: {
      ...(existing.metadata || {}),
      createdBy: 'rules-panel-clone',
      clonedFromId: existing.id,
    },
  };
  return window.qakitUnifiedRulesApi.upsert(clone);
}

document.addEventListener('DOMContentLoaded', async () => {
  bindRulesPanelDelegatedActions();

  const rulesRefreshBtn = document.getElementById('rulesRefreshBtn');
  const rulesPauseBtn = document.getElementById('rulesPauseBtn');
  const rulesExportBtn = document.getElementById('rulesExportBtn');
  const rulesImportBtn = document.getElementById('rulesImportBtn');
  const rulesImportFile = document.getElementById('rulesImportFile');
  const rulesFilterText = document.getElementById('rulesFilterText');
  const rulesFilterType = document.getElementById('rulesFilterType');
  const rulesSortBy = document.getElementById('rulesSortBy');
  const rulesQuickType = document.getElementById('rulesQuickType');
  const rulesHeaderPattern = document.getElementById('rulesHeaderPattern');
  const rulesHeaderMatchType = document.getElementById('rulesHeaderMatchType');
  const rulesHeaderGroupId = document.getElementById('rulesHeaderGroupId');
  const rulesRedirectPattern = document.getElementById('rulesRedirectPattern');
  const rulesRedirectMatchType = document.getElementById('rulesRedirectMatchType');
  const rulesRedirectGroupId = document.getElementById('rulesRedirectGroupId');
  const rulesBlockPattern = document.getElementById('rulesBlockPattern');
  const rulesBlockMatchType = document.getElementById('rulesBlockMatchType');
  const rulesBlockGroupId = document.getElementById('rulesBlockGroupId');
  const rulesQuickRedirectUrl = document.getElementById('rulesQuickRedirectUrl');
  const rulesQuickHeader = document.getElementById('rulesQuickHeader');
  const rulesQuickHeaderOp = document.getElementById('rulesQuickHeaderOp');
  const rulesQuickHeaderValue = document.getElementById('rulesQuickHeaderValue');
  const rulesQuickTarget = document.getElementById('rulesQuickTarget');
  const rulesQuickCreateBtn = document.getElementById('rulesQuickCreateBtn');
  const rulesQuickLaunchBlockBtn = document.getElementById('rulesQuickLaunchBlockBtn');
  const rulesQuickLaunchRedirectBtn = document.getElementById('rulesQuickLaunchRedirectBtn');
  const rulesQuickLaunchHeaderBtn = document.getElementById('rulesQuickLaunchHeaderBtn');
  const rulesNewBtn = document.getElementById('rulesNewBtn');
  const rulesComposerCancelBtn = document.getElementById('rulesComposerCancelBtn');
  const rulesEnableSelectedBtn = document.getElementById('rulesEnableSelectedBtn');
  const rulesDisableSelectedBtn = document.getElementById('rulesDisableSelectedBtn');
  const rulesDeleteSelectedBtn = document.getElementById('rulesDeleteSelectedBtn');
  const rulesGroupEnableBtn = document.getElementById('rulesGroupEnableBtn');
  const rulesGroupDisableBtn = document.getElementById('rulesGroupDisableBtn');
  const rulesRedirectGroupEnableBtn = document.getElementById('rulesRedirectGroupEnableBtn');
  const rulesRedirectGroupDisableBtn = document.getElementById('rulesRedirectGroupDisableBtn');
  const rulesBlockGroupEnableBtn = document.getElementById('rulesBlockGroupEnableBtn');
  const rulesBlockGroupDisableBtn = document.getElementById('rulesBlockGroupDisableBtn');
  const rulesEditModal = document.getElementById('rulesEditModal');
  const rulesEditType = document.getElementById('rulesEditType');
  const rulesEditHeaderOp = document.getElementById('rulesEditHeaderOp');
  const rulesEditCancelBtn = document.getElementById('rulesEditCancelBtn');
  const rulesEditSaveBtn = document.getElementById('rulesEditSaveBtn');

  await loadRulesPanelPrefs();
  updateRulesSelectedCount();
  setRulesQuickType(rulesQuickType?.value || 'cancel-request');
  setRulesQuickMatchType('wildcard');
  setRulesComposerOpen(true);
  initWorkspaceRulesUi();

  if (rulesRefreshBtn) rulesRefreshBtn.addEventListener('click', refreshUnifiedRulesPanel);

  if (rulesPauseBtn) {
    rulesPauseBtn.addEventListener('click', async () => {
      const current = await window.qakitUnifiedRulesApi.list();
      if (!current?.ok) {
        showLsToast('Failed to read current state', true);
        return;
      }
      const paused = !!current?.info?.paused;
      const out = await window.qakitUnifiedRulesApi.setPaused(!paused);
      if (!out?.ok) {
        showLsToast('Pause/resume failed: ' + (out?.error || 'unknown'), true);
        return;
      }
      showLsToast(!paused ? 'Unified rules paused' : 'Unified rules resumed');
      refreshAllUnifiedRulesViews();
    });
  }

  if (rulesExportBtn) {
    rulesExportBtn.addEventListener('click', async () => {
      const out = await window.qakitUnifiedRulesApi.exportPack();
      if (!out?.ok || !out.pack) {
        showLsToast('Export failed: ' + (out?.error || 'unknown'), true);
        return;
      }
      const blob = new Blob([JSON.stringify(out.pack, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qakit-unified-rules-' + Date.now() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showLsToast('Rules pack exported ✓');
    });
  }

  if (rulesImportBtn && rulesImportFile) {
    rulesImportBtn.addEventListener('click', () => rulesImportFile.click());
    rulesImportFile.addEventListener('change', () => {
      const f = rulesImportFile.files && rulesImportFile.files[0];
      importUnifiedRulesPackFromFile(f);
      rulesImportFile.value = '';
    });
  }

  if (rulesFilterText) {
    rulesFilterText.addEventListener('input', () => {
      persistRulesPanelPrefs();
      refreshUnifiedRulesPanel();
    });
  }
  if (rulesFilterType) {
    rulesFilterType.addEventListener('change', () => {
      persistRulesPanelPrefs();
      refreshUnifiedRulesPanel();
    });
  }
  if (rulesSortBy) {
    rulesSortBy.addEventListener('change', () => {
      persistRulesPanelPrefs();
      refreshUnifiedRulesPanel();
    });
  }

  if (rulesQuickCreateBtn) {
    rulesQuickCreateBtn.addEventListener('click', async () => {
      const type = rulesQuickType?.value || 'cancel-request';
      const matchType =
        type === 'modify-header'
          ? (rulesHeaderMatchType?.value || 'wildcard')
          : type === 'redirect-request'
            ? (rulesRedirectMatchType?.value || 'wildcard')
            : (rulesBlockMatchType?.value || 'wildcard');
      const urlPattern =
        type === 'modify-header'
          ? (rulesHeaderPattern?.value || '').trim()
          : type === 'redirect-request'
            ? (rulesRedirectPattern?.value || '').trim()
            : (rulesBlockPattern?.value || '').trim();
      const groupId =
        type === 'modify-header'
          ? ((rulesHeaderGroupId?.value || '').trim() || 'default')
          : type === 'redirect-request'
            ? ((rulesRedirectGroupId?.value || '').trim() || 'default')
            : ((rulesBlockGroupId?.value || '').trim() || 'default');
      const redirectUrl = (rulesQuickRedirectUrl?.value || '').trim();
      const preserveQueryParams = !!document.getElementById('rulesRedirectPreserveQuery')?.checked;
      const bypassCors = !!document.getElementById('rulesRedirectBypassCors')?.checked;
      const header = (rulesQuickHeader?.value || '').trim();
      const op = (rulesQuickHeaderOp?.value || 'set').trim();
      const target = (rulesQuickTarget?.value || 'request').trim();
      const value = (rulesQuickHeaderValue?.value || '').trim();

      const valid = validateRulesQuickComposer(true);
      if (!valid.ok) {
        return;
      }

      const out = await createUnifiedQuickRule({
        type,
        matchType,
        urlPattern,
        groupId,
        redirectUrl,
        preserveQueryParams,
        bypassCors,
        header,
        op,
        target,
        value,
      });
      if (!out?.ok) {
        showLsToast('Create rule failed: ' + (out?.error || 'unknown'), true);
        return;
      }

      showLsToast('Rule created ✓');
      if (rulesHeaderPattern) rulesHeaderPattern.value = '';
      if (rulesRedirectPattern) rulesRedirectPattern.value = '';
      if (rulesBlockPattern) rulesBlockPattern.value = '';
      if (rulesQuickRedirectUrl) rulesQuickRedirectUrl.value = '';
      if (rulesQuickHeader) rulesQuickHeader.value = '';
      if (rulesQuickHeaderValue) rulesQuickHeaderValue.value = '';
      setRulesComposerOpen(true);
      refreshAllUnifiedRulesViews();
    });
  }

  document.querySelectorAll('#rulesTypeTiles .rules-type-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-rules-type') || 'cancel-request';
      setRulesQuickType(type);
    });
  });

  if (rulesQuickHeaderOp) {
    rulesQuickHeaderOp.addEventListener('change', updateRulesQuickComposerUI);
  }

  [
    rulesQuickType,
    rulesHeaderPattern,
    rulesRedirectPattern,
    rulesBlockPattern,
    rulesHeaderMatchType,
    rulesRedirectMatchType,
    rulesBlockMatchType,
    rulesQuickRedirectUrl,
    rulesQuickHeader,
    rulesQuickHeaderValue,
    rulesQuickHeaderOp,
    rulesQuickTarget,
  ].forEach((el) => {
    if (!el) return;
    const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(eventName, () => validateRulesQuickComposer(false));
  });

  document.querySelectorAll('.rules-template-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const templateId = btn.getAttribute('data-rules-template') || '';
      applyRulesQuickTemplate(templateId);
    });
  });

  if (rulesQuickLaunchBlockBtn) {
    rulesQuickLaunchBlockBtn.addEventListener('click', () => {
      setRulesComposerOpen(true);
      setRulesQuickType('cancel-request');
    });
  }

  if (rulesQuickLaunchRedirectBtn) {
    rulesQuickLaunchRedirectBtn.addEventListener('click', () => {
      setRulesComposerOpen(true);
      setRulesQuickType('redirect-request');
    });
  }

  if (rulesQuickLaunchHeaderBtn) {
    rulesQuickLaunchHeaderBtn.addEventListener('click', () => {
      setRulesComposerOpen(true);
      setRulesQuickType('modify-header');
    });
  }

  if (rulesNewBtn) rulesNewBtn.addEventListener('click', () => {
    const block = document.getElementById('rulesComposerBlock');
    setRulesComposerOpen(block?.style.display === 'none');
  });
  if (rulesComposerCancelBtn) rulesComposerCancelBtn.addEventListener('click', () => setRulesComposerOpen(false));
  if (rulesEnableSelectedBtn) {
    rulesEnableSelectedBtn.addEventListener('click', () => {
      bulkToggleRuleIds((_rulesPanelState.selectedIds || []).slice(), true, 'Updated');
    });
  }
  if (rulesDisableSelectedBtn) {
    rulesDisableSelectedBtn.addEventListener('click', () => {
      bulkToggleRuleIds((_rulesPanelState.selectedIds || []).slice(), false, 'Updated');
    });
  }
  if (rulesDeleteSelectedBtn) {
    rulesDeleteSelectedBtn.addEventListener('click', () => {
      bulkDeleteRuleIds((_rulesPanelState.selectedIds || []).slice(), 'Deleted');
    });
  }

  const bindGroupToggleBtn = (btn, gidInput, enabled) => {
    if (!btn) return;
    btn.addEventListener('click', async () => {
      const gid = (gidInput?.value || '').trim() || 'default';
      const out = await window.qakitUnifiedRulesApi.setGroupState(gid, !!enabled);
      if (!out?.ok) {
        showLsToast((enabled ? 'Enable' : 'Disable') + ' group failed: ' + (out?.error || 'unknown'), true);
        return;
      }
      showLsToast('Group ' + (enabled ? 'enabled: ' : 'disabled: ') + gid);
      refreshAllUnifiedRulesViews();
    });
  };

  bindGroupToggleBtn(rulesGroupEnableBtn, rulesHeaderGroupId, true);
  bindGroupToggleBtn(rulesGroupDisableBtn, rulesHeaderGroupId, false);
  bindGroupToggleBtn(rulesRedirectGroupEnableBtn, rulesRedirectGroupId, true);
  bindGroupToggleBtn(rulesRedirectGroupDisableBtn, rulesRedirectGroupId, false);
  bindGroupToggleBtn(rulesBlockGroupEnableBtn, rulesBlockGroupId, true);
  bindGroupToggleBtn(rulesBlockGroupDisableBtn, rulesBlockGroupId, false);

  if (rulesEditType) rulesEditType.addEventListener('change', updateRulesEditTypeUI);
  if (rulesEditHeaderOp) rulesEditHeaderOp.addEventListener('change', updateRulesEditTypeUI);
  if (rulesEditCancelBtn) rulesEditCancelBtn.addEventListener('click', closeRulesEditModal);
  if (rulesEditSaveBtn) rulesEditSaveBtn.addEventListener('click', saveRulesEditModal);
  if (rulesEditModal) {
    rulesEditModal.addEventListener('click', (e) => {
      if (e.target === rulesEditModal) closeRulesEditModal();
    });
  }

  setTimeout(refreshAllUnifiedRulesViews, 180);
});

// Status strip delegated click — items with data-tab navigate
document.getElementById('homeStatusStrip')?.addEventListener('click', (e) => {
  const item = e.target.closest('.home-status-item');
  if (!item) return;
  const tab = item.dataset.tab;
  if (tab) switchToTab(tab);
});

// Tile click handlers — route to sub-tool or tab switch
document.querySelectorAll('#panel-home .home-tile, #panel-home .home-list-tile').forEach(tile => {
  tile.addEventListener('click', () => {
    const action = tile.dataset.action;
    const tab    = tile.dataset.tab;
    if (tab) {
      switchToTab(tab);
      return;
    }
    // Tool actions — route to Page Kit then click the matching tool
    switch (action) {
      case 'annotate':
        persistActiveTab('home');
        document.getElementById('ss-annotatePageBtn')?.click();
        break;
      case 'region':
        persistActiveTab('home');
        document.getElementById('ss-regionBtn')?.click();
        break;
      case 'fullpage':
        // Background does capture+stitch+toast; popup closes immediately (Fix 70)
        persistActiveTab('home');
        (async () => {
          try {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (tab?.id && tab.url?.startsWith('http')) {
              chrome.runtime.sendMessage({ action: 'CAPTURE_FULL_PAGE_AND_TOAST', tabId: tab.id }).catch(() => {});
            }
          } catch(e) { console.error('[QAKit] fullpage tile error', e); }
          window.close();
        })();
        break;

      // Inspect tools — open Page Kit to the inspect sub-tab
      case 'inspect':
        switchToTab('pagetools');
        setTimeout(() => {
          document.querySelector('.pt-subtab[data-sub="inspect"]')?.click();
          setTimeout(() => document.getElementById('pt-inspectBtn')?.click(), 80);
        }, 60);
        break;
      case 'spacing':
        switchToTab('pagetools');
        setTimeout(() => {
          document.querySelector('.pt-subtab[data-sub="inspect"]')?.click();
          setTimeout(() => document.getElementById('pt-spacingBtn')?.click(), 80);
        }, 60);
        break;

      case 'viewports':
        switchToTab('pagetools');
        setTimeout(() => document.querySelector('.pt-subtab[data-sub="responsive"]')?.click(), 60);
        break;
      case 'metadata':
        switchToTab('meta');
        setTimeout(() => { document.getElementById('metaRefreshBtn2')?.click(); }, 200);
        break;
      case 'open-jsondiff':
        chrome.tabs.create({ url: chrome.runtime.getURL('json-diff-tool.html') });
        break;
      case 'open-textcompare':
        chrome.tabs.create({ url: chrome.runtime.getURL('text-compare.html') });
        break;
      case 'open-help':
        chrome.tabs.create({ url: chrome.runtime.getURL('help.html') });
        break;
    }
  });
});

// Network Rules tile hover/focus popover with quick inner-functionality tiles
(function initHomeRulesHoverPopover() {
  const trigger = document.getElementById('homeTileRules');
  const popover = document.getElementById('homeRulesSubPopover');
  if (!trigger || !popover) return;

  let showTimer = null;
  let hideTimer = null;

  function clearTimers() {
    if (showTimer) { clearTimeout(showTimer); showTimer = null; }
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
  }

  function positionPopover() {
    const rect = trigger.getBoundingClientRect();
    const pad = 8;
    const popWidth = popover.offsetWidth || 246;
    const popHeight = popover.offsetHeight || 90;
    const left = Math.min(
      Math.max(pad, rect.left),
      Math.max(pad, window.innerWidth - popWidth - pad)
    );
    const fitsBelow = rect.bottom + 4 + popHeight <= window.innerHeight - pad;
    const top = fitsBelow ? rect.bottom + 4 : Math.max(pad, rect.top - popHeight - 4);
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
    popover.style.transformOrigin = fitsBelow ? 'top left' : 'bottom left';
  }

  function showPopover() {
    clearTimers();
    if (document.querySelector('.panel.active:not(#panel-home)')) return;
    if (!popover.matches(':popover-open')) {
      try { popover.showPopover(); } catch (_) { return; }
    }
    positionPopover();
  }

  function hidePopoverNow() {
    clearTimers();
    if (popover.matches(':popover-open')) {
      try { popover.hidePopover(); } catch (_) {}
    }
  }

  function scheduleShow(delay = 90) {
    clearTimers();
    showTimer = setTimeout(showPopover, delay);
  }

  function scheduleHide(delay = 160) {
    clearTimers();
    hideTimer = setTimeout(hidePopoverNow, delay);
  }

  trigger.addEventListener('mouseenter', () => scheduleShow(90));
  trigger.addEventListener('mouseleave', () => scheduleHide(160));
  popover.addEventListener('mouseenter', () => clearTimers());
  popover.addEventListener('mouseleave', () => scheduleHide(160));

  trigger.addEventListener('focusin', () => showPopover());
  trigger.addEventListener('focusout', (e) => {
    const next = e.relatedTarget;
    if (next && (trigger.contains(next) || popover.contains(next))) return;
    scheduleHide(120);
  });
  popover.addEventListener('focusout', (e) => {
    const next = e.relatedTarget;
    if (next && (trigger.contains(next) || popover.contains(next))) return;
    scheduleHide(120);
  });

  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      hidePopoverNow();
      switchToTab('rules');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popover.matches(':popover-open')) {
      hidePopoverNow();
    }
  });

  document.addEventListener('click', (e) => {
    if (!popover.matches(':popover-open')) return;
    const target = e.target;
    if (target instanceof Element && (trigger.contains(target) || popover.contains(target))) return;
    hidePopoverNow();
  });

  popover.querySelectorAll('.home-subtile[data-rules-type]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const ruleType = btn.getAttribute('data-rules-type') || 'redirect-request';
      hidePopoverNow();
      switchToTab('rules');
      if (typeof setRulesComposerOpen === 'function') setRulesComposerOpen(true);
      if (typeof setRulesQuickType === 'function') setRulesQuickType(ruleType);
    });
  });
})();

// Alert click handlers (delegated to parent since alerts re-render)
document.getElementById('homeAlerts')?.addEventListener('click', (e) => {
  const alertEl = e.target.closest('.home-alert');
  if (!alertEl) return;
  const goto = alertEl.dataset.goto;
  if (goto) switchToTab(goto);
});

// Recent activity delegated click → switch to the right tab
document.getElementById('homeRecent')?.addEventListener('click', (e) => {
  const item = e.target.closest('.home-recent-item');
  if (!item) return;
  const icon = item.querySelector('.home-recent-icon')?.textContent;
  if (icon === '⚠') switchToTab('console');
  else if (icon === '📋') switchToTab('audit');
  else if (icon === '⬚') {
    switchToTab('pagetools');
    setTimeout(() => document.querySelector('.pt-subtab[data-sub="screenshot"]')?.click(), 60);
  } else {
    switchToTab('ddl');
  }
});

// Home Export — reuse the Analytics export flow (clean events, no internals)
document.getElementById('homeExportBtn')?.addEventListener('click', () => {
  const evs = (typeof allEvents !== 'undefined' && Array.isArray(allEvents)) ? allEvents : [];
  if (!evs.length) return;
  const cleanEvents = evs.map(e => {
    const out = {
      event:     e.event,
      timestamp: e.timestamp,
      category:  e.category,
    };
    if (e.url)  out.url  = e.url;
    if (e.data) out.data = cleanEventData(e.data);
    return out;
  });
  const blob = new Blob([JSON.stringify(cleanEvents, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'qakit-events-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

// Home Clear — defer to the existing clear pipeline
document.getElementById('homeClearBtn')?.addEventListener('click', () => {
  const btn = document.getElementById('homeClearBtn');
  if (btn.dataset.confirming !== 'true') {
    btn.dataset.confirming = 'true';
    const orig = btn.textContent;
    btn.textContent = '⚠ Confirm?';
    setTimeout(() => {
      btn.dataset.confirming = 'false';
      btn.textContent = orig;
    }, 2200);
    return;
  }
  btn.dataset.confirming = 'false';
  btn.textContent = '🗑 Clear all';
  chrome.runtime.sendMessage({ action: 'CLEAR_EVENTS' }).catch(() => {});
  if (typeof allEvents !== 'undefined') allEvents.length = 0;
  updateHomePanel();
  if (typeof render === 'function') render();
});

// ═══════════════════════════════════════════════════════════════════════════
// TAB OVERFLOW MENU
// ═══════════════════════════════════════════════════════════════════════════
// The ⋯ button opens a dropdown of the overflow tabs (those with
// data-overflow="true"). We also propagate tab badges into the ⋯ badge so
// users see alerts even when the offending tab is hidden.

// Pull the label for a tab from ALL_TABS (fallback to the element's textContent
// stripped of badges). Avoids including badge numbers and icons in the menu.
function getTabLabel(tabEl) {
  if (!tabEl) return '';
  const id = tabEl.dataset.tab;
  if (typeof ALL_TABS !== 'undefined') {
    const found = ALL_TABS.find(t => t.id === id);
    if (found && found.label) return found.label;
  }
  // Fallback: clone, strip badge, use that text
  const clone = tabEl.cloneNode(true);
  clone.querySelectorAll('.tab-badge').forEach(b => b.remove());
  return clone.textContent.trim();
}

function updateOverflowMenu() {
  const menu  = document.getElementById('tabMoreMenu');
  const badge = document.getElementById('tabMoreBadge');
  const btn   = document.getElementById('tabMoreBtn');
  if (!menu) return;
  const overflowTabs = document.querySelectorAll('.tab[data-overflow="true"]');

  // ⋯ button always visible — signals to users that more tabs may be available
  if (btn) btn.style.display = '';

  const items = [];
  let totalBadge = 0;
  let badgeColor = '';
  overflowTabs.forEach(tab => {
    const label = getTabLabel(tab);
    const tabBadge = tab.querySelector('.tab-badge');
    let badgeHtml = '';
    if (tabBadge) {
      const count = parseInt(tabBadge.textContent, 10) || 0;
      if (count > 0) {
        badgeHtml = '<span class="tab-more-item-badge" style="background:' +
          (tabBadge.style.background || '#c0392b') + '">' +
          escapeHtml(tabBadge.textContent) + '</span>';
        totalBadge += count;
        if (tabBadge.style.background) badgeColor = tabBadge.style.background;
      }
    }
    items.push(
      '<div class="tab-more-item" data-tab="' + escapeHtml(tab.dataset.tab) + '">' +
        '<span class="tab-more-item-label">' + escapeHtml(label) + '</span>' +
        badgeHtml +
      '</div>'
    );
  });
  menu.innerHTML = items.join('');
  if (badge) {
    if (totalBadge > 0) {
      badge.textContent = totalBadge > 99 ? '99+' : String(totalBadge);
      badge.style.display = 'inline-block';
      if (badgeColor) badge.style.background = badgeColor;
    } else {
      badge.style.display = 'none';
    }
  }
  // Rebind click handlers — sliding window swap (Fix 23d):
  // When user picks an overflow tab, push the rightmost primary tab back to
  // overflow so total visible stays at PRIMARY_LIMIT. Home is never bumped.
  menu.querySelectorAll('.tab-more-item').forEach(item => {
    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      const targetId = item.dataset.tab;
      try {
        const settings = await loadSettings();
        const visible = (settings.visibleTabs || []).slice();
        // Find rightmost primary tab (last item in visible array within first 6, excluding home)
        const PRIMARY_LIMIT = 6;
        const primaryNonHome = [];
        let count = 0;
        // Walk ALL_TABS canonical order to find which tabs are primary
        const allTabIds = (window.ALL_TABS || []).map(t => t.id);
        allTabIds.forEach(id => {
          if (!visible.includes(id)) return;
          if (id === 'home') { count++; return; }
          if (count < PRIMARY_LIMIT) {
            primaryNonHome.push(id);
            count++;
          }
        });
        const bumpId = primaryNonHome[primaryNonHome.length - 1];
        if (bumpId && bumpId !== targetId) {
          // Swap: remove target, remove bump, then re-add target before bump
          // so target lands inside primary slot and bump goes to overflow
          let updated = visible.filter(id => id !== targetId && id !== bumpId);
          // Insert target at bump's old position (in primary)
          // Find bump position in canonical order to derive insert point
          const bumpCanonIdx = allTabIds.indexOf(bumpId);
          // Insert target right before the position where bump was, then put bump at end of overflow
          // Easiest: reconstruct visible as: [home, ...primary except bump, target, ...rest]
          updated = [];
          let primaryAdded = 0;
          allTabIds.forEach(id => {
            if (!visible.includes(id) && id !== targetId) return;
            if (id === bumpId) return; // skip bumped one
            if (id === targetId) return; // we'll insert it explicitly
            if (id === 'home' || primaryAdded < PRIMARY_LIMIT - 1) {
              updated.push(id);
              if (id !== 'home') primaryAdded++;
              if (primaryAdded === PRIMARY_LIMIT - 1) {
                // Insert target here as the new last primary
                updated.push(targetId);
                primaryAdded++;
              }
            } else {
              updated.push(id);
            }
          });
          // If target wasn't added yet (e.g. target was outside visible originally), append it
          if (!updated.includes(targetId)) updated.push(targetId);
          // Append bump at the end (overflow)
          if (!updated.includes(bumpId)) updated.push(bumpId);
          await saveSettings({ visibleTabs: updated });
          if (typeof applySettingsToUI === 'function') applySettingsToUI();
        }
      } catch (_) {}
      switchToTab(targetId);
      closeOverflowMenu();
    });
  });
}

// Toggle the overflow menu on click. Rebuild items every time so badges stay
// current. The menu is moved to document.body when opened — this escapes any
// parent stacking context (including .tabs overflow-x:auto and any panels
// below with their own z-index layers).
document.getElementById('tabMoreBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const menu = document.getElementById('tabMoreMenu');
  const btn  = document.getElementById('tabMoreBtn');
  if (!menu || !btn) return;
  const isOpen = menu.style.display === 'block';
  if (isOpen) {
    closeOverflowMenu();
  } else {
    updateOverflowMenu();
    if (menu.children.length === 0) {
      menu.innerHTML = '<div style="padding:10px 14px;font-size:11px;color:var(--muted);text-align:center">All tabs visible<br><span style="font-size:9px;opacity:.7">Manage in Settings → Tabs</span></div>';
    }
    // Move to body so it escapes stacking contexts created by .tabs or panels
    if (menu.parentElement !== document.body) {
      document.body.appendChild(menu);
    }
    // Force layout before measuring width
    menu.style.display = 'block';
    menu.style.visibility = 'hidden';
    const mw = menu.offsetWidth || 170;
    menu.style.visibility = '';
    // Position below-right of the ⋯ button
    const r = btn.getBoundingClientRect();
    let left = r.right - mw;
    if (left < 4) left = 4;
    const maxLeft = window.innerWidth - mw - 4;
    if (left > maxLeft) left = maxLeft;
    menu.style.top  = (r.bottom + 2) + 'px';
    menu.style.left = left + 'px';
  }
});

function closeOverflowMenu() {
  const menu = document.getElementById('tabMoreMenu');
  if (!menu) return;
  menu.style.display = 'none';
  // Put it back near the tab bar so CSS selectors that rely on it being a
  // sibling of .tabs keep working. Tab bar container:
  const tabsBar = document.getElementById('tabsBar');
  if (tabsBar && menu.parentElement !== tabsBar) {
    tabsBar.appendChild(menu);
  }
}

// Close the menu on any click outside. Since the button itself calls
// stopPropagation, a click on the button won't trigger this. A click inside
// the menu bubbles but clicking an item also calls stopPropagation after
// switching tabs.
document.addEventListener('click', (e) => {
  const menu = document.getElementById('tabMoreMenu');
  if (!menu) return;
  if (menu.style.display !== 'block') return;
  // If the click was inside the menu or on the button, do nothing
  if (e.target.closest('#tabMoreMenu') || e.target.closest('#tabMoreBtn')) return;
  closeOverflowMenu();
});

// Keep Home live — refresh whenever events arrive
if (typeof render === 'function') {
  const _origRender = render;
  render = function() {
    _origRender();
    if (activeTab === 'home') updateHomePanel();
    updateOverflowMenu();
  };
}

// ── Controls ──────────────────────────────────────────────────────────────────
async function toggleAnalyticsPaused() {
  paused = !paused;
  chrome.runtime.sendMessage({ action: 'STATUS', paused }).catch(() => {});
  const tab = await window.qakitGetTargetTab();
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { action: paused ? 'PAUSE' : 'RESUME' }).catch(() => {});
  }
  updateStatus();
  showToast(paused ? 'Analytics recording paused' : 'Analytics recording resumed');
}

document.getElementById('pauseBtn')?.addEventListener('click', toggleAnalyticsPaused);

// New header recording toggle (iOS-style switch) — same behaviour as pauseBtn
document.getElementById('recToggle')?.addEventListener('click', toggleAnalyticsPaused);

document.getElementById('clearBtn').addEventListener('click', () => {
  const btn = document.getElementById('clearBtn');
  const lbl = btn.querySelector('span') || btn;
  if (btn.dataset.confirming !== 'true') {
    btn.dataset.confirming = 'true';
    lbl.textContent = 'Confirm Clear?';
    btn.style.background = 'var(--warn)';
    btn.style.color = '#fff';
    setTimeout(() => {
      btn.dataset.confirming = 'false';
      lbl.textContent = 'Clear Log';
      btn.style.background = '';
      btn.style.color = '';
    }, 3000);
    return;
  }
  btn.dataset.confirming = 'false';
  lbl.textContent = 'Clear Log';
  btn.style.background = '';
  btn.style.color = '';
  allEvents = [];
  chrome.runtime.sendMessage({ action: 'CLEAR_ALL' });
  window.qakitGetTargetTab().then(tab => {
    const matchFnClear = window.domainsMatchUrl || ((u) => u && u.startsWith('http'));
    if (tab?.url && matchFnClear(tab.url)) chrome.tabs.sendMessage(tab.id, { action: 'CLEAR' }).catch(() => {});
  });
  render();
  showToast('Log cleared');
});

document.getElementById('exportBtn').addEventListener('click', () => {
  // Produce a clean export: one array of { event, timestamp, category, url, data }
  // with all QAKit-internal bookkeeping stripped out (no _raw, _replayed,
  // seq counters, tab IDs, etc.)
  const cleanEvents = getScopedAnalyticsEvents().map(e => {
    const out = {
      event:     e.event,
      timestamp: e.timestamp,
      category:  e.category,
    };
    if (e.url)  out.url  = e.url;
    if (e.data) out.data = cleanEventData(e.data);
    return out;
  });
  const json = JSON.stringify(cleanEvents, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = 'qa-tools-analytics-' + Date.now() + '.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported ' + cleanEvents.length + ' events');
});

document.getElementById('searchInput').addEventListener('input', (e) => {
  searchQuery = e.target.value.trim().toLowerCase();
  searchParsed = parseSearchQuery(searchQuery);
  // Persist last-used search
  try { chrome.storage.local.set({ qakit_ddl_search: searchQuery }); } catch(_) {}
  if (activeTab === 'ddl') renderDDL();
  updateStats();
});

// Restore previous search on popup open
try {
  chrome.storage.local.get('qakit_ddl_search').then(s => {
    const saved = s.qakit_ddl_search;
    if (saved != null) {
      const inp = document.getElementById('searchInput');
      if (inp) {
        inp.value = saved;
        searchQuery = saved.trim().toLowerCase();
        searchParsed = parseSearchQuery(searchQuery);
        if (activeTab === 'ddl') renderDDL();
        updateStats();
      }
    }
  }).catch(() => {});
} catch (_) {}

// Analytics event type filter
document.getElementById('ddlEventTypeFilter')?.addEventListener('change', (e) => {
  eventTypeQuery = e.target.value;
  if (activeTab === 'ddl') renderDDL();
});

// Analytics platform filter
document.getElementById('ddlPlatformFilter')?.addEventListener('change', (e) => {
  platformQuery = e.target.value;
  if (activeTab === 'ddl') renderDDL();
});

document.getElementById('lsRefreshBtn').addEventListener('click', fetchAndRenderLS);

// Add new storage key modal
function openLsAddModal() {
  const overlay = document.getElementById('lsAddOverlay');
  if (!overlay) return;
  const title = document.getElementById('lsAddModalTitle');
  if (title) title.textContent = 'Add ' + storeLabel() + ' Key';
  const keyInp = document.getElementById('lsAddKey');
  const valInp = document.getElementById('lsAddValue');
  if (keyInp) keyInp.value = '';
  if (valInp) valInp.value = '';
  overlay.style.display = 'flex';
  keyInp?.focus();
}

function closeLsAddModal() {
  const overlay = document.getElementById('lsAddOverlay');
  if (overlay) overlay.style.display = 'none';
}

document.getElementById('lsAddBtn')?.addEventListener('click', openLsAddModal);
document.getElementById('lsAddCancel')?.addEventListener('click', closeLsAddModal);
document.getElementById('lsAddOverlay')?.addEventListener('click', (e) => {
  if (e.target.id === 'lsAddOverlay') closeLsAddModal();
});
document.getElementById('lsAddSave')?.addEventListener('click', async () => {
  const key = (document.getElementById('lsAddKey')?.value || '').trim();
  const val = document.getElementById('lsAddValue')?.value ?? '';
  if (!key) {
    showLsToast('Key is required', true);
    return;
  }
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('about:')) {
    showLsToast('Navigate to a web page first', true);
    return;
  }
  let res = await sendToContentScript(tab.id, { action: 'SET_LS', key, value: val, storageType: _storeType });
  if (!res) res = await execLS(tab.id, { type: 'SET', key, value: val });
  if (res && res.ok) {
    closeLsAddModal();
    showLsToast('Saved to ' + storeApiName() + ' ✓');
    fetchAndRenderLS();
  } else {
    showLsToast('Error: ' + ((res && res.error) || 'Could not write to ' + storeApiName()), true);
  }
});

// Local / Session storage selector — switch the active store then reload.
function syncStoreTypeUi(type) {
  _storeType = type === 'session' ? 'session' : 'local';
  document.querySelectorAll('#panel-ls .pt-subtab[data-store]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.store === _storeType);
  });
  const label = document.getElementById('lsTypeLabel');
  if (label) label.textContent = '🗄 ' + storeLabel();
  const wsTitle = document.getElementById('lsWorkspaceTitle');
  if (wsTitle) wsTitle.textContent = storeLabel();
}
function setStoreType(type) {
  syncStoreTypeUi(type);
  // Reset search + expand state so the two stores don't share stale UI.
  const search = document.getElementById('lsSearch');
  if (search && search.value) { search.value = ''; search.dispatchEvent(new Event('input')); }
  fetchAndRenderLS();
}
document.querySelectorAll('#panel-ls .pt-subtab[data-store]').forEach(btn => {
  btn.addEventListener('click', () => setStoreType(btn.dataset.store));
});

document.getElementById('lsCopyJsonBtn')?.addEventListener('click', async () => {
  const out = {};
  Object.keys(_lastLSData || {}).sort().forEach(k => {
    if (_lastLSData[k]?.found) out[k] = _lastLSData[k].parsed ?? _lastLSData[k].raw;
  });
  const count = Object.keys(out).length;
  try {
    await navigator.clipboard.writeText(JSON.stringify(out, null, 2));
    showLsToast(`Copied ${count} key${count === 1 ? '' : 's'} as JSON ✓`);
  } catch {
    showLsToast('Could not copy storage JSON', true);
  }
});

const lsClearAllBtn = document.getElementById('lsClearAllBtn');
if (lsClearAllBtn) {
  lsClearAllBtn.addEventListener('click', async () => {
    const keys = Object.keys(_lastLSData || {}).filter(k => _lastLSData[k]?.found);
    if (!keys.length) {
      showLsToast(storeLabel() + ' is already empty');
      return;
    }
    if (lsClearAllBtn.dataset.confirm !== '1') {
      lsClearAllBtn.dataset.confirm = '1';
      lsClearAllBtn.textContent = 'Confirm?';
      setTimeout(() => {
        lsClearAllBtn.dataset.confirm = '0';
        lsClearAllBtn.textContent = '🗑 Clear';
      }, 3000);
      return;
    }
    lsClearAllBtn.dataset.confirm = '0';
    lsClearAllBtn.textContent = '🗑 Clear';
    const tab = await getActiveTab();
    if (!tab?.id) return;
    await Promise.all(keys.map(async key => {
      let res = await sendToContentScript(tab.id, { action: 'DELETE_LS', key, storageType: _storeType });
      if (!res) res = await execLS(tab.id, { type: 'DELETE', key });
    }));
    showLsToast('Cleared ' + storeLabel());
    fetchAndRenderLS();
  });
}

// Storage search — filter rows by key OR value substring
document.getElementById('lsSearch')?.addEventListener('input', (e) => {
  const q = (e.target.value || '').toLowerCase();
  const clearBtn = document.getElementById('lsSearchClear');
  if (clearBtn) clearBtn.style.display = q ? '' : 'none';
  let shown = 0, total = 0;
  document.querySelectorAll('#lsContent .ls-row').forEach(row => {
    total++;
    const key = (row.dataset.key || '').toLowerCase();
    const val = (row.dataset.preview || '').toLowerCase();
    const matches = !q || key.includes(q) || val.includes(q);
    row.style.display = matches ? '' : 'none';
    if (matches) shown++;
  });
  const countEl = document.getElementById('lsCount');
  if (countEl) countEl.textContent = q ? (shown + ' of ' + total + ' keys') : (total + ' keys');
});
document.getElementById('lsSearchClear')?.addEventListener('click', () => {
  const inp = document.getElementById('lsSearch');
  if (inp) { inp.value = ''; inp.dispatchEvent(new Event('input')); }
});
let _lsAllExpanded = false;
document.getElementById('lsToggleAllBtn')?.addEventListener('click', () => {
  _lsAllExpanded = !_lsAllExpanded;
  document.querySelectorAll('#lsContent .ls-row').forEach(row => {
    const header = row.querySelector('.ls-row-header');
    const toggle = row.querySelector('.ls-row-toggle');
    const body   = row.querySelector('.ls-row-body');
    if (!header) return;
    // If expanding and body is empty, simulate a click to trigger lazy render
    if (_lsAllExpanded && body && !body.innerHTML.trim()) {
      header.click();
      return; // click handles expanded class + toggle arrow
    }
    row.classList.toggle('expanded', _lsAllExpanded);
    if (toggle) toggle.textContent = _lsAllExpanded ? '▾' : '▸';
  });
  const btn = document.getElementById('lsToggleAllBtn');
  if (btn) btn.textContent = _lsAllExpanded ? '⊟ Collapse all' : '⊞ Expand all';
});

// ── Console tab controls ───────────────────────────────────────────────────────
const consoleSearchEl = document.getElementById('consoleSearch');
const consoleSearchClearEl = document.getElementById('consoleSearchClear');
if (consoleSearchEl) {
  consoleSearchEl.addEventListener('input', () => {
    if (consoleSearchClearEl) {
      consoleSearchClearEl.style.display = consoleSearchEl.value ? '' : 'none';
    }
    renderConsoleErrors();
  });
}
if (consoleSearchClearEl) {
  consoleSearchClearEl.addEventListener('click', () => {
    if (consoleSearchEl) consoleSearchEl.value = '';
    consoleSearchClearEl.style.display = 'none';
    renderConsoleErrors();
  });
}
document.querySelectorAll('#panel-console .console-level-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    _consoleLevelFilter = btn.dataset.level || 'all';
    document.querySelectorAll('#panel-console .console-level-pill').forEach(b => {
      b.classList.toggle('active', b === btn);
    });
    renderConsoleErrors();
  });
});

document.getElementById('consoleRefreshBtn').addEventListener('click', () => {
  renderConsoleErrors();
  showToast('Console refreshed');
});

document.getElementById('consoleClearBtn').addEventListener('click', async () => {
  // Remove console error events from allEvents
  allEvents = allEvents.filter(e => e.category !== 'console_error');
  // Req 6: reset the shim on the page so stale browser console errors
  // don't re-appear — clear the installed flag so next page action re-injects fresh
  try {
    const tab = await window.qakitGetTargetTab();
    if (tab?.id) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world:  'MAIN',
        func: () => {
          // Reset shim so it can be re-injected with a clean slate
          window.__qConsoleShimInstalled = false;
          // Also clear any pending custom events in flight (Map matches shim)
          window.__qConsoleSeen = new Map();
        },
      }).catch(() => {});
    }
  } catch(_) {}
  renderConsoleErrors();
  updateStats();
  showToast('Console cleared');
});

// Expose activeTab to network-mock.js (loaded before popup.js)
Object.defineProperty(window, '_activeTab', { get: () => activeTab });

// ── Element Inspector & Spacing Inspector ─────────────────────────────────────
let inspectorMode   = null; // null | 'inspect' | 'spacing'

async function getInspectorTab() {
  const tab = await window.qakitGetTargetTab();
  const matchFn = window.domainsMatchUrl || ((url) => url && url.startsWith('http'));
  return (tab?.url && matchFn(tab.url)) ? tab : null;
}

async function activateInspector(mode) {
  const tab = await getInspectorTab();
  if (!tab) { showToast('Inspector: navigate to an allowed domain first'); return; }

  try {
    await window.qakitFocusTarget(tab);
    // Inject inspector.js into MAIN world — the __MODE__ placeholder
    // is replaced at runtime via a wrapper function
    // Pass custom test attr from settings into inspector
    const sCustomAttr = (typeof getSettings === 'function')
      ? (getSettings().testIdAttr || '')
      : '';
    const sLocatorOutput = (typeof getSettings === 'function')
      ? (getSettings().locatorOutput || 'css')
      : 'css';

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: (m, customAttr, locatorOutput) => {
        window.__qInspectorMode     = m;
        window.__qInspectorActive   = true;
        window.__qCustomTestAttr    = customAttr || ''; // used by getTestAttrs() in inspector
        window.__qLocatorOutputStyle = locatorOutput || 'css';
        if (window.__qInspectorInstalled) {
          document.documentElement.style.cursor = 'crosshair';
          // Hide stale overlays from previous mode
          ['__q-inspector-overlay','__q-inspector-badge',
           '__q-spacing-margin','__q-spacing-padding','__q-spacing-content','__q-spacing-panel','__q-gap-all-layer',
           '__q-dim-w','__q-dim-h','__q-dim-pt','__q-dim-pb','__q-dim-pl','__q-dim-pr',
           '__q-dim-mt','__q-dim-mb','__q-dim-ml','__q-dim-mr'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
          });
        }
      },
      args: [mode, sCustomAttr, sLocatorOutput],
    });

    // First time: inject full script
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => window.__qInspectorInstalled || false,
    });
    if (!results?.[0]?.result) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        files: ['inspector.js'],
      });
    }

    inspectorMode = mode;
    updateInspectorBtns();
    showToast((mode === 'spacing' ? '📐 Spacing' : '🔍 Inspector') + ' ON — Esc to exit');
    window.qakitClosePopup();

  } catch(e) {
    showToast('Could not inject: ' + e.message);
  }
}

async function deactivateInspector() {
  const tab = await getInspectorTab();
  if (!tab) { inspectorMode = null; updateInspectorBtns(); return; }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => {
        window.__qInspectorActive = false;
        window.__qInspectorPinned = false;
        // Cancel any pending rAF — prevents overlay from re-appearing after deactivation
        try {
          if (typeof window.__qInspectorRafId === 'number') {
            cancelAnimationFrame(window.__qInspectorRafId);
            window.__qInspectorRafId = null;
          }
        } catch(_) {}
        document.documentElement.style.cursor = '';
        ['__q-inspector-overlay','__q-inspector-badge',
         '__q-spacing-margin','__q-spacing-padding','__q-spacing-content','__q-spacing-panel','__q-gap-all-layer',
         '__q-dim-w','__q-dim-h','__q-dim-pt','__q-dim-pb','__q-dim-pl','__q-dim-pr',
         '__q-dim-mt','__q-dim-mb','__q-dim-ml','__q-dim-mr'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.style.display = 'none';
        });
      },
    });
  } catch(e) {}
  inspectorMode = null;
  updateInspectorBtns();
  showToast('Inspector OFF');
}

function updateInspectorBtns() {
  const iBtn = document.getElementById('inspectBtn');
  const sBtn = document.getElementById('spacingBtn');
  if (!iBtn || !sBtn) return;

  // Inspect button
  if (inspectorMode === 'inspect') {
    iBtn.classList.add('active'); iBtn.textContent = '🔍 Active';
  } else {
    iBtn.classList.remove('active'); iBtn.textContent = '🔍 Inspect';
  }

  // Spacing button
  if (inspectorMode === 'spacing') {
    sBtn.classList.add('active'); sBtn.textContent = '📐 Active';
  } else {
    sBtn.classList.remove('active'); sBtn.textContent = '📐 Spacing';
  }
}

async function checkInspectorState() {
  const tab = await getInspectorTab();
  if (!tab) return;
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => window.__qInspectorActive ? (window.__qInspectorMode || 'inspect') : null,
    });
    inspectorMode = results?.[0]?.result || null;
    updateInspectorBtns();
  } catch { inspectorMode = null; }
}

document.getElementById('inspectBtn').addEventListener('click', async () => {
  if (inspectorMode === 'inspect') await deactivateInspector();
  else await activateInspector('inspect');
});

document.getElementById('spacingBtn').addEventListener('click', async () => {
  if (inspectorMode === 'spacing') await deactivateInspector();
  else await activateInspector('spacing');
});

// ── Init all modules ─────────────────────────────────────────────────────────
// Set version from manifest (single source of truth)
(function() {
  const version = chrome.runtime.getManifest().version;
  const vEl = document.querySelector('.logo-version');
  if (vEl) vEl.textContent = 'v' + version;
  document.title = 'QAKit v' + version;
})();
if (!isRulesWindow) {
  try {
    if (typeof initPageTools === 'function') initPageTools();
  } catch(e) {
    console.error('[QAKit] initPageTools failed:', e);
    const pt = document.getElementById('panel-pagetools');
    if (pt) {
      const errDiv = document.createElement('div');
      errDiv.style.cssText = 'padding:20px;color:var(--warn);font-size:10px';
      errDiv.textContent = '⚠ Page Kit failed to load: ' + (e?.message || String(e));
      pt.replaceChildren(errDiv);
    }
  }
  if (typeof initNetworkMock   === 'function') initNetworkMock();
  if (typeof initPageAudit     === 'function') initPageAudit();
  if (typeof initCookieManager === 'function') initCookieManager();
  if (typeof initGeolocation   === 'function') initGeolocation();
  if (typeof initTime          === 'function') initTime();
  if (typeof initUtils         === 'function') initUtils();
  if (typeof initHeaders       === 'function') initHeaders();
  if (typeof initEnvMarker     === 'function') initEnvMarker();
}

// Close active modal overlays via top-right close button or Escape
document.querySelectorAll('[data-modal-close]').forEach(btn => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-modal-close');
    if (id === 'envConfirmOverlay') {
      document.getElementById('envConfirmCancel')?.click();
      return;
    }
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
});

// Close active modal overlays on Escape; in popup mode, Escape on a sub-panel returns Home
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  const modalIds = ['netModalOverlay', 'cookieEditOverlay', 'lsAddOverlay', 'hdrModal', 'rulesEditModal'];
  for (const id of modalIds) {
    const el = document.getElementById(id);
    if (el && el.style.display && el.style.display !== 'none') {
      el.style.display = 'none';
      return;
    }
  }
  if (!document.body.classList.contains('workspace-panel')) {
    const activePanel = document.querySelector('.panel.active');
    if (activePanel && activePanel.id !== 'panel-home' && typeof switchToTab === 'function') {
      switchToTab('home');
    }
  }
});
if (typeof initSettings      === 'function') initSettings();

// ── Option 2 nav init ───────────────────────────────────────────────────────
(function() {
  // Floating home button removed (Fix 55) — ← Home in panel nav is sole back nav
})();

// ── Sub-tab switching (Time, Utils, Tools) ────────────────────────────────
function initSubTabs(tabClass, subClass) {
  const buttons = document.querySelectorAll('.' + tabClass);
  // Activate first button + pane on init (ensures correct highlight on first
  // visit and after any cross-panel active-class stripping).
  const firstBtn = buttons[0];
  if (firstBtn) {
    buttons.forEach(b => b.classList.remove('active'));
    firstBtn.classList.add('active');
    const firstSub = firstBtn.dataset.sub;
    document.querySelectorAll('.' + subClass).forEach(p => {
      const isFirst = p.id.endsWith('-' + firstSub);
      p.style.display = isFirst ? 'flex' : 'none';
      p.classList.toggle('active', isFirst);
    });
  }
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const sub = btn.dataset.sub;
      document.querySelectorAll('.' + subClass).forEach(p => {
        p.style.display = p.id.endsWith('-' + sub) ? 'flex' : 'none';
        if (p.id.endsWith('-' + sub)) p.classList.add('active');
        else p.classList.remove('active');
      });
    });
  });
}
initSubTabs('tools-subtab', 'tools-sub');

// ── Page Tools quick-action buttons ──────────────────────────────────────────
document.getElementById('pt-openAuditBtn')?.addEventListener('click',   () => switchToTab('audit'));
document.getElementById('pt-openConsoleBtn')?.addEventListener('click', () => switchToTab('console'));
document.getElementById('pt-openMetaBtn')?.addEventListener('click',    () => {
  switchToTab('pagetools');
  setTimeout(() => document.querySelector('.pt-subtab[data-sub="meta"]')?.click(), 50);
});

// ── Settings open/close helpers ──────────────────────────────────────────────
function openSettings() {
  switchToTab('settings');
  if (typeof renderSettingsPanel === 'function') renderSettingsPanel();
}

function closeSettings() {
  const returnTo = window._prevTab || 'home';
  window._prevTab = null;
  switchToTab(returnTo);
}

document.getElementById('settingsBtn')?.addEventListener('click', () => {
  if (activeTab === 'settings') closeSettings();
  else openSettings();
});

document.getElementById('settingsCloseBtn')?.addEventListener('click', closeSettings);

// ── Tab bar scroll indicators + mouse drag ────────────────────────────────────
(function() {
  const wrapper = document.getElementById('tabsWrapper');
  const bar     = document.getElementById('tabsBar');
  if (!wrapper || !bar) return;

  function updateFades() {
    wrapper.classList.toggle('can-scroll-left',  bar.scrollLeft > 2);
    wrapper.classList.toggle('can-scroll-right', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2);
  }

  bar.addEventListener('scroll', updateFades, { passive: true });
  window.addEventListener('resize', updateFades);
  // Run after tabs render
  setTimeout(updateFades, 100);
  // Re-run when settings change tab visibility
  const _orig = window._rebuildOverflowMenu;
  window._rebuildOverflowMenu = function() { if (_orig) _orig(); setTimeout(updateFades, 50); };

  // Mouse drag-to-scroll
  let _isDragging = false, _startX = 0, _scrollStart = 0;
  bar.addEventListener('mousedown', e => {
    if (e.target.closest('.tab')) return; // let tab clicks work normally
    _isDragging = true;
    _startX = e.clientX;
    _scrollStart = bar.scrollLeft;
    bar.classList.add('is-dragging');
    e.preventDefault();
  });
  document.addEventListener('mousemove', e => {
    if (!_isDragging) return;
    bar.scrollLeft = _scrollStart - (e.clientX - _startX);
  });
  document.addEventListener('mouseup', () => {
    _isDragging = false;
    bar.classList.remove('is-dragging');
  });
})();

// ── Init ──────────────────────────────────────────────────────────────────────
if (!isRulesWindow && !isWorkspacePanel) {
  checkCurrentTab();
  loadEvents();
  checkInspectorState();
  restoreLastTab(); // open on the tab the user was last on

  // Initial Home panel populate + 30s tick so session age stays fresh
  updateHomePanel();
  setInterval(updateHomePanel, 30_000);
}
const WS_HEAD_ICON_PATHS = {
  inspect: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
  screenshots: ['M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'],
  viewports: ['M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M12 18h.01'],
  metadata: ['M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z', 'M7 7h.01'],
  audit: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  analytics: ['M13 2L3 14h9l-1 8 10-12h-9l1-8z'],
  console: ['M4 17l6-6-6-6', 'M12 19h8'],
  network: ['M17 1l4 4-4 4', 'M3 11V9a4 4 0 0 1 4-4h14', 'M7 23l-4-4 4-4', 'M21 13v2a4 4 0 0 1-4 4H3'],
  headers: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
  cookies: ['M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5', 'M8.5 8.5h.01', 'M16 15.5h.01', 'M12 12h.01', 'M11 17h.01'],
  geolocation: ['M12 22s7-7.75 7-13a7 7 0 1 0-14 0c0 5.25 7 13 7 13z', 'M12 9m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'],
  environment: ['M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z', 'M4 22v-7'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
  storage: ['M4 6c0-1.66 3.58-3 8-3s8 1.34 8 3-3.58 3-8 3-8-1.34-8-3z', 'M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6', 'M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6'],
  'storage-session': ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M12 6v6l4 2'],
  clock: ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
  timestamp: ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M12 6v6l4 2'],
  'redirect-request': ['M7 17L17 7', 'M7 7h10v10'],
  'replace-string': ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'],
  'query-param': ['M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01', 'M4 7h2', 'M4 17h2', 'M18 7h2', 'M18 17h2'],
  'modify-request-body': ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M9 15h6'],
  'modify-api-response': ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
  'modify-header': ['M4 6h16', 'M4 12h16', 'M4 18h10'],
  'user-agent': ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M2 12h20'],
  'insert-scripts': ['M13 2L3 14h9l-1 8 10-12h-9l1-8z'],
  'cancel-request': ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M4.93 4.93l14.14 14.14'],
  'delay-request': ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M12 6v6l4 2'],
};

function applyWorkspaceHeaderIcon(container, iconKey, tone) {
  if (!container) return;
  const paths = WS_HEAD_ICON_PATHS[iconKey];
  if (!paths) return;
  let iconWrap = container.querySelector(':scope > .ws-head-icon');
  if (!iconWrap) {
    const textEls = Array.from(container.children).filter(el => /^(H1|H2|P)$/.test(el.tagName));
    if (textEls.length > 1) {
      const copy = document.createElement('div');
      copy.className = 'ws-head-copy';
      textEls.forEach(el => copy.appendChild(el));
      container.appendChild(copy);
    }
    iconWrap = document.createElement('span');
    iconWrap.className = 'ws-head-icon';
    iconWrap.setAttribute('aria-hidden', 'true');
    container.prepend(iconWrap);
  }
  if (tone) iconWrap.dataset.tone = tone;
  else iconWrap.removeAttribute('data-tone');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  paths.forEach(d => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  });
  iconWrap.replaceChildren(svg);
}

if (isWorkspacePanel) {
  const params = new URLSearchParams(location.search);
  const panel = params.get('panel');
  const sub = params.get('sub');
  applyWorkspaceHeaderIcon(document.querySelector('#ptsub-inspect .pt-ws-header'), 'inspect', 'emerald');
  applyWorkspaceHeaderIcon(document.querySelector('#ptsub-screenshot .pt-ws-header'), 'screenshots', 'blue');
  applyWorkspaceHeaderIcon(document.querySelector('#ptsub-responsive .pt-ws-header'), 'viewports', 'indigo');
  applyWorkspaceHeaderIcon(document.querySelector('#ptsub-meta .pt-ws-header'), 'metadata', 'amber');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-audit .pt-ws-header'), 'audit', 'emerald');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-ddl .pt-ddl-title-wrap'), 'analytics', 'violet');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-console .pt-ws-header'), 'console', 'rose');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-net .pt-net-title-wrap'), 'network', 'blue');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-headers .pt-hdr-title-wrap'), 'headers', 'cyan');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-cookies .pt-cookies-title-wrap'), 'cookies', 'amber');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-geo .pt-geo-head'), 'geolocation', 'rose');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-envmarker .pt-env-title-wrap'), 'environment', 'orange');
  applyWorkspaceHeaderIcon(document.querySelector('#panel-settings .pt-settings-title-wrap'), 'settings', 'slate');
  applyWorkspaceHeaderIcon(
    document.querySelector('#panel-ls .pt-ls-title-wrap'),
    sub === 'session' ? 'storage-session' : 'storage',
    sub === 'session' ? 'blue' : 'violet'
  );
  applyWorkspaceHeaderIcon(
    document.querySelector('#panel-time .pt-ws-header'),
    sub === 'timestamp' ? 'timestamp' : 'clock',
    sub === 'timestamp' ? 'amber' : 'blue'
  );
  if (panel && Object.hasOwn(PANEL_LABELS, panel)) {
    if (panel === 'ls') {
      syncStoreTypeUi(sub === 'session' ? 'session' : 'local');
    }
    switchToTab(panel);
    if (panel === 'pagetools' && ['inspect', 'screenshot', 'responsive', 'meta'].includes(sub)) {
      document.querySelector('#panel-pagetools .pt-subtab[data-sub="' + sub + '"]')?.click();
    }
    if (panel === 'time' && ['clock', 'timestamp'].includes(sub)) {
      document.querySelector('#panel-time .time-subtab[data-sub="' + sub + '"]')?.click();
    }
    checkCurrentTab();
    loadEvents();
  }
}

// ── Pending action handoff from context menu ──────────────────────────────
// Context-menu items can set qakit_pending_action in storage and open the
// popup. We read it here and execute once modules are wired up. Cleared
// immediately so it doesn't replay on next popup open. Flags > 10s old are
// treated as stale and ignored.
async function processPendingAction() {
  try {
    const s = await chrome.storage.local.get([
      'qakit_pending_action', 'qakit_pending_tab_id', 'qakit_pending_ts'
    ]);
    const action = s.qakit_pending_action;
    if (!action) return;

    const ageMs = Date.now() - (s.qakit_pending_ts || 0);
    // Always clear the flag so we never replay it
    await chrome.storage.local.remove([
      'qakit_pending_action', 'qakit_pending_tab_id', 'qakit_pending_ts'
    ]);
    if (ageMs > 10_000) return; // stale — ignore

    if (action === 'run-audit') {
      // Switch to Page Audit tab and kick off the scan.
      switchToTab('audit');
      // runPageAudit is exposed globally by page-audit.js (via window.initPageAudit
      // binding the click handler); we can also invoke it programmatically by
      // clicking the Run button once the tab DOM is settled.
      setTimeout(() => {
        document.getElementById('auditRunBtn')?.click();
      }, 80);
    }
  } catch (e) {
    console.warn('[QAKit] pending action failed:', e.message);
  }
}

// Defer slightly so module init (initPageAudit etc.) has wired up its handlers
if (!isRulesWindow && !isWorkspacePanel) setTimeout(processPendingAction, 120);

// ── Fix 55: floating home pill removed ─────────────────────────────────────
// ← Home in panel nav bar is the sole back navigation.

// ── Downloads permission banner ─────────────────────────────────────────────
// Shown each time the popup opens until the user grants the downloads
// permission (required for screenshot saving). Once granted, the banner
// never appears again. Dismissing hides it for the current session only.
document.addEventListener('DOMContentLoaded', () => {
  if (isRulesWindow || isWorkspacePanel) return;
  const banner      = document.getElementById('dlPermBanner');
  const enableBtn   = document.getElementById('dlPermEnableBtn');
  const dismissBtn  = document.getElementById('dlPermDismissBtn');
  if (!banner) return;

  chrome.permissions.contains({ permissions: ['downloads'] }, (has) => {
    if (has) return;
    banner.style.display = 'flex';

    enableBtn.addEventListener('click', () => {
      chrome.permissions.request({ permissions: ['downloads'] }, (granted) => {
        if (granted) {
          banner.style.display = 'none';
        } else {
          enableBtn.textContent = 'Try again';
        }
      });
    });

    dismissBtn.addEventListener('click', () => {
      banner.style.display = 'none';
    });
  });
});
