// envmarker.js — QAKit
// Environment Marker panel: collapsed-row layout, drag reorder, position rules.

const ENV_STORAGE_KEY = 'qakit_env_marker_envs';

const DEFAULT_ENVS = [
  { id: 'staging', name: '🟠 STAGING',    pattern: 'regex:staging|stg',          color: '#ea580c', textColor: '#ffffff', fontSize: 'auto', position: 'top',    variant: 'bar', opacity: 85, enabled: true },
  { id: 'uat',     name: '🔵 UAT',        pattern: 'regex:uat|preprod|pre-prod', color: '#2563eb', textColor: '#ffffff', fontSize: 'auto', position: 'top',    variant: 'bar', opacity: 85, enabled: true },
  { id: 'dev',     name: '🔴 DEV',        pattern: 'regex:localhost|127\\.0\\.0\\.1|\\.dev\\.|dev\\.', color: '#dc2626', textColor: '#ffffff', fontSize: 'auto', position: 'bottom', variant: 'bar', opacity: 85, enabled: true },
  { id: 'prod',    name: '🟢 PRODUCTION', pattern: 'regex:^https?://(www|app)\\.', color: '#16a34a', textColor: '#ffffff', fontSize: 'auto', position: 'top',    variant: 'bar', opacity: 90, enabled: false },
];

async function loadEnvs() {
  const s = await chrome.storage.local.get(ENV_STORAGE_KEY);
  if (Array.isArray(s[ENV_STORAGE_KEY])) return s[ENV_STORAGE_KEY];
  await saveEnvs(DEFAULT_ENVS);
  return DEFAULT_ENVS.slice();
}

async function saveEnvs(envs) {
  await chrome.storage.local.set({ [ENV_STORAGE_KEY]: envs });
  try { chrome.runtime.sendMessage({ action: 'REFRESH_ENV_MARKERS' }).catch(() => {}); } catch(_) {}
}

function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function normalizeEnvName(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}

// Returns '' when valid, or a user-facing error message when blank or duplicate.
function validateEnvName(name, envs, selfIdx) {
  const norm = normalizeEnvName(name);
  if (!norm) return 'Name is required';
  const duplicate = envs.some((e, i) => i !== selfIdx && normalizeEnvName(e.name) === norm);
  if (duplicate) return 'Name already exists';
  return '';
}

function uniqueDefaultEnvName(envs) {
  const base = '🏷 NEW ENV';
  const existing = new Set(envs.map(e => normalizeEnvName(e.name)));
  if (!existing.has(normalizeEnvName(base))) return base;
  let n = 2;
  while (existing.has(normalizeEnvName(base + ' ' + n))) n++;
  return base + ' ' + n;
}

const ENV_COLOR_PALETTE = [
  '#7c3aed', '#0891b2', '#db2777', '#d97706', '#0d9488',
  '#4f46e5', '#be123c', '#0284c7', '#65a30d', '#9333ea',
  '#ea580c', '#2563eb', '#dc2626', '#16a34a',
];

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
    .toString(16).padStart(2, '0');
  return '#' + f(0) + f(8) + f(4);
}

function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (h.length !== 6) return null;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function minColorDistance(hex, usedList) {
  const rgb = hexToRgb(hex);
  if (!rgb || !usedList.length) return Infinity;
  let min = Infinity;
  for (const u of usedList) {
    const urgb = hexToRgb(u);
    if (!urgb) continue;
    const d = Math.hypot(rgb[0] - urgb[0], rgb[1] - urgb[1], rgb[2] - urgb[2]);
    if (d < min) min = d;
  }
  return min;
}

