// intercept-log.js — Unified Network Intercept Log UI for all 11 Network Rule types
(() => {
  const RULE_TYPE_META = {
    'mock-response':       { label: 'Mock Response',       short: 'Mock',     tone: 'blue' },
    'modify-api-response': { label: 'Modify API Response', short: 'Mod Res',  tone: 'blue' },
    'modify-request-body': { label: 'Modify Request Body', short: 'Mod Req',  tone: 'cyan' },
    'delay-request':       { label: 'Delay Request',       short: 'Delay',    tone: 'amber' },
    'redirect-request':    { label: 'Redirect Request',    short: 'Redirect', tone: 'emerald' },
    'replace-string':      { label: 'Replace String',      short: 'Rewrite',  tone: 'emerald' },
    'query-param':         { label: 'Query Param',         short: 'Query',    tone: 'emerald' },
    'modify-header':       { label: 'Modify Headers',      short: 'Headers',  tone: 'indigo' },
    'user-agent':          { label: 'User-Agent',          short: 'UA',       tone: 'indigo' },
    'cancel-request':      { label: 'Cancel Request',      short: 'Block',    tone: 'rose' },
    'insert-scripts':      { label: 'Insert Scripts',      short: 'Script',   tone: 'violet' },
  };

  const OUTCOME_FILTERS = [
    { id: 'all',        label: 'All' },
    { id: 'mocked',     label: 'Mocked' },
    { id: 'modified',   label: 'Modified' },
    { id: 'redirected', label: 'Redirected' },
    { id: 'blocked',    label: 'Blocked' },
    { id: 'delayed',    label: 'Delayed' },
    { id: 'injected',   label: 'Scripts' },
  ];

  const state = {
    entries: [],
    pending: [],
    activeRuleCount: 0,
    rulesPaused: false,
    paused: false,
    targetOnly: false,
    search: '',
    ruleType: 'all',
    outcome: 'all',
    selectedId: null,
    detailTab: 'overview',
    pollTimer: null,
    initialized: false,
  };

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTime(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('en-US', { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
    } catch {
      return '';
    }
  }

  function splitUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      return { host: u.host, path: (u.pathname || '/') + (u.search || '') };
    } catch {
      return { host: '', path: String(rawUrl || '') };
    }
  }

  function formatOutcomeBadge(entry) {
    if (entry.ruleType === 'cancel-request' || entry.outcome === 'blocked') {
      return { text: 'Blocked', cls: 'tone-rose' };
    }
    if (entry.ruleType === 'delay-request' || entry.outcome === 'delayed') {
      const ms = entry.details?.delayMs;
      return { text: ms ? `+${ms}ms` : 'Delayed', cls: 'tone-amber' };
    }
    if (entry.ruleType === 'insert-scripts' || entry.outcome === 'injected') {
      return { text: 'Injected', cls: 'tone-violet' };
    }
    if (entry.outcome === 'redirected') {
      return { text: 'Redirected', cls: 'tone-emerald' };
    }
    if (entry.status != null && entry.status > 0) {
      const cls = entry.status >= 400 ? 'tone-rose' : entry.outcome === 'mocked' ? 'tone-blue' : 'tone-emerald';
      return { text: String(entry.status), cls };
    }
    if (entry.outcome === 'modified') {
      return { text: 'Modified', cls: 'tone-indigo' };
    }
    return { text: entry.outcome || 'Matched', cls: 'tone-slate' };
  }

  function getTargetTabId() {
    const raw = new URLSearchParams(location.search).get('target');
    const id = Number(raw);
    return Number.isFinite(id) && id > 0 ? id : null;
  }

  function filteredEntries() {
    const q = state.search.trim().toLowerCase();
    const targetTabId = state.targetOnly ? getTargetTabId() : null;
    return state.entries.filter(entry => {
      if (targetTabId && entry.tabId && entry.tabId !== targetTabId) return false;
      if (state.ruleType !== 'all' && entry.ruleType !== state.ruleType) return false;
      if (state.outcome !== 'all' && entry.outcome !== state.outcome) return false;
      if (q) {
        const hay = [
          entry.url,
          entry.ruleName,
          entry.ruleType,
          entry.method,
          entry.summary,
          entry.status != null ? String(entry.status) : '',
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function prettyJsonOrText(val) {
    if (val == null || val === '') return '';
    const str = typeof val === 'string' ? val : JSON.stringify(val, null, 2);
    try {
      return JSON.stringify(JSON.parse(str), null, 2);
    } catch {
      return str;
    }
  }

  function renderSummaryBar() {
    const bar = document.getElementById('ilogSummaryBar');
    if (!bar) return;
    const counts = { all: state.entries.length };
    state.entries.forEach(e => {
      const key = e.outcome || 'matched';
      counts[key] = (counts[key] || 0) + 1;
    });

    bar.innerHTML = OUTCOME_FILTERS.map(f => {
      const count = counts[f.id] || 0;
      const active = state.outcome === f.id;
      return (
        '<button type="button" class="ilog-pill' + (active ? ' active' : '') + '" data-outcome="' + f.id + '" data-testid="ilog-pill-' + f.id + '">' +
          '<span>' + esc(f.label) + '</span>' +
          '<span class="ilog-pill-count">' + count + '</span>' +
        '</button>'
      );
    }).join('');

    bar.querySelectorAll('.ilog-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.outcome;
        state.outcome = state.outcome === next && next !== 'all' ? 'all' : next;
        renderAll();
      });
    });
  }

  function renderList() {
    const listEl = document.getElementById('ilogList');
    if (!listEl) return;
    const rows = filteredEntries();

    if (rows.length === 0) {
      if (state.entries.length === 0) {
        const msg = state.activeRuleCount === 0
          ? 'No Network Rules are enabled yet. Create a rule to start intercepting traffic.'
          : state.rulesPaused
            ? 'Network Rules are currently paused. Resume rules to capture intercepts.'
            : state.activeRuleCount + ' active rule' + (state.activeRuleCount === 1 ? '' : 's') + ' — trigger a matching request or reload your target tab.';
        listEl.innerHTML =
          '<div class="ilog-empty" data-testid="ilog-empty">' +
            '<div class="ilog-empty-title">No intercepted requests yet</div>' +
            '<p class="ilog-empty-desc">' + esc(msg) + '</p>' +
            (state.activeRuleCount === 0
              ? '<button type="button" class="btn-accent" id="ilogCreateRuleBtn" data-testid="ilog-create-rule-btn">Create a Rule ↗</button>'
              : '') +
          '</div>';
        document.getElementById('ilogCreateRuleBtn')?.addEventListener('click', () => openRulesView('redirect-request'));
      } else {
        listEl.innerHTML =
          '<div class="ilog-empty" data-testid="ilog-empty-filtered">' +
            '<div class="ilog-empty-title">No matching intercepts</div>' +
            '<p class="ilog-empty-desc">Try clearing your search or resetting the active filters.</p>' +
            '<button type="button" class="btn-ghost" id="ilogResetFiltersBtn" data-testid="ilog-reset-filters-btn">Reset Filters</button>' +
          '</div>';
        document.getElementById('ilogResetFiltersBtn')?.addEventListener('click', () => {
          state.search = '';
          state.ruleType = 'all';
          state.outcome = 'all';
          state.targetOnly = false;
          const searchInput = document.getElementById('ilogSearch');
          if (searchInput) searchInput.value = '';
          const typeSelect = document.getElementById('ilogTypeFilter');
          if (typeSelect) typeSelect.value = 'all';
          const targetBtn = document.getElementById('ilogTargetToggle');
          if (targetBtn) targetBtn.classList.remove('active');
          renderAll();
        });
      }
      return;
    }

    listEl.innerHTML = rows.map(entry => {
      const meta = RULE_TYPE_META[entry.ruleType] || { label: entry.ruleType, short: entry.ruleType, tone: 'slate' };
      const outcome = formatOutcomeBadge(entry);
      const { host, path } = splitUrl(entry.url);
      const selected = entry.id === state.selectedId;
      return (
        '<button type="button" class="ilog-row' + (selected ? ' selected' : '') + '" data-id="' + esc(entry.id) + '" data-testid="ilog-row">' +
          '<span class="ilog-row-time">' + esc(formatTime(entry.timestamp)) + '</span>' +
          '<span class="ilog-row-method">' + esc(entry.method || 'GET') + '</span>' +
          '<span class="ilog-type-badge tone-' + esc(meta.tone) + '" title="' + esc(meta.label) + '">' + esc(meta.short) + '</span>' +
          '<span class="ilog-row-main">' +
            '<span class="ilog-row-url" title="' + esc(entry.url) + '">' + esc(path || entry.url) + '</span>' +
            '<span class="ilog-row-sub">' + esc(entry.ruleName) + (host ? ' · ' + esc(host) : '') + '</span>' +
          '</span>' +
          '<span class="ilog-outcome-badge ' + esc(outcome.cls) + '">' + esc(outcome.text) + '</span>' +
        '</button>'
      );
    }).join('');

    listEl.querySelectorAll('.ilog-row').forEach(row => {
      row.addEventListener('click', () => {
        state.selectedId = row.dataset.id;
        renderList();
        renderDetail();
      });
    });
  }

  function renderDetail() {
    const detailEl = document.getElementById('ilogDetail');
    if (!detailEl) return;
    const entry = state.entries.find(e => e.id === state.selectedId);
    if (!entry) {
      detailEl.innerHTML =
        '<div class="ilog-detail-empty" data-testid="ilog-detail-empty">' +
          '<div class="ilog-empty-title">Select an intercept</div>' +
          '<p class="ilog-empty-desc">Click any row on the left to inspect the matched rule, before/after changes, and payload.</p>' +
        '</div>';
      return;
    }

    const meta = RULE_TYPE_META[entry.ruleType] || { label: entry.ruleType, short: entry.ruleType, tone: 'slate' };
    const outcome = formatOutcomeBadge(entry);
    const details = entry.details || {};
    const payloadText = prettyJsonOrText(details.after ?? details.before ?? entry);

    let tabBody = '';
    if (state.detailTab === 'overview') {
      tabBody =
        '<dl class="ilog-kv">' +
          '<dt>Request URL</dt><dd class="ilog-mono ilog-wrap">' + esc(entry.url || '—') + '</dd>' +
          (entry.pageUrl ? '<dt>Page URL</dt><dd class="ilog-mono ilog-wrap">' + esc(entry.pageUrl) + '</dd>' : '') +
          '<dt>Matched Rule</dt><dd>' + esc(entry.ruleName) + (entry.ruleId ? ' <span class="ilog-muted">(' + esc(entry.ruleId) + ')</span>' : '') + '</dd>' +
          '<dt>Rule Type</dt><dd>' + esc(meta.label) + '</dd>' +
          '<dt>Pattern</dt><dd class="ilog-mono">' + esc(details.pattern || '*') + ' <span class="ilog-muted">(' + esc(details.matchType || 'wildcard') + ')</span></dd>' +
          '<dt>Engine</dt><dd class="ilog-mono">' + esc(entry.engine) + ' · ' + esc(entry.transport) + '</dd>' +
          '<dt>Summary</dt><dd>' + esc(entry.summary || outcome.text) + '</dd>' +
          '<dt>Timestamp</dt><dd class="ilog-mono">' + esc(entry.timestamp) + '</dd>' +
        '</dl>';
    } else if (state.detailTab === 'changes') {
      const before = prettyJsonOrText(details.before);
      const after = prettyJsonOrText(details.after);
      tabBody =
        '<div class="ilog-changes">' +
          '<div class="ilog-change-summary">' + esc(entry.summary || outcome.text) + '</div>' +
          (before ? '<div class="ilog-diff-block"><div class="ilog-diff-label">Before</div><pre class="ilog-pre">' + esc(before) + '</pre></div>' : '') +
          (after ? '<div class="ilog-diff-block"><div class="ilog-diff-label">After</div><pre class="ilog-pre">' + esc(after) + '</pre></div>' : '') +
          (!before && !after ? '<p class="ilog-empty-desc">No body or value diff captured for this rule type.</p>' : '') +
        '</div>';
    } else {
      tabBody =
        '<div class="ilog-payload-wrap">' +
          '<div class="ilog-payload-actions">' +
            '<button type="button" class="btn-ghost" id="ilogCopyPayloadBtn" data-testid="ilog-copy-payload-btn">Copy</button>' +
            '<button type="button" class="btn-ghost" id="ilogOpenJsonBtn" data-testid="ilog-open-json-btn">Open in JSON Viewer ↗</button>' +
          '</div>' +
          '<pre class="ilog-pre" data-testid="ilog-payload-pre">' + esc(payloadText) + '</pre>' +
        '</div>';
    }

    detailEl.innerHTML =
      '<div class="ilog-detail-head">' +
        '<div class="ilog-detail-title-row">' +
          '<span class="ilog-type-badge tone-' + esc(meta.tone) + '">' + esc(meta.label) + '</span>' +
          '<span class="ilog-outcome-badge ' + esc(outcome.cls) + '">' + esc(outcome.text) + '</span>' +
        '</div>' +
        '<h3 class="ilog-detail-rule-name">' + esc(entry.ruleName) + '</h3>' +
        '<div class="ilog-detail-actions">' +
          (entry.ruleId ? '<button type="button" class="btn-ghost" id="ilogEditRuleBtn" data-testid="ilog-edit-rule-btn">Edit Rule ↗</button>' : '') +
          (entry.ruleId ? '<button type="button" class="btn-ghost" id="ilogDisableRuleBtn" data-testid="ilog-disable-rule-btn">Disable Rule</button>' : '') +
          '<button type="button" class="btn-ghost" id="ilogCopyUrlBtn" data-testid="ilog-copy-url-btn">Copy URL</button>' +
        '</div>' +
      '</div>' +
      '<div class="ilog-detail-tabs" role="tablist">' +
        '<button type="button" role="tab" class="ilog-tab' + (state.detailTab === 'overview' ? ' active' : '') + '" data-tab="overview">Overview</button>' +
        '<button type="button" role="tab" class="ilog-tab' + (state.detailTab === 'changes' ? ' active' : '') + '" data-tab="changes">Changes</button>' +
        '<button type="button" role="tab" class="ilog-tab' + (state.detailTab === 'payload' ? ' active' : '') + '" data-tab="payload">Payload</button>' +
      '</div>' +
      '<div class="ilog-detail-body">' + tabBody + '</div>';

    detailEl.querySelectorAll('.ilog-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        state.detailTab = tab.dataset.tab;
        renderDetail();
      });
    });

    document.getElementById('ilogCopyUrlBtn')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(entry.url || '').catch(() => {});
    });

    document.getElementById('ilogCopyPayloadBtn')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(payloadText).catch(() => {});
    });

    document.getElementById('ilogOpenJsonBtn')?.addEventListener('click', async () => {
      try {
        await chrome.storage.local.set({ qakit_json_viewer_input: payloadText });
      } catch (_) {}
      const url = chrome.runtime.getURL('json-diff-tool.html');
      chrome.tabs?.create ? chrome.tabs.create({ url }) : window.open(url, '_blank');
    });

    document.getElementById('ilogEditRuleBtn')?.addEventListener('click', () => {
      openRulesView(entry.ruleType);
    });

    document.getElementById('ilogDisableRuleBtn')?.addEventListener('click', async () => {
      if (!entry.ruleId) return;
      const btn = document.getElementById('ilogDisableRuleBtn');
      try {
        await chrome.runtime.sendMessage({ action: 'TOGGLE_UNIFIED_RULE', id: entry.ruleId, enabled: false });
        if (btn) {
          btn.textContent = 'Disabled ✓';
          btn.disabled = true;
        }
      } catch (_) {}
    });
  }

  function openRulesView(ruleType) {
    const hash = '#rules/' + (RULE_TYPE_META[ruleType] ? ruleType : 'redirect-request');
    if (window.parent && window.parent !== window) {
      window.parent.location.hash = hash;
    } else {
      chrome.tabs?.create?.({ url: chrome.runtime.getURL('workspace.html') + hash });
    }
  }

  function updatePauseButton() {
    const btn = document.getElementById('ilogPauseBtn');
    if (!btn) return;
    if (state.paused) {
      btn.classList.add('is-paused');
      btn.textContent = state.pending.length > 0 ? `▶ Resume (+${state.pending.length})` : '▶ Resume';
    } else {
      btn.classList.remove('is-paused');
      btn.textContent = '● Live';
    }
  }

  function renderAll() {
    updatePauseButton();
    renderSummaryBar();
    renderList();
    renderDetail();
  }

  async function refreshFromBackground() {
    try {
      const res = await chrome.runtime.sendMessage({ action: 'GET_INTERCEPT_LOG' });
      if (!res?.ok) return;
      state.entries = Array.isArray(res.entries) ? res.entries : [];
      state.activeRuleCount = Number(res.activeRuleCount || 0);
      state.rulesPaused = !!res.paused;
      if (!state.selectedId && state.entries.length > 0) {
        state.selectedId = state.entries[0].id;
      }
      renderAll();
    } catch (_) {}
  }

  function initInterceptLog() {
    const panel = document.getElementById('panel-intercept-log');
    if (!panel || state.initialized) return;
    state.initialized = true;

    const typeSelect = document.getElementById('ilogTypeFilter');
    if (typeSelect) {
      typeSelect.innerHTML = '<option value="all">All Rule Types (11)</option>' +
        Object.entries(RULE_TYPE_META)
          .map(([id, m]) => '<option value="' + esc(id) + '">' + esc(m.label) + '</option>')
          .join('');
      typeSelect.addEventListener('change', () => {
        state.ruleType = typeSelect.value;
        renderAll();
      });
    }

    document.getElementById('ilogSearch')?.addEventListener('input', e => {
      state.search = e.target.value;
      renderAll();
    });

    document.getElementById('ilogPauseBtn')?.addEventListener('click', () => {
      state.paused = !state.paused;
      if (!state.paused && state.pending.length > 0) {
        state.entries = [...state.pending, ...state.entries].slice(0, 500);
        state.pending = [];
      }
      renderAll();
    });

    const targetToggle = document.getElementById('ilogTargetToggle');
    if (targetToggle) {
      const hasTarget = Boolean(getTargetTabId());
      targetToggle.hidden = !hasTarget;
      targetToggle.addEventListener('click', () => {
        state.targetOnly = !state.targetOnly;
        targetToggle.classList.toggle('active', state.targetOnly);
        renderAll();
      });
    }

    document.getElementById('ilogExportBtn')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(filteredEntries(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qakit-intercept-log-' + Date.now() + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    document.getElementById('ilogClearBtn')?.addEventListener('click', async () => {
      state.entries = [];
      state.pending = [];
      state.selectedId = null;
      await chrome.runtime.sendMessage({ action: 'CLEAR_INTERCEPT_LOG' }).catch(() => {});
      renderAll();
    });

    chrome.runtime.onMessage.addListener(msg => {
      if (msg?.action !== 'INTERCEPT_LOG_ADDED' || !msg.entry) return;
      if (state.paused) {
        state.pending.unshift(msg.entry);
        updatePauseButton();
        return;
      }
      state.entries.unshift(msg.entry);
      if (state.entries.length > 500) state.entries.length = 500;
      if (!state.selectedId) state.selectedId = msg.entry.id;
      renderAll();
    });

    refreshFromBackground();
    // Poll DNR getMatchedRules() periodically while the Intercept Log panel is open
    state.pollTimer = setInterval(() => {
      if (!document.hidden && panel.classList.contains('active')) {
        refreshFromBackground();
      }
    }, 2500);
  }

  window.initInterceptLog = initInterceptLog;
  window.refreshInterceptLog = refreshFromBackground;
})();
