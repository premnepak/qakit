// pagetools.js — QAKit
// Page Kit tab logic: Inspector, Ruler, Responsive, Screenshot.

const VP_STORAGE_KEY = 'qakit_viewport_presets';
const VP_MAX_SELECTED = 6;

const DEFAULT_VIEWPORTS = [
  { id: 'vs', name: 'Mobile S',  w: 375,  h: 667,  selected: true  },
  { id: 'vl', name: 'Mobile L',  w: 414,  h: 896,  selected: true  },
  { id: 'vt', name: 'Tablet',    w: 768,  h: 1024, selected: true  },
  { id: 'vd', name: 'Desktop',   w: 1280, h: 800,  selected: true  },
  { id: 'vw', name: 'Wide',      w: 1440, h: 900,  selected: true  },
  { id: 'vx', name: 'Full HD',   w: 1920, h: 1080, selected: false },
];

window.initPageTools = function () {
  // Ensure showLsToast is always available (defined in popup.js but loaded after pagetools.js)
  function toast(msg, isErr) {
    if (typeof showLsToast === 'function') showLsToast(msg, isErr);
    else if (typeof window.showLsToast === 'function') window.showLsToast(msg, isErr);
  }

  // ── Sub-tab switching ─────────────────────────────────────────────────────
  // Scope to this panel only — do NOT use a global .pt-subtab selector here.
  // Time/Utils/Tools panels also use .pt-subtab on their sub-tab buttons, and
  // a global querySelectorAll would strip .active from them on every click.
  const ptPanel = document.getElementById('panel-pagetools');
  ptPanel?.querySelectorAll('.pt-subtab').forEach(btn => {
    btn.addEventListener('click', () => {
      ptPanel.querySelectorAll('.pt-subtab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.pt-sub').forEach(p => {
        p.style.display = 'none'; p.classList.remove('active');
      });
      btn.classList.add('active');
      const panel = document.getElementById('ptsub-' + btn.dataset.sub);
      if (panel) { panel.style.display = 'flex'; panel.classList.add('active'); }
      // Update panel nav title to reflect active sub-tab (Fix 40)
      const subLabels = { inspect: 'Element Inspector', screenshot: 'Screenshots', responsive: 'Responsive Preview', meta: 'Page Metadata' };
      const titleEl = document.getElementById('panelNavTitle-pagetools');
      if (titleEl && subLabels[btn.dataset.sub]) titleEl.textContent = subLabels[btn.dataset.sub];
    });
  });

  // ── Shared helpers ────────────────────────────────────────────────────────
  async function getActiveTab() {
    return window.qakitGetTargetTab();
  }

  async function injectAndRun(tabId, func, args) {
    await chrome.runtime.sendMessage({ action: 'INJECT_PAGE_SCRIPTS', tabId });
    return chrome.scripting.executeScript({
      target: { tabId }, world: 'MAIN', func, args: args || []
    });
  }

  // ── Quick Actions ─────────────────────────────────────────────────────────
  const _qa = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
  _qa('pt-openAuditBtn',   () => { if (typeof switchToTab === 'function') switchToTab('audit'); });
  _qa('pt-openConsoleBtn', () => { if (typeof switchToTab === 'function') switchToTab('console'); });
  _qa('pt-openMetaBtn',    () => document.querySelector('.pt-subtab[data-sub="meta"]')?.click());
  _qa('pt-openDdlBtn',     () => { if (typeof switchToTab === 'function') switchToTab('ddl'); });
  _qa('pt-openNetBtn',     () => { if (typeof switchToTab === 'function') switchToTab('net'); });
  _qa('pt-openLsBtn',      () => { if (typeof switchToTab === 'function') switchToTab('ls'); });
  _qa('pt-openCookiesBtn', () => { if (typeof switchToTab === 'function') switchToTab('cookies'); });
  _qa('pt-openGeoBtn',     () => { if (typeof switchToTab === 'function') switchToTab('geo'); });

  // ═══════════════════════════════════════════════════════════════════════════
  // INSPECTOR + SPACING — uniform pt-tool-btn with active toggle
  // ═══════════════════════════════════════════════════════════════════════════
  const inspectBtn = document.getElementById('pt-inspectBtn');
  const spacingBtn = document.getElementById('pt-spacingBtn');

  // Keep in sync with hidden header buttons (which popup.js manages)
  function syncToolBtns() {
    const iOn = document.getElementById('inspectBtn')?.classList.contains('active');
    const sOn = document.getElementById('spacingBtn')?.classList.contains('active');
    inspectBtn?.classList.toggle('active', !!iOn);
    spacingBtn?.classList.toggle('active', !!sOn);
  }

  const _origUpdate = window.updateInspectorBtns;
  window.updateInspectorBtns = function () {
    if (typeof _origUpdate === 'function') _origUpdate();
    syncToolBtns();
  };
  setTimeout(syncToolBtns, 80);

  inspectBtn?.addEventListener('click', () => {
    document.getElementById('inspectBtn')?.click();
    setTimeout(syncToolBtns, 50);
  });

  spacingBtn?.addEventListener('click', () => {
    document.getElementById('spacingBtn')?.click();
    setTimeout(syncToolBtns, 50);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // RULER
  // ═══════════════════════════════════════════════════════════════════════════
  let rulerActive = false;
  const rulerBtn = document.getElementById('pt-rulerBtn');

  async function toggleRuler() {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    if (rulerActive) {
      await injectAndRun(tab.id, () => window.__qkitStopRuler?.());
      rulerActive = false;
    } else {
      await window.qakitFocusTarget(tab);
      await injectAndRun(tab.id, () => window.__qkitStartRuler?.());
      rulerActive = true;
      toast('📏 Ruler ON — click to set point · Esc to close');
      window.qakitClosePopup();
    }
    rulerBtn?.classList.toggle('active', rulerActive);
  }

  rulerBtn?.addEventListener('click', toggleRuler);

  // ── In-page Annotation ────────────────────────────────────────────────────
  const annotateBtn = document.getElementById('pt-annotateBtn');
  let annotateActive = false;

  async function toggleAnnotate() {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url?.startsWith('http')) {
      toast('Navigate to a webpage first', true); return;
    }
    if (annotateActive) {
      await injectAndRun(tab.id, () => window.__qkitCloseAnnotation?.());
      annotateActive = false;
      annotateBtn?.classList.remove('active');
    } else {
      await window.qakitFocusTarget(tab);
      await injectAndRun(tab.id, () => window.__qkitStartAnnotation?.());
      annotateActive = true;
      annotateBtn?.classList.add('active');
      toast('✏ Draw on the page · 📸 in toolbar to capture · Esc to exit');
      window.qakitClosePopup();
    }
  }

  annotateBtn?.addEventListener('click', toggleAnnotate);

  // ═══════════════════════════════════════════════════════════════════════════
  // RESPONSIVE VIEWPORTS — custom list with checkboxes, max 5 selected
  // ═══════════════════════════════════════════════════════════════════════════
  let viewports = [...DEFAULT_VIEWPORTS];

  async function loadViewports() {
    try {
      const s = await chrome.storage.local.get(VP_STORAGE_KEY);
      if (s[VP_STORAGE_KEY] && Array.isArray(s[VP_STORAGE_KEY]) && s[VP_STORAGE_KEY].length) {
        viewports = s[VP_STORAGE_KEY];
      }
    } catch (_) {}
  }

  async function saveViewports() {
    try {
      await chrome.storage.local.set({ [VP_STORAGE_KEY]: viewports });
    } catch (_) {}
  }

  function sortViewports() {
    viewports.sort((a, b) => a.w !== b.w ? a.w - b.w : a.h - b.h);
  }

  function vpSvg(kind) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const paths = {
      mobile:  ['M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M12 18h.01'],
      tablet:  ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M12 17h.01'],
      desktop: ['M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M8 21h8', 'M12 17v4'],
      rotate:  ['M1 4v6h6', 'M3.51 15a9 9 0 1 0 2.13-9.36L1 10'],
      remove:  ['M18 6L6 18', 'M6 6l12 12'],
    };
    (paths[kind] || paths.desktop).forEach(d => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  function renderViewportList() {
    const list = document.getElementById('vpPresetList');
    if (!list) return;
    sortViewports();
    const selectedCount = viewports.filter(v => v.selected).length;
    const badge = document.getElementById('vpSelectedBadge');
    if (badge) {
      badge.textContent = selectedCount + ' / ' + VP_MAX_SELECTED;
      badge.classList.toggle('has-sel', selectedCount > 0);
    }
    list.replaceChildren();

    viewports.forEach((vp, idx) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'vp-item' + (vp.selected ? ' vp-item-checked' : '');

      // Checkbox
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = vp.selected; cb.id = 'vpcb-' + idx;
      cb.addEventListener('change', async () => {
        const nowSel = viewports.filter(v => v.selected).length;
        if (cb.checked && nowSel >= VP_MAX_SELECTED) {
          cb.checked = false;
          toast('Maximum ' + VP_MAX_SELECTED + ' viewports can be selected', true); return;
        }
        viewports[idx].selected = cb.checked;
        await saveViewports(); renderViewportList();
      });

      // Device icon
      const devKind = vp.w < 640 ? 'mobile' : vp.w < 1024 ? 'tablet' : 'desktop';
      const devBadge = document.createElement('span');
      devBadge.className = 'vp-dev-icon';
      devBadge.dataset.dev = devKind;
      devBadge.title = devKind.charAt(0).toUpperCase() + devKind.slice(1) + ' preset';
      devBadge.appendChild(vpSvg(devKind));

      // Editable name
      const nameIn = document.createElement('input');
      nameIn.className = 'vp-name-in';
      nameIn.value = vp.name;
      nameIn.title = 'Click to edit name';
      nameIn.addEventListener('change', async () => {
        const v = nameIn.value.trim();
        if (v) { viewports[idx].name = v; await saveViewports(); renderViewportList(); }
      });

      // Dimensions pill
      const dimsWrap = document.createElement('div');
      dimsWrap.className = 'vp-dims';

      const wIn = document.createElement('input');
      wIn.type = 'number'; wIn.className = 'vp-dim-in'; wIn.value = vp.w; wIn.min = 100; wIn.max = 3840;
      wIn.title = 'Click to edit width';
      wIn.addEventListener('change', async () => {
        const v = parseInt(wIn.value);
        if (v >= 100) { viewports[idx].w = v; await saveViewports(); renderViewportList(); }
      });

      const xSpan = document.createElement('span');
      xSpan.className = 'vp-dim-x';
      xSpan.textContent = '×';

      const hIn = document.createElement('input');
      hIn.type = 'number'; hIn.className = 'vp-dim-in'; hIn.value = vp.h; hIn.min = 100; hIn.max = 2160;
      hIn.title = 'Click to edit height';
      hIn.addEventListener('change', async () => {
        const v = parseInt(hIn.value);
        if (v >= 100) { viewports[idx].h = v; await saveViewports(); renderViewportList(); }
      });

      dimsWrap.appendChild(wIn);
      dimsWrap.appendChild(xSpan);
      dimsWrap.appendChild(hIn);

      // Rotate (swap W <-> H)
      const rotBtn = document.createElement('button');
      rotBtn.type = 'button';
      rotBtn.className = 'vp-icon-act vp-item-rotate';
      rotBtn.title = 'Rotate orientation (swap width & height)';
      rotBtn.appendChild(vpSvg('rotate'));
      rotBtn.addEventListener('click', async () => {
        const tmp = viewports[idx].w;
        viewports[idx].w = viewports[idx].h;
        viewports[idx].h = tmp;
        await saveViewports(); renderViewportList();
      });

      // Delete button
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'vp-icon-act vp-item-del';
      del.title = 'Remove viewport';
      del.appendChild(vpSvg('remove'));
      del.addEventListener('click', async () => {
        viewports.splice(idx, 1);
        await saveViewports(); renderViewportList();
      });

      rowEl.appendChild(cb);
      rowEl.appendChild(devBadge);
      rowEl.appendChild(nameIn);
      rowEl.appendChild(dimsWrap);
      rowEl.appendChild(rotBtn);
      rowEl.appendChild(del);
      list.appendChild(rowEl);
    });
  }

  document.getElementById('vpResetBtn')?.addEventListener('click', async () => {
    viewports = DEFAULT_VIEWPORTS.map(v => ({ ...v }));
    await saveViewports();
    renderViewportList();
    toast('Viewport presets reset');
  });

  // Add custom viewport
  document.getElementById('vpAddBtn')?.addEventListener('click', async () => {
    const name = document.getElementById('vpNewName')?.value.trim();
    const w    = parseInt(document.getElementById('vpNewW')?.value);
    const h    = parseInt(document.getElementById('vpNewH')?.value);
    if (!name || !w || !h || w < 100 || h < 100) {
      toast('Enter a name and valid W×H (min 100px)', true); return;
    }
    const sel  = viewports.filter(v => v.selected).length < VP_MAX_SELECTED;
    viewports.push({ id: 'vc-' + Date.now(), name, w, h, selected: sel });
    sortViewports();
    await saveViewports();
    renderViewportList();
    // Clear inputs
    ['vpNewName','vpNewW','vpNewH'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    toast('"' + name + '" added' + (sel ? ' and selected' : ' (deselected — max reached)'));
  });

  // Launch responsive preview with selected viewports
  document.getElementById('vpLaunchBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url?.startsWith('http')) {
      toast('Navigate to a webpage first', true); return;
    }
    const selected = viewports.filter(v => v.selected);
    if (!selected.length) { showLsToast('Select at least one viewport', true); return; }
    await window.qakitFocusTarget(tab);
    await injectAndRun(tab.id, (vps) => window.__qkitStartResponsive?.(vps), [selected]);
    toast('📐 Responsive Preview launched');
    window.qakitClosePopup();
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREENSHOT — Full Page + Region, annotate before/after, save + clipboard
  // ═══════════════════════════════════════════════════════════════════════════
  let ctx          = null;
  let lastX = 0, lastY = 0;
  let shapeStart   = null;
  let _snapshots   = [];
  let _hasCaptured = false;

  const ssCanvas      = document.getElementById('ssCanvas');
  const ssSaveBtn     = document.getElementById('ssSaveBtn');
  const ssClearBtn    = document.getElementById('ssClearBtn');
  const ssCopyBtn     = document.getElementById('ssCopyBtn');
  const ssUndoBtn     = document.getElementById('ssUndoBtn');
  const ssColorPicker = document.getElementById('ssColorPicker');
  const ssSizeSelect  = document.getElementById('ssSizeSelect');
  const ssStatus      = document.getElementById('ssStatus');
  const ssProgress    = document.getElementById('ssProgress');
  const ssClearAnnotBtn = document.getElementById('ssClearAnnotBtn');

  function setStatus(msg, isErr) {
    if (!ssStatus) return;
    ssStatus.textContent = msg;
    ssStatus.style.color = isErr ? 'var(--warn)' : 'var(--muted)';
  }

  function showProgress(v) {
    if (ssProgress) ssProgress.style.display = v ? 'block' : 'none';
  }

  function ensureCanvas(w, h) {
    if (!ssCanvas) return null;
    if (ssCanvas.width !== w || ssCanvas.height !== h) {
      ssCanvas.width  = w;
      ssCanvas.height = h;
    }
    ctx = ssCanvas.getContext('2d');
    ssCanvas.style.display = 'block';
    // Enable drawing immediately
    ssCanvas.style.cursor = 'crosshair';
    return ctx;
  }

  function saveSnap() {
    if (!ctx) return;
    _snapshots.push(ctx.getImageData(0, 0, ssCanvas.width, ssCanvas.height));
    if (_snapshots.length > 40) _snapshots.shift();
  }

  function loadImageToCanvas(dataUrl, label) {
    const img = new Image();
    img.onload = () => {
      const c = ensureCanvas(img.width, img.height);
      if (!c) return;
      c.drawImage(img, 0, 0);
      _hasCaptured = true;
      _snapshots = [];
      setStatus('✓ ' + label + ' — ' + img.width + '×' + img.height + 'px · Draw then Save/Copy');
      // Auto-copy to clipboard so it's immediately available
      autoCopyToClipboard(ssCanvas);
    };
    img.onerror = () => setStatus('Failed to load image', true);
    img.src = dataUrl;
  }

  // ── Full Page ────────────────────────────────────────────────────────────
  document.getElementById('ss-fullBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url?.startsWith('http')) {
      setStatus('Navigate to a webpage first', true); return;
    }
    if (tab.url?.includes('chromewebstore.google.com')) {
      setStatus('Screenshots not available on the Chrome Web Store', true); return;
    }
    showProgress(true); setStatus('Capturing full page… (please wait)');
    try {
      await window.qakitFocusTarget(tab);
      const result = await chrome.runtime.sendMessage({ action: 'CAPTURE_FULL_PAGE', tabId: tab.id });
      showProgress(false);
      if (!result?.strips) { setStatus('Capture failed: ' + (result?.error || 'unknown'), true); return; }

      const { strips, totalHeight, viewportWidth, viewportHeight, dpr } = result;
      const rawW = Math.max(1, Math.round(viewportWidth * dpr));
      const rawH = Math.max(1, Math.round(totalHeight   * dpr));
      const MAX_DIM = 16384;
      const MAX_AREA = 100_000_000;
      const scale = Math.min(1, MAX_DIM / rawW, MAX_DIM / rawH, Math.sqrt(MAX_AREA / (rawW * rawH)));
      const W = Math.max(1, Math.round(rawW * scale));
      const H = Math.max(1, Math.round(rawH * scale));
      const c = ensureCanvas(W, H);
      if (!c) return;
      setStatus('Stitching ' + strips.length + ' strips…');

      let i = 0;
      function next() {
        if (i >= strips.length) {
          _hasCaptured = true; _snapshots = [];
          setStatus('✓ Full page ' + W + '×' + H + 'px');
          // Export canvas → copy to clipboard + show toast matching region/element (Fix 54a)
          try {
            const canvas = document.getElementById('ssCanvas');
            if (canvas) {
              canvas.toBlob(async blob => {
                try {
                  if (blob) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                } catch(_) { /* clipboard write failed — continue to toast */ }
                const dataUrl = canvas.toDataURL('image/png');
                showScreenshotToast(dataUrl, 'Full page ' + W + '×' + H + 'px captured');
              }, 'image/png');
            }
          } catch(exportErr) {
            setStatus('✓ Done — open Page Kit to save', false);
          }
          return;
        }
        const strip = strips[i++];
        const img   = new Image();
        img.onload  = () => {
          const destY = Math.round(strip.scrollY * dpr * scale);
          const rem   = H - destY;
          if (rem > 0) {
            const srcH  = Math.min(img.height, Math.round(rem / scale));
            const destH = Math.min(rem, Math.round(srcH * scale));
            const destW = Math.min(W, Math.round(img.width * scale));
            c.drawImage(img, 0, 0, img.width, srcH, 0, destY, destW, destH);
          }
          setStatus('Stitching ' + i + '/' + strips.length + '…');
          next();
        };
        img.onerror = next;
        img.src     = strip.dataUrl;
      }
      next();
    } catch(e) { showProgress(false); setStatus('Capture failed: ' + e.message, true); }
  });

  // ── Region Capture ───────────────────────────────────────────────────────
  document.getElementById('ss-regionBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url?.startsWith('http')) {
      setStatus('Navigate to a webpage first', true); return;
    }
    const blockedHost = tab.url?.includes('chromewebstore.google.com');
    if (blockedHost) {
      setStatus('Screenshots not available on the Chrome Web Store', true); return;
    }
    setStatus('Preparing region capture…');

    // STEP 1: Capture the screenshot NOW while popup is open and has focus.
    // This is the only reliable way in Chrome — captureVisibleTab works when
    // the extension popup is the active context. After popup.close(), it fails.
    let captureDataUrl = null;
    try {
      await window.qakitFocusTarget(tab);
      captureDataUrl = await new Promise((resolve, reject) => {
        chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }, (dataUrl) => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve(dataUrl);
        });
      });
    } catch (e) {
      setStatus('Capture failed: ' + e.message, true);
      return;
    }

    if (!captureDataUrl) {
      setStatus('Could not capture page — try again', true);
      return;
    }

    // STEP 2: Store the screenshot in background state and tell background which tab
    await chrome.runtime.sendMessage({
      action: 'STORE_REGION_SCREENSHOT',
      tabId: tab.id,
      dataUrl: captureDataUrl,
    });

    // STEP 3: Inject the region selection overlay — user draws their selection
    try {
      await injectAndRun(tab.id, () => {
        window.__qkitStartRegionCapture();
      });
    } catch (e) {
      setStatus('Could not start region capture: ' + e.message, true);
      return;
    }

    // STEP 4: Close popup — user now drags on the page
    setTimeout(() => window.qakitClosePopup(), 80);
  });

  document.getElementById('ss-elementBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url?.startsWith('http')) {
      setStatus('Select a web tab first', true); return;
    }
    if (tab.url.includes('chromewebstore.google.com')) {
      setStatus('Screenshots not available on the Chrome Web Store', true); return;
    }
    try {
      await window.qakitFocusTarget(tab);
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      if (!dataUrl) throw new Error('No screenshot returned');
      const result = await chrome.runtime.sendMessage({ action: 'STORE_REGION_SCREENSHOT', tabId: tab.id, dataUrl });
      if (!result?.ok) throw new Error(result?.error || 'Could not store screenshot');
      await injectAndRun(tab.id, () => window.__qkitStartElementCapture());
      setStatus('Select an element on the page');
    } catch (error) {
      console.error('[QAKit] Element capture failed:', error);
      setStatus('Element capture failed: ' + error.message, true);
    }
  });

  // Receive cropped/annotated screenshot delivered from background
  window.__qakitPageToolsReady = true;
  window.__qakitShowScreenshotToast = showScreenshotToast;
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'DELIVER_CROPPED_SCREENSHOT' && msg.dataUrl) {
      // Don't navigate to screenshot tab — show a toast with download button instead
      showScreenshotToast(msg.dataUrl, msg.label || 'Screenshot captured');
    }
  });

  // Show toast with download button for screenshot results (Fix 45)
  function showScreenshotToast(dataUrl, label) {
    // Remove any existing screenshot toast
    document.getElementById('ssToast')?.remove();
    const toast = document.createElement('div');
    toast.id = 'ssToast';
    toast.dataset.testid = 'ss-toast';
    toast.style.cssText = 'position:fixed;bottom:44px;left:8px;right:8px;z-index:99999;' +
      'background:#1a1f2c;color:#fff;border-radius:8px;padding:10px 12px;' +
      'display:flex;align-items:center;gap:10px;box-shadow:0 4px 16px rgba(0,0,0,.4);' +
      'font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:11px;';
    toast.innerHTML =
      '<span style="font-size:16px;flex-shrink:0">📸</span>' +
      '<span style="flex:1;font-weight:600;color:#00e5a0">' + label + '</span>' +
      '<button id="ssDownloadBtn" data-testid="ss-download-btn" style="background:#00e5a0;border:none;border-radius:5px;padding:5px 12px;color:#0f141d;font-size:10px;font-weight:700;cursor:pointer">⬇ Save</button>' +
      '<button id="ssEditBtn" data-testid="ss-edit-btn" style="background:#2a3a5c;border:1px solid rgba(160,196,255,.3);border-radius:5px;padding:5px 12px;color:#a0c4ff;font-size:10px;font-weight:700;cursor:pointer">✎ Markup</button>' +
      '<button id="ssDismissBtn" data-testid="ss-dismiss-btn" style="background:none;border:none;color:rgba(255,255,255,.5);font-size:16px;cursor:pointer;padding:0 2px">×</button>';
    document.body.appendChild(toast);

    document.getElementById('ssDownloadBtn').addEventListener('click', () => {
      toast.remove();
      chrome.runtime.sendMessage({ action: 'SAVE_SCREENSHOT', dataUrl, prefix: 'qakit-screenshot' }, (resp) => {
        if (resp?.needsPermission) {
          // Popup is an extension page — can request optional permission directly.
          chrome.permissions.request({ permissions: ['downloads'] }, (granted) => {
            if (granted) {
              chrome.runtime.sendMessage({ action: 'SAVE_SCREENSHOT', dataUrl, prefix: 'qakit-screenshot' }).catch(() => {});
            }
          });
        }
      });
    });
    document.getElementById('ssEditBtn').addEventListener('click', async () => {
      toast.remove();
      const id = 'mk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      let stored = false;
      try {
        await new Promise((resolve, reject) => {
          const req = indexedDB.open('qakit_markup_db', 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('images')) {
              db.createObjectStore('images', { keyPath: 'id' });
            }
          };
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('images', 'readwrite');
            tx.objectStore('images').put({ id, dataUrl, prefix: 'qakit-screenshot', createdAt: Date.now() });
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onerror = () => { db.close(); reject(tx.error); };
          };
          req.onerror = () => reject(req.error);
        });
        stored = true;
      } catch (_) {}
      chrome.runtime.sendMessage(
        stored
          ? { action: 'OPEN_IN_EDITOR', id }
          : { action: 'OPEN_IN_EDITOR', dataUrl, prefix: 'qakit-screenshot' }
      ).catch(() => {});
    });
    document.getElementById('ssDismissBtn').addEventListener('click', () => toast.remove());

    // Also load into canvas if screenshot panel is somehow visible
    try { loadImageToCanvas(dataUrl, label); } catch (_) {}

    // Auto-dismiss after 10 seconds
    setTimeout(() => toast?.remove(), 10000);
  }

  // ── Screenshot annotation — uses the in-page SVG annotation engine ─────────
  // "Annotate Page" button launches __qkitStartAnnotation on the live page.
  // When user presses 📸 in the page toolbar, it delivers back to the popup.
  document.getElementById('ss-annotatePageBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id || !tab.url?.startsWith('http')) {
      setStatus('Navigate to a webpage first', true); return;
    }
    if (tab.url?.includes('chromewebstore.google.com')) {
      setStatus('Screenshots not available on the Chrome Web Store', true); return;
    }
    await window.qakitFocusTarget(tab);
    await injectAndRun(tab.id, () => window.__qkitStartAnnotation?.());
    toast('✏ Draw on the page · 📸 to capture with annotations · Esc to exit');
    window.qakitClosePopup();
  });

  // Undo in page annotation context
  document.getElementById('ssUndoBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    // If annotation is active on the page, undo there
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, world: 'MAIN',
        func: () => { if (typeof window._annotUndo === 'function') window._annotUndo(); },
      });
    } catch(_) {}
    // Also undo on popup canvas if that has content
    if (ctx && _snapshots.length) ctx.putImageData(_snapshots.pop(), 0, 0);
  });

  document.getElementById('ssClearAnnotBtn')?.addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, world: 'MAIN',
        func: () => {
          if (window.__qkitAnnotationActive?.()) window.__qkitCloseAnnotation?.();
        },
      });
    } catch(_) {}
    setStatus('Annotations cleared');
  });

  // ── Save + Copy + Clear for full-page canvas captures ────────────────────
  // (Region captures now go through the in-page toast, not the canvas)

  // ── Auto-copy helper — called after every successful capture/save ─────────
  function autoCopyToClipboard(canvas) {
    if (!canvas) return;
    canvas.toBlob(blob => {
      if (!blob) return;
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
    }, 'image/png');
  }

  // ── Save — download as PNG + auto-copy to clipboard ──────────────────────
  ssSaveBtn?.addEventListener('click', async () => {
    if (!ssCanvas || !ctx) { setStatus('Nothing to save', true); return; }
    const blob = await new Promise(r => ssCanvas.toBlob(r, 'image/png'));
    if (!blob) { setStatus('Failed to create image', true); return; }

    // 1. Auto-copy to clipboard immediately
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    } catch (_) { /* clipboard write may fail on some browsers — non-fatal */ }

    // 2. Save-as dialog (native file picker if available, else <a download>)
    if (window.showSaveFilePicker) {
      try {
        const fh = await window.showSaveFilePicker({
          suggestedName: 'qakit-screenshot-' + Date.now() + '.png',
          types: [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }],
        });
        const ws = await fh.createWritable();
        await ws.write(blob); await ws.close();
        toast('Saved + copied to clipboard ✓');
        return;
      } catch(e) {
        if (e.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a   = document.createElement('a');
    a.href = url; a.download = 'qakit-screenshot-' + Date.now() + '.png';
    a.click(); URL.revokeObjectURL(url);
    toast('Saved + copied to clipboard ✓');
  });

  // ── Copy — copy PNG to clipboard ─────────────────────────────────────────
  ssCopyBtn?.addEventListener('click', () => {
    if (!ssCanvas || !ctx) { setStatus('Nothing to copy', true); return; }
    ssCanvas.toBlob(blob => {
      if (!blob) return;
      try {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('Copied to clipboard ✓');
      } catch(e) { setStatus('Copy failed: ' + e.message, true); }
    }, 'image/png');
  });

  // ── Clear all ─────────────────────────────────────────────────────────────
  ssClearBtn?.addEventListener('click', () => {
    if (ssCanvas) { ssCanvas.style.display = 'none'; ssCanvas.width = 1; ssCanvas.height = 1; }
    ctx = null; _snapshots = []; _hasCaptured = false;
    setStatus('Choose Full Page or Region capture. Use ✏ Annotate Page to draw on the live page first.');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // METADATA
  // ═══════════════════════════════════════════════════════════════════════════
  document.getElementById('metaRefreshBtn')?.addEventListener('click', loadMetadata);
  document.getElementById('metaRefreshBtn2')?.addEventListener('click', loadMetadata);

  // Last-loaded metadata payload — used by Copy + Export buttons
  let _lastMetadata = null;
  let _metaFilterQuery = '';

  function escMeta(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeImgSrc(url) {
    const s = String(url || '').trim();
    if (/^https?:\/\//i.test(s) || /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(s)) {
      return s;
    }
    return '';
  }

  function copyMetaVal(text, btn) {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    });
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = 'Copied';
      btn.style.color = 'var(--accent)';
      btn.style.borderColor = 'var(--accent)';
      btn.style.opacity = '1';
      setTimeout(() => {
        btn.textContent = orig;
        btn.style.color = '';
        btn.style.borderColor = '';
        btn.style.opacity = '';
      }, 1200);
    }
  }

  function computeMetadataIssues(d) {
    const issues = [];
    const title = (d.title || '').trim();
    const desc = (d.desc || '').trim();
    const canonical = (d.canonical || '').trim();
    const robots = (d.robots || '').toLowerCase();
    const og = d.og || {};
    const tw = d.twitter || {};

    if (!title) {
      issues.push({ level: 'err', msg: 'Missing <title>', detail: 'Add a unique 30–60 character title tag' });
    } else if (title.length < 30) {
      issues.push({ level: 'warn', msg: 'Title too short (' + title.length + ' chars)', detail: 'Recommended 30–60 chars' });
    } else if (title.length > 60) {
      issues.push({ level: 'warn', msg: 'Title too long (' + title.length + ' chars)', detail: 'May truncate in Google SERP (>60 chars)' });
    }

    if (!desc) {
      issues.push({ level: 'warn', msg: 'Missing meta description', detail: 'Recommended 70–160 chars for search snippets' });
    } else if (desc.length < 70) {
      issues.push({ level: 'warn', msg: 'Description too short (' + desc.length + ' chars)', detail: 'Recommended 70–160 chars' });
    } else if (desc.length > 160) {
      issues.push({ level: 'warn', msg: 'Description too long (' + desc.length + ' chars)', detail: 'May truncate in search snippets (>160 chars)' });
    }

    if (robots.includes('noindex') || robots.includes('nofollow')) {
      issues.push({ level: 'err', msg: 'Robots blocks indexing (' + d.robots + ')', detail: 'Verify this is intentional for this environment' });
    }

    if (!canonical) {
      issues.push({ level: 'warn', msg: 'Missing canonical link', detail: 'Add <link rel="canonical"> to prevent duplicate URLs' });
    } else {
      if (!/^https?:\/\//i.test(canonical)) {
        issues.push({ level: 'warn', msg: 'Relative canonical URL', detail: 'Canonical should be an absolute https:// URL' });
      } else if (d.url) {
        const norm = u => u.replace(/\/+$/, '');
        if (norm(canonical) !== norm(d.url)) {
          issues.push({ level: 'warn', msg: 'Canonical differs from page URL', detail: canonical });
        }
      }
    }

    if (!d.viewport) issues.push({ level: 'warn', msg: 'Missing viewport meta tag', detail: 'Required for mobile responsive rendering' });
    if (!d.lang) issues.push({ level: 'warn', msg: 'Missing <html lang> attribute', detail: 'Improves accessibility and language targeting' });

    const h1Count = Array.isArray(d.h1s) ? d.h1s.length : 0;
    if (h1Count === 0) issues.push({ level: 'warn', msg: 'No <h1> heading found', detail: 'Pages should typically have one primary H1' });
    else if (h1Count > 1) issues.push({ level: 'warn', msg: h1Count + ' <h1> headings found', detail: 'Prefer a single primary H1' });

    if (!og.title && !d.ogTitle) issues.push({ level: 'warn', msg: 'Missing og:title', detail: 'Needed for rich social link previews' });
    if (!og.description) issues.push({ level: 'warn', msg: 'Missing og:description', detail: 'Needed for rich social link previews' });
    const ogImg = d.ogImage || og.image || '';
    if (!ogImg) {
      issues.push({ level: 'warn', msg: 'Missing og:image', detail: 'Social shares will lack a preview thumbnail' });
    } else if (/^http:\/\//i.test(ogImg)) {
      issues.push({ level: 'warn', msg: 'Non-HTTPS og:image', detail: 'Use https:// for reliable social previews' });
    }
    if (!tw.card) issues.push({ level: 'warn', msg: 'Missing twitter:card', detail: 'Recommended: summary_large_image' });

    if (d.duplicates) {
      Object.entries(d.duplicates).forEach(([name, count]) => {
        if (count > 1) issues.push({ level: 'warn', msg: 'Duplicate ' + name + ' tags (' + count + ')', detail: 'Keep only one ' + name + ' tag' });
      });
    }
    if (d.jsonLdErrors && d.jsonLdErrors.length) {
      issues.push({ level: 'err', msg: d.jsonLdErrors.length + ' invalid JSON-LD block(s)', detail: d.jsonLdErrors[0] });
    }
    return issues;
  }

  function renderMetadataView() {
    const mc = document.getElementById('metaContent');
    const mc2 = document.getElementById('metaContent2');
    if (!_lastMetadata) return;
    const d = _lastMetadata;
    const q = (_metaFilterQuery || '').trim().toLowerCase();

    function matchesMeta(lbl, val) {
      if (!q) return true;
      return String(lbl).toLowerCase().includes(q) || String(val).toLowerCase().includes(q);
    }

    function mr(lbl, val, warn, toneClass) {
      if (val === null || val === undefined || val === '') return '';
      const strVal = String(val);
      if (!matchesMeta(lbl, strVal)) return '';
      const len = strVal.length;
      const lt = warn
        ? '<span class="meta-len-pill ' + (len > warn ? 'meta-len-warn' : 'meta-len-ok') + '">' + len + '/' + warn + '</span>'
        : '';
      const valCls = /^https?:\/\//i.test(strVal) ? 'meta-val meta-val-url' : 'meta-val';
      return '<div class="meta-row ' + (toneClass || '') + '">' +
        '<span class="meta-label">' + escMeta(lbl) + '</span>' +
        '<span class="' + valCls + '">' + escMeta(strVal) + lt + '</span>' +
        '<button type="button" class="meta-row-copy" data-copy-val="' + escMeta(strVal) + '" title="Copy value">Copy</button>' +
      '</div>';
    }

    let summaryHtml = '';
    let h = '';

    // SERP, Social Previews, stats & health (kept fixed while scrolling or filtering)
    {
      let hostname = '';
      try { hostname = new URL(d.url).hostname; } catch (_) {}
      const titleLen = (d.title || '').length;
      const descLen = (d.desc || '').length;
      const ogImg = safeImgSrc(d.ogImage || d.og?.image);

      summaryHtml += '<div class="meta-summary-fixed" data-testid="meta-summary-fixed">';
      summaryHtml += '<div class="meta-previews">';
      summaryHtml += '<div class="meta-preview-card">' +
        '<div class="meta-preview-eyebrow"><span>Google Search</span>' +
          '<span>' +
            '<span class="meta-len-pill ' + (titleLen > 60 ? 'meta-len-warn' : 'meta-len-ok') + '">T ' + titleLen + '/60</span>' +
            (descLen ? '<span class="meta-len-pill ' + (descLen > 160 ? 'meta-len-warn' : 'meta-len-ok') + '">D ' + descLen + '/160</span>' : '') +
          '</span>' +
        '</div>' +
        '<div class="meta-serp-url" title="' + escMeta(d.url || hostname) + '">' + escMeta(d.url || hostname) + '</div>' +
        '<div class="meta-serp-title" title="' + escMeta(d.title || '') + '">' + escMeta(d.title || 'Untitled page') + '</div>' +
        '<div class="meta-serp-desc">' + escMeta(d.desc || 'No meta description found.') + '</div>' +
      '</div>';

      const ogTitle = d.ogTitle || d.og?.title || d.title || '';
      const ogDesc = d.og?.description || d.desc || '';
      if (ogImg || Object.keys(d.og || {}).length) {
        summaryHtml += '<div class="meta-preview-card">' +
          '<div class="meta-preview-eyebrow"><span>Open Graph / Social</span>' +
            '<span class="meta-count-pill">' + Object.keys(d.og || {}).length + ' OG</span>' +
          '</div>' +
          '<div class="meta-og-body">' +
            (ogImg ? '<img class="meta-og-img" src="' + escMeta(ogImg) + '" alt="Open Graph preview" />' : '') +
            '<div class="meta-og-copy">' +
              '<div class="meta-serp-url">' + escMeta(hostname) + '</div>' +
              '<div class="meta-serp-title" style="color:var(--text)" title="' + escMeta(ogTitle) + '">' + escMeta(ogTitle) + '</div>' +
              '<div class="meta-serp-desc">' + escMeta(ogDesc) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }
      summaryHtml += '</div>';

      summaryHtml += '<div class="meta-stats-strip">' +
        '<div class="meta-stat-tile" data-tone="blue"><span class="meta-stat-num">' + escMeta(d.links ?? 0) + '</span><span class="meta-stat-lbl">Links</span></div>' +
        '<div class="meta-stat-tile" data-tone="emerald"><span class="meta-stat-num">' + escMeta(d.images ?? 0) + '</span><span class="meta-stat-lbl">Images</span></div>' +
        '<div class="meta-stat-tile" data-tone="amber"><span class="meta-stat-num">' + escMeta(d.scripts ?? 0) + '</span><span class="meta-stat-lbl">Scripts</span></div>' +
        '<div class="meta-stat-tile" data-tone="violet"><span class="meta-stat-num">' + escMeta((d.h1s || []).length) + '</span><span class="meta-stat-lbl">H1 Tags</span></div>' +
      '</div>';

      const issues = computeMetadataIssues(d);
      const errCount = issues.filter(i => i.level === 'err').length;
      const warnCount = issues.filter(i => i.level === 'warn').length;
      if (issues.length === 0) {
        summaryHtml += '<div class="meta-issues-bar" data-testid="meta-issues-bar">' +
          '<div class="meta-issues-summary"><span>Metadata Health</span><span class="meta-issue-pill ok">✓ All checks passed</span></div>' +
        '</div>';
      } else {
        const badges =
          (errCount ? '<span class="meta-issue-pill err">' + errCount + ' Error' + (errCount > 1 ? 's' : '') + '</span>' : '') +
          (warnCount ? '<span class="meta-issue-pill warn">' + warnCount + ' Warning' + (warnCount > 1 ? 's' : '') + '</span>' : '');
        const rowsHtml = issues.map(it =>
          '<div class="meta-issue-row">' +
            '<span class="meta-issue-tag ' + it.level + '">' + (it.level === 'err' ? 'Error' : 'Warn') + '</span>' +
            '<span class="meta-issue-msg">' + escMeta(it.msg) + '</span>' +
            (it.detail ? '<span class="meta-issue-detail">— ' + escMeta(it.detail) + '</span>' : '') +
          '</div>'
        ).join('');
        summaryHtml += '<details class="meta-issues-bar" data-testid="meta-issues-bar">' +
          '<summary class="meta-issues-summary"><span>Metadata Health</span><span class="meta-issues-badges">' + badges + '<span style="font-size:11px;color:var(--muted)">▸ Details</span></span></summary>' +
          '<div class="meta-issues-list">' + rowsHtml + '</div>' +
        '</details>';
      }
      summaryHtml += '</div>';
    }

    const coreRows =
      mr('Title', d.title, 60, 'meta-tone-seo') +
      mr('Description', d.desc, 160, 'meta-tone-seo') +
      mr('Canonical', d.canonical, 0, 'meta-tone-seo') +
      mr('Robots', d.robots, 0, 'meta-tone-seo') +
      mr('Keywords', d.keywords, 0, 'meta-tone-seo') +
      mr('Author', d.author, 0, 'meta-tone-seo') +
      mr('Charset', d.charset, 0, 'meta-tone-seo') +
      mr('Lang', d.lang, 0, 'meta-tone-seo') +
      mr('Viewport', d.viewport, 0, 'meta-tone-seo');
    if (coreRows) {
      h += '<div class="meta-section-title meta-tone-seo"><span>Core SEO</span></div>' + coreRows;
    }

    const ogKeys = Object.keys(d.og || {});
    const ogRows = ogKeys.map(k => mr('og:' + k, d.og[k], 0, 'meta-tone-og')).join('');
    if (ogRows) {
      h += '<div class="meta-section-title meta-tone-og"><span>Open Graph</span><span class="meta-count-pill">' + ogKeys.length + '</span></div>' + ogRows;
    }

    const twKeys = Object.keys(d.twitter || {});
    const twRows = twKeys.map(k => mr('twitter:' + k, d.twitter[k], 0, 'meta-tone-tw')).join('');
    if (twRows) {
      h += '<div class="meta-section-title meta-tone-tw"><span>Twitter Card</span><span class="meta-count-pill">' + twKeys.length + '</span></div>' + twRows;
    }

    const h1Rows = (d.h1s || []).map((v, i) => mr('H1 #' + (i + 1), v, 0, 'meta-tone-h1')).join('');
    if (h1Rows) {
      h += '<div class="meta-section-title meta-tone-h1"><span>Headings (H1)</span><span class="meta-count-pill">' + d.h1s.length + '</span></div>' + h1Rows;
    }

    if (d.jsonLd && d.jsonLd.length) {
      const ldRows = d.jsonLd.map((item, i) => {
        const type = item['@type'] || 'Schema';
        const pretty = JSON.stringify(item, null, 2);
        if (!matchesMeta(type, pretty)) return '';
        return '<div class="meta-row meta-tone-ld">' +
          '<span class="meta-label">#' + (i + 1) + ' ' + escMeta(type) + '</span>' +
          '<div class="meta-val"><details><summary style="cursor:pointer;font-weight:600;color:var(--meta-tone)">View JSON-LD (' + pretty.length + ' chars)</summary><pre class="meta-jsonld-pre">' + escMeta(pretty) + '</pre></details></div>' +
          '<button type="button" class="meta-row-copy" data-copy-val="' + escMeta(pretty) + '" title="Copy JSON-LD">Copy</button>' +
        '</div>';
      }).join('');
      if (ldRows) {
        h += '<div class="meta-section-title meta-tone-ld"><span>Structured Data (JSON-LD)</span><span class="meta-count-pill">' + d.jsonLd.length + '</span></div>' + ldRows;
      }
    }

    if (d.allMeta?.length) {
      const allRows = d.allMeta.map(m => mr(m.name, m.content, 0, 'meta-tone-all')).join('');
      if (allRows) {
        h += '<div class="meta-section-title meta-tone-all"><span>All Meta Tags</span><span class="meta-count-pill">' + d.allMeta.length + '</span></div>' + allRows;
      }
    }

    const tagsHtml = h || '<div class="meta-empty-card"><div style="font-size:12.5px;font-weight:600;color:var(--text)">No matching metadata tags</div></div>';
    [mc, mc2].forEach(container => {
      if (!container) return;
      const existingScroll = container.querySelector('.meta-tags-scroll');
      if (container._metaRef === d && existingScroll && container.querySelector('.meta-summary-fixed')) {
        existingScroll.innerHTML = tagsHtml;
        existingScroll.scrollTop = 0;
      } else {
        container.innerHTML = summaryHtml + '<div class="meta-tags-scroll" data-testid="meta-tags-scroll">' + tagsHtml + '</div>';
        container._metaRef = d;
      }
    });
  }

  document.getElementById('metaSearchInput')?.addEventListener('input', e => {
    _metaFilterQuery = e.target.value || '';
    renderMetadataView();
  });

  [document.getElementById('metaContent'), document.getElementById('metaContent2')].forEach(container => {
    container?.addEventListener('click', e => {
      const btn = e.target.closest('.meta-row-copy');
      if (!btn) return;
      e.stopPropagation();
      copyMetaVal(btn.getAttribute('data-copy-val') || '', btn);
    });
  });

  async function loadMetadata() {
    // Write to both metaContent (Page Kit sub-tab) and metaContent2 (standalone panel)
    const mc  = document.getElementById('metaContent');
    const mc2 = document.getElementById('metaContent2');
    const loading = '<div class="meta-empty-card"><div style="font-size:12.5px;font-weight:600;color:var(--text)">Loading page metadata…</div></div>';
    if (mc)  { mc.innerHTML  = loading; mc._metaRef  = null; }
    if (mc2) { mc2.innerHTML = loading; mc2._metaRef = null; }
    const tab = await getActiveTab();
    if (!tab?.id) {
      const noTab = '<div class="meta-empty-card"><div style="font-size:12.5px;font-weight:600;color:var(--muted)">Select a target web page above, then click Load.</div></div>';
      if (mc) mc.innerHTML = noTab;
      if (mc2) mc2.innerHTML = noTab;
      return;
    }
    try {
      const res = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const g = sel => { const e = document.querySelector(sel); return e ? (e.getAttribute('content') || e.getAttribute('href') || e.textContent) : null; };
          // Collect all OG and Twitter tags
          const og = {}, twitter = {};
          document.querySelectorAll('meta[property^="og:"]').forEach(m => {
            og[m.getAttribute('property').replace('og:', '')] = m.getAttribute('content') || '';
          });
          document.querySelectorAll('meta[name^="twitter:"]').forEach(m => {
            twitter[m.getAttribute('name').replace('twitter:', '')] = m.getAttribute('content') || '';
          });
          // JSON-LD blocks
          const jsonLd = [], jsonLdErrors = [];
          document.querySelectorAll('script[type="application/ld+json"]').forEach((s, idx) => {
            try { jsonLd.push(JSON.parse(s.textContent)); }
            catch (err) { jsonLdErrors.push('Block #' + (idx + 1) + ': ' + (err?.message || 'Invalid JSON')); }
          });
          const duplicates = {
            description: document.querySelectorAll('meta[name="description"]').length,
            canonical: document.querySelectorAll('link[rel="canonical"]').length,
            robots: document.querySelectorAll('meta[name="robots"]').length,
          };
          return {
            title: document.title, url: location.href,
            desc:  g('meta[name="description"]') || g('meta[property="og:description"]'),
            keywords: g('meta[name="keywords"]'),
            author:   g('meta[name="author"]'),
            ogTitle: g('meta[property="og:title"]'), ogImage: g('meta[property="og:image"]'), ogType: g('meta[property="og:type"]'),
            canonical: g('link[rel="canonical"]'), robots: g('meta[name="robots"]'),
            viewport: g('meta[name="viewport"]'), charset: document.characterSet, lang: document.documentElement.lang,
            h1s: [...document.querySelectorAll('h1')].map(h => h.textContent.trim()).slice(0,5),
            links: document.querySelectorAll('a').length, images: document.querySelectorAll('img').length,
            scripts: document.querySelectorAll('script[src]').length,
            og, twitter, jsonLd, jsonLdErrors, duplicates,
            allMeta: [...document.querySelectorAll('meta')].map(m => ({
              name: m.getAttribute('name') || m.getAttribute('property') || m.getAttribute('http-equiv') || '',
              content: m.getAttribute('content') || ''
            })).filter(m => m.name).slice(0, 60),
          };
        },
      });
      const d = res?.[0]?.result;
      if (!d) {
        const err = '<div class="meta-empty-card"><div style="font-size:12.5px;font-weight:600;color:var(--warn)">Could not read metadata from this page.</div></div>';
        if (mc)  mc.innerHTML  = err;
        if (mc2) mc2.innerHTML = err;
        return;
      }
      _lastMetadata = d;
      // Enable copy/export buttons in both panels
      document.getElementById('metaCopyBtn')?.removeAttribute('disabled');
      document.getElementById('metaExportBtn')?.removeAttribute('disabled');
      document.getElementById('metaCopyBtn2')?.removeAttribute('disabled');
      document.getElementById('metaExportBtn2')?.removeAttribute('disabled');
      renderMetadataView();
    } catch(e) {
      const errHtml = '<div class="meta-empty-card"><div style="font-size:12.5px;font-weight:600;color:var(--warn)">Error: ' + escMeta(e.message) + '</div></div>';
      if (mc)  mc.innerHTML  = errHtml;
      if (mc2) mc2.innerHTML = errHtml;
    }
  }

  // ── Metadata Copy + Export (Fix 4) ─────────────────────────────────────
  function formatMetadataAsText(d) {
    if (!d) return '';
    const lines = [];
    const line = '═'.repeat(54);
    lines.push(line);
    lines.push('  Page Metadata');
    lines.push(line);
    lines.push('URL:         ' + (d.url || ''));
    lines.push('Title:       ' + (d.title || ''));
    lines.push('Description: ' + (d.desc || ''));
    lines.push('Canonical:   ' + (d.canonical || ''));
    lines.push('Keywords:    ' + (d.keywords || ''));
    lines.push('Author:      ' + (d.author || ''));
    lines.push('Robots:      ' + (d.robots || ''));
    lines.push('Lang:        ' + (d.lang || ''));
    lines.push('Charset:     ' + (d.charset || ''));
    lines.push('Viewport:    ' + (d.viewport || ''));
    const og = d.og || {};
    if (Object.keys(og).length) {
      lines.push('');
      lines.push('── Open Graph ──');
      Object.keys(og).forEach(k => lines.push('og:' + k.padEnd(12) + ' ' + og[k]));
    }
    const tw = d.twitter || {};
    if (Object.keys(tw).length) {
      lines.push('');
      lines.push('── Twitter ──');
      Object.keys(tw).forEach(k => lines.push('twitter:' + k.padEnd(10) + ' ' + tw[k]));
    }
    if (d.h1s && d.h1s.length) {
      lines.push('');
      lines.push('── H1 Tags ──');
      d.h1s.forEach(h => lines.push('  ' + h));
    }
    if (d.jsonLd && d.jsonLd.length) {
      lines.push('');
      lines.push('── JSON-LD (' + d.jsonLd.length + ') ──');
      d.jsonLd.forEach((item, i) => {
        lines.push('#' + (i + 1) + ' ' + (item['@type'] || 'unknown'));
        lines.push(JSON.stringify(item, null, 2));
      });
    }
    lines.push('');
    lines.push('── Stats ──');
    lines.push('Links:   ' + (d.links || 0));
    lines.push('Images:  ' + (d.images || 0));
    lines.push('Scripts: ' + (d.scripts || 0));
    return lines.join('\n');
  }

  // Copy/Export handlers for both Page Kit sub-tab and standalone panel-meta
  function wireCopyBtn(id) {
    document.getElementById(id)?.addEventListener('click', () => {
      if (!_lastMetadata) return;
      const text = formatMetadataAsText(_lastMetadata);
      navigator.clipboard?.writeText(text).then(() => {
        if (typeof showLsToast === 'function') showLsToast('Metadata copied ✓');
      }).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      });
    });
  }
  wireCopyBtn('metaCopyBtn');
  wireCopyBtn('metaCopyBtn2');

  function wireExportBtn(btnId, menuId, formatAttr) {
    const exportBtn  = document.getElementById(btnId);
    const exportMenu = document.getElementById(menuId);
    exportBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (exportMenu) exportMenu.style.display = exportMenu.style.display === 'none' ? 'block' : 'none';
    });
    exportMenu?.querySelectorAll('[' + formatAttr + ']').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!_lastMetadata) return;
        const fmt = item.getAttribute(formatAttr);
        let blob, filename;
        let domain = 'page';
        try { domain = new URL(_lastMetadata.url).hostname; } catch(_) {}
        if (fmt === 'json') {
          blob = new Blob([JSON.stringify(_lastMetadata, null, 2)], { type: 'application/json' });
          filename = 'metadata-' + domain + '-' + Date.now() + '.json';
        } else {
          blob = new Blob([formatMetadataAsText(_lastMetadata)], { type: 'text/plain' });
          filename = 'metadata-' + domain + '-' + Date.now() + '.txt';
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
        if (exportMenu) exportMenu.style.display = 'none';
        if (typeof showLsToast === 'function') showLsToast('Metadata exported ✓');
      });
    });
  }
  wireExportBtn('metaExportBtn',  'metaExportMenu',  'data-meta-format');
  wireExportBtn('metaExportBtn2', 'metaExportMenu2', 'data-meta-format2');
  // Close menu on outside click
  document.addEventListener('click', () => {
    if (metaExportMenu) metaExportMenu.style.display = 'none';
  });

  // ── Init ──────────────────────────────────────────────────────────────────
  loadViewports().then(renderViewportList);
  if (window.qakitWorkspacePanel && new URLSearchParams(location.search).get('sub') === 'meta') {
    loadMetadata();
  }
};