// Pick a random high-contrast color (with white text) that is distinct from all existing colors.
function pickRandomEnvColor(envs) {
  const usedList = (envs || []).map(e => String(e.color || '').toLowerCase()).filter(Boolean);
  const used = new Set(usedList);
  const available = ENV_COLOR_PALETTE.filter(c => !used.has(c));
  if (available.length) {
    const distinct = available.filter(c => minColorDistance(c, usedList) >= 60);
    const pool = distinct.length ? distinct : available;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  // All palette colors are used: sample random HSL candidates and pick the most distinct unused one.
  let best = null;
  let bestDist = -1;
  for (let i = 0; i < 40; i++) {
    const h = Math.floor(Math.random() * 360);
    const s = 65 + Math.floor(Math.random() * 21);
    const l = 38 + Math.floor(Math.random() * 15);
    const candidate = hslToHex(h, s, l);
    if (used.has(candidate)) continue;
    const dist = minColorDistance(candidate, usedList);
    if (dist > bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  if (best) return best;
  // Deterministic fallback guaranteed not to collide with used colors
  for (let h = 0; h < 360; h += 7) {
    const candidate = hslToHex(h, 75, 45);
    if (!used.has(candidate)) return candidate;
  }
  return '#6b7280';
}

// Position options per variant. Bar → only top/bottom. Pill/ribbon → only corners.
function positionOptionsFor(variant) {
  if (variant === 'bar') {
    return [['top', 'Top'], ['bottom', 'Bottom']];
  }
  return [
    ['top-left',     'Top-Left'],
    ['top-right',    'Top-Right'],
    ['bottom-left',  'Bottom-Left'],
    ['bottom-right', 'Bottom-Right'],
  ];
}

// Coerce position to be valid for the chosen variant
function coercePosition(variant, position) {
  const valid = positionOptionsFor(variant).map(p => p[0]);
  if (valid.includes(position)) return position;
  if (variant === 'bar') return position && position.includes('bottom') ? 'bottom' : 'top';
  return 'top-right';
}

async function renderEnvMarkerPanel() {
  const list = document.getElementById('envmarkerList');
  if (!list) return;
  const envs = await loadEnvs();
  list.replaceChildren();
  if (envs.length === 0) {
    list.innerHTML = '<div class="empty" style="padding:20px 12px"><div class="empty-icon">🏷</div><div class="empty-text">No environments configured. Click "+ Add" above.</div></div>';
    return;
  }

  envs.forEach((env, idx) => {
    const opacityVal = env.opacity != null ? env.opacity : 90;
    const wrapper = document.createElement('div');
    wrapper.className = 'env-row' + (env._expanded ? ' expanded' : '');
    wrapper.draggable = true;
    wrapper.dataset.idx = idx;
    wrapper.dataset.testid = 'env-row';
    wrapper.style.cssText = 'overflow:hidden';

    wrapper.innerHTML =
      // ── Collapsed row ─────────────────────────────────────────────────
      '<div class="env-row-header" data-testid="env-row-header" style="display:flex;align-items:center;gap:7px;padding:7px 9px;cursor:pointer;user-select:none">' +
        '<span class="env-drag" style="color:var(--muted);cursor:grab;font-size:12px;flex-shrink:0;padding:0 2px" title="Drag to reorder">⠿</span>' +
        '<input type="checkbox" class="env-enabled" data-testid="env-enabled" ' + (env.enabled ? 'checked' : '') + ' style="accent-color:var(--accent);cursor:pointer;flex-shrink:0" />' +
        '<span class="env-row-name" style="flex-shrink:0;font-size:11px;font-weight:700;color:var(--text);min-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escHtml(env.name) + '</span>' +
        '<span style="flex:1;min-width:0;display:flex">' +
          '<span class="env-row-pattern" style="max-width:100%;color:var(--muted);font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + escHtml(env.pattern) + '">' + escHtml(env.pattern) + '</span>' +
        '</span>' +
        '<span class="env-variant-pill">' + escHtml(env.variant || 'bar') + '</span>' +
        '<span class="env-row-swatch" style="display:inline-block;width:18px;height:18px;border-radius:5px;border:1px solid rgba(0,0,0,.12);background:' + escHtml(env.color) + ';opacity:' + (opacityVal/100) + ';flex-shrink:0" title="Color"></span>' +
        '<span class="env-row-toggle" style="color:var(--muted);font-size:11px;flex-shrink:0;width:12px;text-align:center">' + (env._expanded ? '▾' : '▸') + '</span>' +
        '<button class="btn-ghost env-delete" data-testid="env-delete" style="padding:2px 5px;font-size:9px;color:var(--warn);border-color:var(--warn);flex-shrink:0" title="Delete" aria-label="Delete environment">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>' +
        '</button>' +
      '</div>' +
      // ── Expanded editor ───────────────────────────────────────────────
      '<div class="env-row-body" data-testid="env-row-body" style="display:' + (env._expanded ? 'block' : 'none') + ';padding:8px 10px;background:var(--surface);border-top:1px solid var(--border)">' +
        '<div style="display:grid;grid-template-columns:1fr 1.4fr;gap:5px;margin-bottom:5px">' +
          '<label style="font-size:8.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px"><span>Name <span style="color:var(--warn)">*</span></span>' +
            '<input type="text" class="env-name net-input" data-testid="env-name-input" value="' + escHtml(env.name) + '" required style="font-size:10px;padding:4px 6px">' +
            '<span class="env-name-error" data-testid="env-name-error" style="display:none;font-size:8px;color:var(--warn);line-height:1.2"></span>' +
          '</label>' +
          '<label style="font-size:8.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px"><span>URL patterns (comma-separated, host or <code>regex:</code>) <span style="color:var(--warn)">*</span></span>' +
            '<input type="text" class="env-pattern net-input" data-testid="env-pattern-input" value="' + escHtml(env.pattern) + '" placeholder="*.staging.example.com, *.qa.example.com or regex:uat" required style="font-size:10px;padding:4px 6px;font-family:monospace">' +
            '<span class="env-pattern-error" data-testid="env-pattern-error" style="display:none;font-size:8px;color:var(--warn);line-height:1.2"></span>' +
          '</label>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1.2fr 1fr 1fr;gap:5px;margin-bottom:6px">' +
          '<label style="font-size:8.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px">Variant' +
            '<select class="env-variant net-select" data-testid="env-variant-select" style="font-size:10px;padding:3px 4px">' +
              ['bar','pill','ribbon'].map(v => '<option value="' + v + '"' + (env.variant === v ? ' selected' : '') + '>' + v + '</option>').join('') +
            '</select>' +
          '</label>' +
          '<label style="font-size:8.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px">Position' +
            '<select class="env-position net-select" data-testid="env-position-select" style="font-size:10px;padding:3px 4px">' +
              positionOptionsFor(env.variant).map(([v, label]) => '<option value="' + v + '"' + (env.position === v ? ' selected' : '') + '>' + label + '</option>').join('') +
            '</select>' +
          '</label>' +
          '<label style="font-size:8.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px">Size' +
            '<select class="env-fontsize net-select" data-testid="env-fontsize-select" style="font-size:10px;padding:3px 4px">' +
              ['auto','small','large'].map(s => '<option value="' + s + '"' + (env.fontSize === s ? ' selected' : '') + '>' + s + '</option>').join('') +
            '</select>' +
          '</label>' +
          '<label style="font-size:8.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px">Color' +
            '<input type="color" class="env-color" data-testid="env-color-input" value="' + env.color + '" style="width:100%;height:24px;padding:0;border:1px solid var(--border);border-radius:3px;cursor:pointer">' +
          '</label>' +
        '</div>' +
        '<label style="font-size:8.5px;color:var(--muted);display:flex;align-items:center;gap:8px">' +
          '<span style="flex-shrink:0">Opacity</span>' +
          '<input type="range" min="20" max="100" step="5" class="env-opacity" data-testid="env-opacity-input" value="' + opacityVal + '" style="flex:1;accent-color:var(--accent);cursor:pointer">' +
          '<span class="env-opacity-val" style="font-family:monospace;width:32px;text-align:right;color:var(--text);font-weight:700">' + opacityVal + '%</span>' +
        '</label>' +
      '</div>';

    // ── Wire interactions ───────────────────────────────────────────────
    const headerEl = wrapper.querySelector('.env-row-header');
    const bodyEl = wrapper.querySelector('.env-row-body');
    const toggleEl = wrapper.querySelector('.env-row-toggle');

    headerEl.addEventListener('click', (e) => {
      // Don't toggle when clicking inside controls
      if (e.target.closest('input, button, .env-drag')) return;
      env._expanded = !env._expanded;
      bodyEl.style.display = env._expanded ? 'block' : 'none';
      toggleEl.textContent = env._expanded ? '▾' : '▸';
      wrapper.classList.toggle('expanded', env._expanded);
    });

    const headerNameEl = wrapper.querySelector('.env-row-name');
    const headerPatternEl = wrapper.querySelector('.env-row-pattern');
    const nameInput = wrapper.querySelector('.env-name');
    const nameErrorEl = wrapper.querySelector('.env-name-error');
    const patternInput = wrapper.querySelector('.env-pattern');
    const patternErrorEl = wrapper.querySelector('.env-pattern-error');

    const applyNameValidation = (err) => {
      if (nameErrorEl) {
        nameErrorEl.textContent = err;
        nameErrorEl.style.display = err ? 'block' : 'none';
      }
      if (nameInput) {
        nameInput.style.borderColor = err ? 'var(--warn)' : '';
      }
    };

    const validateEnvPattern = (raw) => {
      const cleaned = String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
      return cleaned.length === 0 ? 'URL pattern is required' : '';
    };

    const applyPatternValidation = (err) => {
      if (patternErrorEl) {
        patternErrorEl.textContent = err;
        patternErrorEl.style.display = err ? 'block' : 'none';
      }
      if (patternInput) {
        patternInput.style.borderColor = err ? 'var(--warn)' : '';
      }
    };

    const refresh = async () => {
      const current = await loadEnvs();
      const target = current[idx];
      if (!target) return;
      const rawName = nameInput ? nameInput.value : target.name;
      const nameErr = validateEnvName(rawName, current, idx);
      applyNameValidation(nameErr);

      const rawPattern = patternInput ? patternInput.value : target.pattern;
      const patternErr = validateEnvPattern(rawPattern);
      applyPatternValidation(patternErr);

      target.enabled  = wrapper.querySelector('.env-enabled').checked;
      if (!nameErr) {
        target.name = rawName.trim();
        if (nameInput && nameInput.value !== target.name) nameInput.value = target.name;
        if (headerNameEl) headerNameEl.textContent = target.name;
        env.name = target.name;
      }
      if (!patternErr) {
        target.pattern = rawPattern.trim();
        if (patternInput && patternInput.value !== target.pattern) patternInput.value = target.pattern;
        if (headerPatternEl) {
          headerPatternEl.textContent = target.pattern;
          headerPatternEl.title = target.pattern;
        }
        env.pattern = target.pattern;
      }
      const newVariant = wrapper.querySelector('.env-variant').value;
      const oldVariant = target.variant;
      target.variant  = newVariant;
      target.fontSize = wrapper.querySelector('.env-fontsize').value;
      target.color    = wrapper.querySelector('.env-color').value;
      target.opacity  = parseInt(wrapper.querySelector('.env-opacity').value, 10);
      // Position depends on variant — coerce if variant changed
      target.position = coercePosition(newVariant, wrapper.querySelector('.env-position').value);
      current[idx] = target;
      await saveEnvs(current);
      // Re-render only if variant changed (positions need to update dropdown)
      if (oldVariant !== newVariant) {
        target._expanded = true;
        renderEnvMarkerPanel();
      }
    };

    nameInput?.addEventListener('input', () => {
      const err = validateEnvName(nameInput.value, envs, idx);
      applyNameValidation(err);
      if (!err) {
        if (headerNameEl) headerNameEl.textContent = nameInput.value;
        env.name = nameInput.value;
      }
    });

    patternInput?.addEventListener('input', () => {
      const err = validateEnvPattern(patternInput.value);
      applyPatternValidation(err);
    });

    wrapper.querySelector('.env-enabled').addEventListener('change', refresh);
    ['.env-name', '.env-pattern', '.env-variant', '.env-position', '.env-fontsize', '.env-color'].forEach(sel => {
      wrapper.querySelector(sel)?.addEventListener('change', refresh);
    });
    const opSlider = wrapper.querySelector('.env-opacity');
    const opLabel  = wrapper.querySelector('.env-opacity-val');
    opSlider?.addEventListener('input', () => { opLabel.textContent = opSlider.value + '%'; });
    opSlider?.addEventListener('change', refresh);

    wrapper.querySelector('.env-delete').addEventListener('click', async (e) => {
      e.stopPropagation();
      const confirmed = await confirmEnvAction({
        title: 'Delete Environment',
        message: `Are you sure you want to delete "${env.name}"?`,
        confirmLabel: 'Delete',
      });
      if (!confirmed) return;
      const current = await loadEnvs();
      current.splice(idx, 1);
      await saveEnvs(current);
      renderEnvMarkerPanel();
    });

    // ── Drag & drop reorder ─────────────────────────────────────────────
    // Guard: don't initiate drag when user interacts with form controls (Fix 66)
    wrapper.addEventListener('mousedown', (e) => {
      if (e.target.closest('input, select, textarea, button')) {
        wrapper.draggable = false;
      } else {
        wrapper.draggable = true;
      }
    });
    wrapper.addEventListener('dragstart', (e) => {
      if (!wrapper.draggable) { e.preventDefault(); return; }
      wrapper.style.opacity = '0.4';
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(idx));
    });
    wrapper.addEventListener('dragend', () => { wrapper.style.opacity = '1'; });
    wrapper.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      wrapper.style.borderTop = '2px solid var(--accent)';
    });
    wrapper.addEventListener('dragleave', () => { wrapper.style.borderTop = ''; });
    wrapper.addEventListener('drop', async (e) => {
      e.preventDefault();
      wrapper.style.borderTop = '';
      const fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
      const toIdx = parseInt(wrapper.dataset.idx, 10);
      if (fromIdx === toIdx) return;
      const current = await loadEnvs();
      const [moved] = current.splice(fromIdx, 1);
      current.splice(toIdx, 0, moved);
      await saveEnvs(current);
      renderEnvMarkerPanel();
    });

    list.appendChild(wrapper);
  });
}

function confirmEnvAction({ title, message, confirmLabel }) {
  const overlay = document.getElementById('envConfirmOverlay');
  const titleEl = document.getElementById('envConfirmTitle');
  const msgEl = document.getElementById('envConfirmMessage');
  const okBtn = document.getElementById('envConfirmOk');
  const cancelBtn = document.getElementById('envConfirmCancel');
  if (!overlay || !okBtn || !cancelBtn) return Promise.resolve(false);

  if (titleEl) titleEl.textContent = title || 'Confirm Action';
  if (msgEl) msgEl.textContent = message || '';
  okBtn.textContent = confirmLabel || 'Confirm';
  overlay.style.display = 'flex';
  okBtn.focus();

  return new Promise(resolve => {
    const close = result => {
      overlay.style.display = 'none';
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKey);
      resolve(result);
    };
    const onOk = () => close(true);
    const onCancel = () => close(false);
    const onBackdrop = e => { if (e.target === overlay) close(false); };
    const onKey = e => { if (e.key === 'Escape') close(false); };
    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    overlay.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);
  });
}

window.confirmEnvAction = confirmEnvAction;

window.initEnvMarker = function() {
  renderEnvMarkerPanel();

  // Add new at the top + auto-expand
  document.getElementById('envmarkerAddBtn')?.addEventListener('click', async () => {
    const envs = await loadEnvs();
    const newEnv = {
      id: 'env-' + Date.now(),
      name: uniqueDefaultEnvName(envs),
      pattern: '',
      color: pickRandomEnvColor(envs),
      textColor: '#ffffff',
      fontSize: 'auto',
      position: 'top',
      variant: 'bar',
      opacity: 85,
      enabled: true,
      _expanded: true,
    };
    envs.unshift(newEnv); // ← new at top, not at bottom
    await saveEnvs(envs);
    renderEnvMarkerPanel();
  });

  document.getElementById('envmarkerResetBtn')?.addEventListener('click', async () => {
    const confirmed = await confirmEnvAction({
      title: 'Reset Environments',
      message: 'Reset to default environments? This will delete your customisations.',
      confirmLabel: 'Reset',
    });
    if (!confirmed) return;
    await saveEnvs(DEFAULT_ENVS.slice());
    renderEnvMarkerPanel();
  });
};
