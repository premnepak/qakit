// encoder-decoder.js — QAKit Standalone & Workspace Encoder / Decoder Workbench

(function () {
  'use strict';

  const SUB_TABS = ['jwt', 'url', 'base64', 'html', 'hex', 'hash'];
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder('utf-8', { fatal: false });

  // ── Shared DOM & Formatting Helpers ───────────────────────────────────────
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function byteLength(str) {
    return textEncoder.encode(str || '').length;
  }

  function formatStats(str, extra) {
    const s = str || '';
    const base = `${s.length} chars · ${byteLength(s)} B`;
    return extra ? `${base} · ${extra}` : base;
  }

  function copyText(text, btn) {
    if (!text || String(text).startsWith('Error:')) return;
    navigator.clipboard?.writeText(text).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    });
    if (btn) {
      const label = btn.querySelector('span');
      const target = label || btn;
      const orig = target.textContent;
      target.textContent = '✓ Copied';
      btn.style.color = 'var(--accent)';
      btn.style.borderColor = 'var(--accent)';
      setTimeout(() => {
        target.textContent = orig;
        btn.style.color = '';
        btn.style.borderColor = '';
      }, 1300);
    }
  }

  function showErrorBanner(container, msg) {
    container.textContent = '';
    container.appendChild(el('div', 'ed-error-banner', msg));
  }

  // ── Theme Sync (QAKit Settings + Local Toggle) ────────────────────────────
  const themeBtn = document.getElementById('edThemeToggle');

  function setThemeIcon(isDark) {
    if (!themeBtn) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const paths = isDark
      ? [
          { tag: 'circle', cx: '12', cy: '12', r: '4' },
          { tag: 'path', d: 'M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41' },
        ]
      : [{ tag: 'path', d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' }];
    paths.forEach(p => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', p.tag);
      Object.entries(p).forEach(([k, v]) => {
        if (k !== 'tag') node.setAttribute(k, v);
      });
      svg.appendChild(node);
    });
    themeBtn.textContent = '';
    themeBtn.appendChild(svg);
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('dark-theme', isDark);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', isDark ? 'dark' : 'light');
    if (themeBtn) {
      setThemeIcon(isDark);
      themeBtn.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    }
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get('qa_tools_settings', data => {
        if (data?.qa_tools_settings?.theme) {
          applyTheme(data.qa_tools_settings.theme);
        }
      });
      chrome.storage.onChanged?.addListener((changes, area) => {
        if (area === 'local' && changes.qa_tools_settings) {
          applyTheme(changes.qa_tools_settings.newValue?.theme);
        }
      });
    } else {
      applyTheme(localStorage.getItem('qakit_ed_theme') || 'light');
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  themeBtn?.addEventListener('click', () => {
    const next = document.body.classList.contains('dark-theme') ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem('qakit_ed_theme', next);
    } catch { /* ignore */ }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        chrome.storage.local.get('qa_tools_settings', data => {
          const cur = data?.qa_tools_settings || {};
          chrome.storage.local.set({ qa_tools_settings: { ...cur, theme: next } });
        });
      }
    } catch { /* ignore */ }
  });

  // ── Sub-tab Navigation & Hash Routing ───────────────────────────────────
  const utilTabs = document.querySelectorAll('.util-subtab');
  let activeSub = 'jwt';

  function activateSub(sub) {
    if (!SUB_TABS.includes(sub)) sub = 'jwt';
    activeSub = sub;
    utilTabs.forEach(btn => btn.classList.toggle('active', btn.dataset.sub === sub));
    document.querySelectorAll('.util-sub').forEach(panel => {
      const active = panel.id === 'utilsub-' + sub;
      panel.style.display = active ? 'flex' : 'none';
      panel.classList.toggle('active', active);
    });
    hideDetectBanner();
  }

  utilTabs.forEach(btn => {
    btn.addEventListener('click', () => activateSub(btn.dataset.sub));
  });

  // ── Smart Auto-Detect Banner ──────────────────────────────────────────────
  const detectBar = document.getElementById('edDetectBar');
  const detectLabel = document.getElementById('edDetectLabel');
  const detectSwitchBtn = document.getElementById('edDetectSwitchBtn');
  let detectTarget = null;
  let detectValue = '';

  function hideDetectBanner() {
    if (detectBar) detectBar.hidden = true;
    detectTarget = null;
  }

  function inspectForSuggestion(value, currentSub) {
    const v = (value || '').trim();
    if (!v || v.length < 6) {
      hideDetectBanner();
      return;
    }
    if (currentSub !== 'jwt' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(v)) {
      detectTarget = 'jwt';
      detectValue = v;
      detectLabel.textContent = 'JWT detected';
      detectBar.hidden = false;
      return;
    }
    if (currentSub !== 'url' && (/^https?:\/\/\S+/.test(v) || /%[0-9A-Fa-f]{2}/.test(v))) {
      detectTarget = 'url';
      detectValue = v;
      detectLabel.textContent = 'URL / encoded text detected';
      detectBar.hidden = false;
      return;
    }
    if (currentSub !== 'html' && /&(amp|lt|gt|quot|#39|#x[0-9a-f]+);/i.test(v)) {
      detectTarget = 'html';
      detectValue = v;
      detectLabel.textContent = 'HTML entities detected';
      detectBar.hidden = false;
      return;
    }
    hideDetectBanner();
  }

  detectSwitchBtn?.addEventListener('click', () => {
    if (!detectTarget) return;
    const target = detectTarget;
    const val = detectValue;
    activateSub(target);
    if (target === 'jwt') {
      jwtInput.value = val;
      runJwtDecode();
    } else if (target === 'url') {
      urlInput.value = val;
      lastUrlOp = 'decode';
      runUrlOp('decode');
    } else if (target === 'html') {
      htmlInput.value = val;
      runHtmlOp('htmlDec');
    }
  });

  // ── Base64UTF-8 & Base64URL Helpers ───────────────────────────────────────
  function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
    const bin = atob(clean + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function utf8ToBase64(str) {
    return bytesToBase64(textEncoder.encode(str));
  }

  function base64ToUtf8(b64) {
    return textDecoder.decode(base64ToBytes(b64));
  }

  function utf8ToBase64Url(str) {
    return utf8ToBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUtf8(str) {
    return base64ToUtf8(str);
  }

  function bufferToHex(buf, upper) {
    const hex = Array.from(new Uint8Array(buf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return upper ? hex.toUpperCase() : hex;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 1. JWT Workbench
  // ══════════════════════════════════════════════════════════════════════════
  const jwtInput = document.getElementById('jwtInput');
  const jwtVisualizer = document.getElementById('jwtVisualizer');
  const jwtVerifySecret = document.getElementById('jwtVerifySecret');
  const jwtStatusRow = document.getElementById('jwtStatusRow');
  const jwtSigStatus = document.getElementById('jwtSigStatus');
  const jwtLiveToggle = document.getElementById('jwtLiveToggle');
  const jwtDecodeBtn = document.getElementById('jwtDecodeBtn');
  const jwtCopyBtn = document.getElementById('jwtCopyBtn');
  const jwtSampleBtn = document.getElementById('jwtSampleBtn');
  const jwtClearBtn = document.getElementById('jwtClearBtn');
  const jwtDecodeOut = document.getElementById('jwtDecodeOut');

  const jwtHdrInput = document.getElementById('jwtHdrInput');
  const jwtPayInput = document.getElementById('jwtPayInput');
  const jwtSignSecret = document.getElementById('jwtSignSecret');
  const jwtEncodeBtn = document.getElementById('jwtEncodeBtn');
  const jwtEnCopyBtn = document.getElementById('jwtEnCopyBtn');
  const jwtEncodeOut = document.getElementById('jwtEncodeOut');
  const jwtAddExpBtn = document.getElementById('jwtAddExpBtn');
  const jwtFmtJsonBtn = document.getElementById('jwtFmtJsonBtn');

  const SAMPLE_JWT =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
    'eyJzdWIiOiJ1c2VyXzQ5MjEiLCJuYW1lIjoiQWRhIExvdmVsYWNlIiwicm9sZSI6InFhX2VuZ2luZWVyIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjIwMDAwMDAwMDB9.' +
    'c2lnbmF0dXJlX3NhbXBsZV9wbGFjZWhvbGRlcg';

  function decodeJWT(token) {
    const parts = (token || '').trim().split('.');
    if (parts.length !== 3) return null;
    try {
      const header = JSON.parse(base64UrlToUtf8(parts[0]));
      const payload = JSON.parse(base64UrlToUtf8(parts[1]));
      return {
        header,
        payload,
        signature: parts[2],
        raw: { header: parts[0], payload: parts[1], sig: parts[2] },
      };
    } catch {
      return null;
    }
  }

  function renderJwtVisualizer(parts) {
    if (!parts || parts.length !== 3) {
      jwtVisualizer.hidden = true;
      jwtVisualizer.textContent = '';
      return;
    }
    jwtVisualizer.textContent = '';
    jwtVisualizer.appendChild(el('span', 'jwt-seg-pill jwt-seg-hdr', `Header ${parts[0].length}B`));
    jwtVisualizer.appendChild(el('span', 'jwt-seg-pill jwt-seg-pay', `Payload ${parts[1].length}B`));
    jwtVisualizer.appendChild(el('span', 'jwt-seg-pill jwt-seg-sig', `Sig ${parts[2].length}B`));
    jwtVisualizer.hidden = false;
  }

  function appendHighlightedJson(pre, jsonStr) {
    const tokenRe = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?|[{}\[\]]|,)/g;
    let lastIdx = 0;
    let m;
    while ((m = tokenRe.exec(jsonStr)) !== null) {
      if (m.index > lastIdx) {
        pre.appendChild(document.createTextNode(jsonStr.slice(lastIdx, m.index)));
      }
      const tok = m[0];
      if (tok.startsWith('"')) {
        if (tok.endsWith(':')) {
          const colonIdx = tok.lastIndexOf(':');
          pre.appendChild(el('span', 'ed-json-k', tok.slice(0, colonIdx)));
          pre.appendChild(el('span', 'ed-json-punct', tok.slice(colonIdx)));
        } else {
          pre.appendChild(el('span', 'ed-json-s', tok));
        }
      } else if (tok === 'true') {
        pre.appendChild(el('span', 'ed-json-bt', 'true'));
      } else if (tok === 'false') {
        pre.appendChild(el('span', 'ed-json-bf', 'false'));
      } else if (tok === 'null') {
        pre.appendChild(el('span', 'ed-json-null', 'null'));
      } else if (tok === '{' || tok === '}' || tok === '[' || tok === ']') {
        pre.appendChild(el('span', 'ed-json-brace', tok));
      } else if (tok === ',') {
        pre.appendChild(el('span', 'ed-json-punct', ','));
      } else {
        pre.appendChild(el('span', 'ed-json-n', tok));
      }
      lastIdx = tokenRe.lastIndex;
    }
    if (lastIdx < jsonStr.length) {
      pre.appendChild(document.createTextNode(jsonStr.slice(lastIdx)));
    }
  }

  function buildJwtBlock(label, contentText, colorCss, copyValue, isJson) {
    const block = el('div', 'jwt-block');
    const head = el('div', 'jwt-block-head');
    const title = el('span', '', label);
    title.style.color = colorCss;
    head.appendChild(title);
    if (copyValue) {
      const btn = el('button', 'btn-sm', 'Copy');
      btn.type = 'button';
      btn.addEventListener('click', () => copyText(copyValue, btn));
      head.appendChild(btn);
    }
    const body = el('pre', 'jwt-block-body');
    if (isJson) appendHighlightedJson(body, contentText);
    else body.textContent = contentText;
    block.appendChild(head);
    block.appendChild(body);
    return block;
  }

  function buildExpiryBadge(payload) {
    if (!payload || typeof payload.exp !== 'number') return null;
    const exp = new Date(payload.exp * 1000);
    const now = new Date();
    const expired = exp < now;
    const diff = Math.abs(exp - now);
    const mins = Math.floor(diff / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);
    const when = days ? `${days}d ${hrs % 24}h` : hrs ? `${hrs}h ${mins % 60}m` : `${mins}m`;
    const text = `${expired ? '⚠ Expired ' : '✓ Expires in '}${when} · ${exp.toLocaleString()}`;
    return el('div', `ed-badge ${expired ? 'ed-badge-warn' : 'ed-badge-ok'}`, text);
  }

  const HMAC_ALG_MAP = {
    HS256: 'SHA-256',
    HS384: 'SHA-384',
    HS512: 'SHA-512',
  };

  async function signHmac(alg, signingInput, secret) {
    const hashName = HMAC_ALG_MAP[alg];
    if (!hashName || !crypto?.subtle) return null;
    const key = await crypto.subtle.importKey(
      'raw',
      textEncoder.encode(secret),
      { name: 'HMAC', hash: hashName },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(signingInput));
    return bytesToBase64(new Uint8Array(sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function updateJwtSigStatus(decoded) {
    if (!decoded) {
      jwtSigStatus.hidden = true;
      if (jwtStatusRow) jwtStatusRow.hidden = true;
      return;
    }
    const alg = String(decoded.header?.alg || '').toUpperCase();
    const secret = jwtVerifySecret.value;

    if (decoded.signature === 'UNSIGNED' || alg === 'NONE') {
      jwtSigStatus.hidden = false;
      if (jwtStatusRow) jwtStatusRow.hidden = false;
      jwtSigStatus.className = 'ed-badge ed-badge-muted';
      jwtSigStatus.textContent = 'Unsigned';
      return;
    }
    if (!HMAC_ALG_MAP[alg]) {
      jwtSigStatus.hidden = false;
      if (jwtStatusRow) jwtStatusRow.hidden = false;
      jwtSigStatus.className = 'ed-badge ed-badge-info';
      jwtSigStatus.textContent = `${alg || 'Unknown'} (verify unsupported)`;
      return;
    }
    if (!secret) {
      jwtSigStatus.hidden = true;
      if (jwtStatusRow) jwtStatusRow.hidden = true;
      return;
    }
    jwtSigStatus.hidden = false;
    if (jwtStatusRow) jwtStatusRow.hidden = false;
    try {
      const expected = await signHmac(alg, `${decoded.raw.header}.${decoded.raw.payload}`, secret);
      const valid = expected === decoded.signature;
      jwtSigStatus.className = `ed-badge ${valid ? 'ed-badge-ok' : 'ed-badge-warn'}`;
      jwtSigStatus.textContent = valid ? `✓ ${alg} Signature Verified` : `✕ Invalid ${alg} Signature`;
    } catch {
      jwtSigStatus.className = 'ed-badge ed-badge-warn';
      jwtSigStatus.textContent = 'Verification failed';
    }
  }

  function runJwtDecode() {
    const token = jwtInput.value.trim();
    if (!token) {
      jwtVisualizer.hidden = true;
      jwtSigStatus.hidden = true;
      showErrorBanner(jwtDecodeOut, 'Paste a JWT token above');
      return;
    }
    const parts = token.split('.');
    if (parts.length === 3) renderJwtVisualizer(parts);
    else jwtVisualizer.hidden = true;

    const r = decodeJWT(token);
    if (!r) {
      jwtSigStatus.hidden = true;
      showErrorBanner(jwtDecodeOut, 'Invalid JWT — must have 3 dot-separated base64url parts with valid JSON');
      return;
    }

    jwtDecodeOut.textContent = '';
    const expBadge = buildExpiryBadge(r.payload);
    if (expBadge) {
      const metaRow = el('div', 'jwt-meta-row');
      metaRow.appendChild(expBadge);
      jwtDecodeOut.appendChild(metaRow);
    }

    const hdrJson = JSON.stringify(r.header, null, 2);
    const payJson = JSON.stringify(r.payload, null, 2);
    const grid = el('div', 'jwt-blocks-grid');
    grid.appendChild(buildJwtBlock('HEADER', hdrJson, 'var(--info)', hdrJson, true));
    grid.appendChild(buildJwtBlock('PAYLOAD', payJson, 'var(--accent)', payJson, true));
    jwtDecodeOut.appendChild(grid);
    jwtDecodeOut.appendChild(buildJwtBlock('SIGNATURE', r.signature, 'var(--violet)', r.signature, false));
    updateJwtSigStatus(r);
  }

  jwtDecodeBtn?.addEventListener('click', runJwtDecode);
  jwtInput?.addEventListener('input', () => {
    if (jwtLiveToggle?.checked) {
      if (!jwtInput.value.trim()) {
        jwtDecodeOut.textContent = '';
        jwtVisualizer.hidden = true;
        jwtSigStatus.hidden = true;
        return;
      }
      runJwtDecode();
    }
  });
  jwtVerifySecret?.addEventListener('input', () => {
    const r = decodeJWT(jwtInput.value);
    if (r) updateJwtSigStatus(r);
  });

  jwtCopyBtn?.addEventListener('click', () => {
    const r = decodeJWT(jwtInput.value);
    if (r) copyText(JSON.stringify({ header: r.header, payload: r.payload }, null, 2), jwtCopyBtn);
  });

  jwtSampleBtn?.addEventListener('click', () => {
    jwtInput.value = SAMPLE_JWT;
    runJwtDecode();
  });

  jwtClearBtn?.addEventListener('click', () => {
    jwtInput.value = '';
    jwtVerifySecret.value = '';
    jwtDecodeOut.textContent = '';
    jwtVisualizer.hidden = true;
    jwtSigStatus.hidden = true;
    if (jwtStatusRow) jwtStatusRow.hidden = true;
  });

  async function buildEncodedJwt(headerStr, payloadStr, secret) {
    let headerObj;
    try {
      headerObj = JSON.parse(headerStr);
      JSON.parse(payloadStr);
    } catch {
      return null;
    }
    const h = utf8ToBase64Url(headerStr);
    const p = utf8ToBase64Url(payloadStr);
    if (!secret) return `${h}.${p}.UNSIGNED`;
    const alg = String(headerObj?.alg || 'HS256').toUpperCase();
    const sig = await signHmac(alg, `${h}.${p}`, secret);
    if (!sig) return `${h}.${p}.UNSIGNED`;
    return `${h}.${p}.${sig}`;
  }

  let lastEncodedJwt = '';

  async function runJwtEncode() {
    const h = jwtHdrInput.value.trim() || '{"alg":"HS256","typ":"JWT"}';
    const p = jwtPayInput.value.trim();
    if (!p) {
      showErrorBanner(jwtEncodeOut, 'Enter payload JSON');
      return;
    }
    const secret = jwtSignSecret?.value || '';
    const token = await buildEncodedJwt(h, p, secret);
    if (!token) {
      showErrorBanner(jwtEncodeOut, 'Invalid JSON in header or payload');
      return;
    }
    lastEncodedJwt = token;
    jwtEncodeOut.textContent = '';
    const badgeText = secret
      ? '✓ Signed locally with HMAC secret'
      : '⚠ Signature is UNSIGNED — for testing only';
    jwtEncodeOut.appendChild(
      el('div', `ed-badge ${secret ? 'ed-badge-ok' : 'ed-badge-muted'}`, badgeText)
    );
    const pre = el('pre', 'jwt-block-body', token);
    pre.style.marginTop = '8px';
    pre.style.border = '1px solid var(--border)';
    pre.style.borderRadius = '8px';
    pre.style.background = 'var(--card)';
    jwtEncodeOut.appendChild(pre);
  }

  jwtEncodeBtn?.addEventListener('click', runJwtEncode);

  jwtEnCopyBtn?.addEventListener('click', async () => {
    if (!lastEncodedJwt) await runJwtEncode();
    if (lastEncodedJwt) copyText(lastEncodedJwt, jwtEnCopyBtn);
  });

  jwtAddExpBtn?.addEventListener('click', () => {
    const now = Math.floor(Date.now() / 1000);
    let obj = { sub: 'user123' };
    try {
      const raw = jwtPayInput.value.trim();
      if (raw) obj = JSON.parse(raw);
    } catch { /* fallback to default */ }
    obj.iat = now;
    obj.exp = now + 3600;
    jwtPayInput.value = JSON.stringify(obj, null, 2);
  });

  jwtFmtJsonBtn?.addEventListener('click', () => {
    try {
      jwtHdrInput.value = JSON.stringify(JSON.parse(jwtHdrInput.value), null, 2);
    } catch { /* ignore */ }
    try {
      if (jwtPayInput.value.trim()) {
        jwtPayInput.value = JSON.stringify(JSON.parse(jwtPayInput.value), null, 2);
      }
    } catch { /* ignore */ }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 2. URL Workbench
  // ══════════════════════════════════════════════════════════════════════════
  const urlInput = document.getElementById('urlInput');
  const urlOutput = document.getElementById('urlOutput');
  const urlEncodeBtn = document.getElementById('urlEncodeBtn');
  const urlFullEncBtn = document.getElementById('urlFullEncBtn');
  const urlDecodeBtn = document.getElementById('urlDecodeBtn');
  const urlLiveToggle = document.getElementById('urlLiveToggle');
  const urlSwapBtn = document.getElementById('urlSwapBtn');
  const urlSampleBtn = document.getElementById('urlSampleBtn');
  const urlClearBtn = document.getElementById('urlClearBtn');
  const urlCopyBtn = document.getElementById('urlCopyBtn');
  const urlInStats = document.getElementById('urlInStats');
  const urlOutStats = document.getElementById('urlOutStats');
  const urlInspectorCard = document.getElementById('urlInspectorCard');
  const urlPartsSummary = document.getElementById('urlPartsSummary');
  const urlParamsWrap = document.getElementById('urlParamsWrap');
  const urlParamsBody = document.getElementById('urlParamsBody');
  const urlParamCount = document.getElementById('urlParamCount');

  let lastUrlOp = 'encodeComponent';

  function updateUrlInspector(raw) {
    const val = (raw || '').trim();
    if (!val) {
      urlInspectorCard.hidden = true;
      return;
    }
    let parsed = null;
    try {
      if (/^https?:\/\//i.test(val)) parsed = new URL(val);
      else if (val.includes('?') || (val.includes('=') && !val.includes('\n'))) {
        const qs = val.startsWith('?') ? val : val.includes('?') ? val.slice(val.indexOf('?')) : '?' + val;
        parsed = { origin: '', pathname: '', hash: '', searchParams: new URLSearchParams(qs) };
      }
    } catch {
      parsed = null;
    }

    if (!parsed) {
      urlInspectorCard.hidden = true;
      return;
    }

    const entries = Array.from(parsed.searchParams.entries());
    const hasParts = Boolean(parsed.origin || parsed.pathname);
    if (!hasParts && entries.length === 0) {
      urlInspectorCard.hidden = true;
      return;
    }

    urlInspectorCard.hidden = false;
    urlPartsSummary.textContent = '';
    if (parsed.origin) urlPartsSummary.appendChild(el('span', 'ed-stat-pill', `Origin: ${parsed.origin}`));
    if (parsed.pathname && parsed.pathname !== '/') {
      urlPartsSummary.appendChild(el('span', 'ed-stat-pill', `Path: ${parsed.pathname}`));
    }
    if (parsed.hash) urlPartsSummary.appendChild(el('span', 'ed-stat-pill', `Hash: ${parsed.hash}`));

    urlParamCount.textContent = `${entries.length} param${entries.length === 1 ? '' : 's'}`;
    urlParamsBody.textContent = '';
    if (entries.length > 0) {
      urlParamsWrap.hidden = false;
      entries.forEach(([k, v]) => {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', 'mono-cell', k));
        tr.appendChild(el('td', 'mono-cell', v));
        const tdAction = document.createElement('td');
        const cBtn = el('button', 'btn-sm', 'Copy');
        cBtn.type = 'button';
        cBtn.addEventListener('click', () => copyText(v, cBtn));
        tdAction.appendChild(cBtn);
        tr.appendChild(tdAction);
        urlParamsBody.appendChild(tr);
      });
    } else {
      urlParamsWrap.hidden = true;
    }
  }

  function showInlineError(bannerId, msg) {
    const b = document.getElementById(bannerId);
    if (!b) return;
    b.hidden = false;
    showErrorBanner(b, msg);
  }
  function clearInlineError(bannerId) {
    const b = document.getElementById(bannerId);
    if (!b) return;
    b.hidden = true;
    b.textContent = '';
  }

  function runUrlOp(op) {
    lastUrlOp = op;
    const val = urlInput.value;
    urlInStats.textContent = formatStats(val);
    clearInlineError('urlErrorBanner');
    try {
      if (op === 'encodeComponent') urlOutput.value = encodeURIComponent(val);
      else if (op === 'encodeURI') urlOutput.value = encodeURI(val);
      else {
        try {
          urlOutput.value = decodeURIComponent(val);
        } catch {
          urlOutput.value = decodeURIComponent(val.replace(/\+/g, ' '));
        }
      }
    } catch {
      urlOutput.value = '';
      showInlineError('urlErrorBanner', 'Invalid URL encoding');
    }
    urlOutStats.textContent = formatStats(urlOutput.value);
    updateUrlInspector(val);
  }

  urlEncodeBtn?.addEventListener('click', () => runUrlOp('encodeComponent'));
  urlFullEncBtn?.addEventListener('click', () => runUrlOp('encodeURI'));
  urlDecodeBtn?.addEventListener('click', () => runUrlOp('decode'));
  urlCopyBtn?.addEventListener('click', () => copyText(urlOutput.value, urlCopyBtn));

  urlInput?.addEventListener('input', () => {
    inspectForSuggestion(urlInput.value, 'url');
    if (urlLiveToggle?.checked) runUrlOp(lastUrlOp);
    else {
      urlInStats.textContent = formatStats(urlInput.value);
      updateUrlInspector(urlInput.value);
    }
  });

  urlSwapBtn?.addEventListener('click', () => {
    if (!urlOutput.value || urlOutput.value.startsWith('Error:')) return;
    urlInput.value = urlOutput.value;
    runUrlOp(lastUrlOp === 'decode' ? 'encodeComponent' : 'decode');
  });

  urlSampleBtn?.addEventListener('click', () => {
    urlInput.value = 'https://api.example.com/v2/search?q=hello%20world&tag=qa%2Bdev&page=1#results';
    runUrlOp('decode');
  });

  urlClearBtn?.addEventListener('click', () => {
    urlInput.value = '';
    urlOutput.value = '';
    clearInlineError('urlErrorBanner');
    urlInStats.textContent = formatStats('');
    urlOutStats.textContent = formatStats('');
    urlInspectorCard.hidden = true;
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 3. Base64 Workbench
  // ══════════════════════════════════════════════════════════════════════════
  const b64Input = document.getElementById('b64Input');
  const b64Output = document.getElementById('b64Output');
  const b64EncodeBtn = document.getElementById('b64EncodeBtn');
  const b64UrlEncBtn = document.getElementById('b64UrlEncBtn');
  const b64DecodeBtn = document.getElementById('b64DecodeBtn');
  const b64LiveToggle = document.getElementById('b64LiveToggle');
  const b64SwapBtn = document.getElementById('b64SwapBtn');
  const b64SampleBtn = document.getElementById('b64SampleBtn');
  const b64ClearBtn = document.getElementById('b64ClearBtn');
  const b64CopyBtn = document.getElementById('b64CopyBtn');
  const b64InStats = document.getElementById('b64InStats');
  const b64OutStats = document.getElementById('b64OutStats');
  const b64ImgPreview = document.getElementById('b64ImgPreview');
  const b64ImgEl = document.getElementById('b64ImgEl');
  const b64ImgMeta = document.getElementById('b64ImgMeta');

  let lastB64Op = 'encode';

  function updateBase64ImagePreview(candidate) {
    const v = (candidate || '').trim();
    if (/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(v)) {
      b64ImgEl.src = v;
      b64ImgEl.onload = () => {
        b64ImgMeta.textContent = `Image preview · ${b64ImgEl.naturalWidth} × ${b64ImgEl.naturalHeight} px`;
      };
      b64ImgPreview.hidden = false;
    } else {
      b64ImgPreview.hidden = true;
      b64ImgEl.removeAttribute('src');
    }
  }

  function runB64Op(op) {
    lastB64Op = op;
    const val = b64Input.value;
    b64InStats.textContent = formatStats(val);
    clearInlineError('b64ErrorBanner');
    let failed = false;
    try {
      if (op === 'encode') b64Output.value = utf8ToBase64(val);
      else if (op === 'url') b64Output.value = utf8ToBase64Url(val);
      else b64Output.value = base64ToUtf8(val);
    } catch {
      failed = true;
      b64Output.value = '';
      showInlineError('b64ErrorBanner', 'Invalid Base64 input');
    }
    const inB = byteLength(val);
    const outB = byteLength(b64Output.value);
    const delta = inB > 0 && !failed
      ? `${outB >= inB ? '+' : ''}${Math.round(((outB - inB) / inB) * 100)}%`
      : '';
    b64OutStats.textContent = formatStats(b64Output.value, delta);
    updateBase64ImagePreview(val);
  }

  b64EncodeBtn?.addEventListener('click', () => runB64Op('encode'));
  b64UrlEncBtn?.addEventListener('click', () => runB64Op('url'));
  b64DecodeBtn?.addEventListener('click', () => runB64Op('decode'));
  b64CopyBtn?.addEventListener('click', () => copyText(b64Output.value, b64CopyBtn));

  b64Input?.addEventListener('input', () => {
    inspectForSuggestion(b64Input.value, 'base64');
    if (b64LiveToggle?.checked) runB64Op(lastB64Op);
    else {
      b64InStats.textContent = formatStats(b64Input.value);
      updateBase64ImagePreview(b64Input.value);
    }
  });

  b64SwapBtn?.addEventListener('click', () => {
    if (!b64Output.value || b64Output.value.startsWith('Error:')) return;
    b64Input.value = b64Output.value;
    runB64Op(lastB64Op === 'decode' ? 'encode' : 'decode');
  });

  b64SampleBtn?.addEventListener('click', () => {
    b64Input.value = 'QAKit · UTF-8 ✓ Base64 Workbench';
    runB64Op('encode');
  });

  b64ClearBtn?.addEventListener('click', () => {
    b64Input.value = '';
    b64Output.value = '';
    b64InStats.textContent = formatStats('');
    b64OutStats.textContent = formatStats('');
    b64ImgPreview.hidden = true;
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 4. HTML Entities, JSON Escape & Unicode Escape
  // ══════════════════════════════════════════════════════════════════════════
  const htmlInput = document.getElementById('htmlInput');
  const htmlOutput = document.getElementById('htmlOutput');
  const htmlInStats = document.getElementById('htmlInStats');
  const htmlOutStats = document.getElementById('htmlOutStats');

  const HTML_ENC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const HTML_DEC_MAP = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: '\u00A0' };

  function htmlEncode(str) {
    return str.replace(/[&<>"']/g, ch => HTML_ENC_MAP[ch]);
  }

  function htmlDecode(str) {
    return str.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, ent) => {
      if (ent.startsWith('#x') || ent.startsWith('#X')) {
        const cp = parseInt(ent.slice(2), 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : full;
      }
      if (ent.startsWith('#')) {
        const cp = parseInt(ent.slice(1), 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : full;
      }
      return HTML_DEC_MAP[ent] ?? full;
    });
  }

  function unicodeEscape(str) {
    return Array.from(str)
      .map(ch => {
        const cp = ch.codePointAt(0);
        if (cp <= 0x7f) return ch;
        if (cp <= 0xffff) return '\\u' + cp.toString(16).padStart(4, '0');
        return '\\u{' + cp.toString(16) + '}';
      })
      .join('');
  }

  function unicodeUnescape(str) {
    return str
      .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }

  let lastHtmlOp = 'htmlEnc';

  const htmlLiveToggle = document.getElementById('htmlLiveToggle');

  function runHtmlOp(op) {
    lastHtmlOp = op;
    const val = htmlInput.value;
    htmlInStats.textContent = formatStats(val);
    clearInlineError('htmlErrorBanner');
    try {
      if (op === 'htmlEnc') htmlOutput.value = htmlEncode(val);
      else if (op === 'htmlDec') htmlOutput.value = htmlDecode(val);
      else if (op === 'jsonEsc') htmlOutput.value = JSON.stringify(val).slice(1, -1);
      else if (op === 'jsonUnesc') {
        const wrapped = val.startsWith('"') && val.endsWith('"') ? val : `"${val}"`;
        htmlOutput.value = JSON.parse(wrapped);
      } else if (op === 'uniEsc') htmlOutput.value = unicodeEscape(val);
      else htmlOutput.value = unicodeUnescape(val);
    } catch {
      htmlOutput.value = '';
      showInlineError('htmlErrorBanner', 'Invalid escape sequence');
    }
    htmlOutStats.textContent = formatStats(htmlOutput.value);
  }

  document.getElementById('htmlEncBtn')?.addEventListener('click', () => runHtmlOp('htmlEnc'));
  document.getElementById('htmlDecBtn')?.addEventListener('click', () => runHtmlOp('htmlDec'));
  document.getElementById('jsonEscBtn')?.addEventListener('click', () => runHtmlOp('jsonEsc'));
  document.getElementById('jsonUnescBtn')?.addEventListener('click', () => runHtmlOp('jsonUnesc'));
  document.getElementById('uniEscBtn')?.addEventListener('click', () => runHtmlOp('uniEsc'));
  document.getElementById('uniUnescBtn')?.addEventListener('click', () => runHtmlOp('uniUnesc'));
  document.getElementById('htmlCopyBtn')?.addEventListener('click', e => copyText(htmlOutput.value, e.currentTarget));
  document.getElementById('htmlSwapBtn')?.addEventListener('click', () => {
    if (!htmlOutput.value || htmlOutput.value.startsWith('Error:')) return;
    htmlInput.value = htmlOutput.value;
    runHtmlOp(lastHtmlOp);
  });
  document.getElementById('htmlSampleBtn')?.addEventListener('click', () => {
    htmlInput.value = '<div class="qa-card">Hello & "Welcome" — © 2026</div>';
    runHtmlOp('htmlEnc');
  });
  document.getElementById('htmlClearBtn')?.addEventListener('click', () => {
    htmlInput.value = '';
    htmlOutput.value = '';
    clearInlineError('htmlErrorBanner');
    htmlInStats.textContent = formatStats('');
    htmlOutStats.textContent = formatStats('');
  });
  htmlInput?.addEventListener('input', () => {
    if (htmlLiveToggle?.checked) runHtmlOp(lastHtmlOp);
    else htmlInStats.textContent = formatStats(htmlInput.value);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 5. Hex & Binary Workbench
  // ══════════════════════════════════════════════════════════════════════════
  const hexInput = document.getElementById('hexInput');
  const hexOutput = document.getElementById('hexOutput');
  const hexDelim = document.getElementById('hexDelim');
  const hexInStats = document.getElementById('hexInStats');
  const hexOutStats = document.getElementById('hexOutStats');

  const hexLiveToggle = document.getElementById('hexLiveToggle');
  let lastHexOp = 'hexEnc';

  function runHexOp(op) {
    lastHexOp = op;
    const val = hexInput.value;
    const delim = hexDelim?.value ?? ' ';
    hexInStats.textContent = formatStats(val);
    clearInlineError('hexErrorBanner');
    try {
      if (op === 'hexEnc') {
        const bytes = textEncoder.encode(val);
        hexOutput.value = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(delim);
      } else if (op === 'hexDec') {
        const clean = val.replace(/[^0-9a-fA-F]/g, '');
        if (clean.length % 2 !== 0) throw new Error('Odd hex length');
        const bytes = new Uint8Array(clean.length / 2);
        for (let i = 0; i < clean.length; i += 2) {
          bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
        }
        hexOutput.value = textDecoder.decode(bytes);
      } else if (op === 'binEnc') {
        const bytes = textEncoder.encode(val);
        hexOutput.value = Array.from(bytes).map(b => b.toString(2).padStart(8, '0')).join(delim);
      } else {
        const clean = val.replace(/[^01]/g, '');
        if (clean.length % 8 !== 0) throw new Error('Binary length must be multiple of 8');
        const bytes = new Uint8Array(clean.length / 8);
        for (let i = 0; i < clean.length; i += 8) {
          bytes[i / 8] = parseInt(clean.slice(i, i + 8), 2);
        }
        hexOutput.value = textDecoder.decode(bytes);
      }
    } catch (e) {
      hexOutput.value = '';
      showInlineError('hexErrorBanner', e.message || 'Invalid hex/binary input');
    }
    hexOutStats.textContent = formatStats(hexOutput.value);
  }

  document.getElementById('hexEncBtn')?.addEventListener('click', () => runHexOp('hexEnc'));
  document.getElementById('hexDecBtn')?.addEventListener('click', () => runHexOp('hexDec'));
  document.getElementById('binEncBtn')?.addEventListener('click', () => runHexOp('binEnc'));
  document.getElementById('binDecBtn')?.addEventListener('click', () => runHexOp('binDec'));
  document.getElementById('hexCopyBtn')?.addEventListener('click', e => copyText(hexOutput.value, e.currentTarget));
  document.getElementById('hexSwapBtn')?.addEventListener('click', () => {
    if (!hexOutput.value || hexOutput.value.startsWith('Error:')) return;
    hexInput.value = hexOutput.value;
    runHexOp(lastHexOp === 'hexEnc' ? 'hexDec' : lastHexOp === 'binEnc' ? 'binDec' : lastHexOp);
  });
  document.getElementById('hexSampleBtn')?.addEventListener('click', () => {
    hexInput.value = 'QAKit 🚀';
    runHexOp('hexEnc');
  });
  document.getElementById('hexClearBtn')?.addEventListener('click', () => {
    hexInput.value = '';
    hexOutput.value = '';
    clearInlineError('hexErrorBanner');
    hexInStats.textContent = formatStats('');
    hexOutStats.textContent = formatStats('');
  });
  hexInput?.addEventListener('input', () => {
    if (hexLiveToggle?.checked) runHexOp(lastHexOp);
    else hexInStats.textContent = formatStats(hexInput.value);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // 6. Hash Generator (Web Crypto API)
  // ══════════════════════════════════════════════════════════════════════════
  const hashInput = document.getElementById('hashInput');
  const hashHmacSecret = document.getElementById('hashHmacSecret');
  const hashUpperToggle = document.getElementById('hashUpperToggle');
  const hashResults = document.getElementById('hashResults');
  const hashInStats = document.getElementById('hashInStats');

  const HASH_ALGOS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

  async function renderHashes() {
    const val = hashInput?.value || '';
    const upper = Boolean(hashUpperToggle?.checked);
    hashInStats.textContent = formatStats(val);
    hashResults.textContent = '';

    if (!crypto?.subtle) {
      showErrorBanner(hashResults, 'Web Crypto API is unavailable in this context');
      return;
    }

    const bytes = textEncoder.encode(val);
    const items = await Promise.all(
      HASH_ALGOS.map(async alg => {
        const digest = await crypto.subtle.digest(alg, bytes);
        return { label: alg, value: bufferToHex(digest, upper) };
      })
    );

    const secret = hashHmacSecret?.value || '';
    if (secret) {
      const key = await crypto.subtle.importKey(
        'raw',
        textEncoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sig = await crypto.subtle.sign('HMAC', key, bytes);
      items.push({ label: 'HMAC-SHA256', value: bufferToHex(sig, upper) });
    }

    items.forEach(item => {
      const row = el('div', 'hash-row');
      const head = el('div', 'hash-row-head');
      head.appendChild(el('span', '', item.label));
      const cBtn = el('button', 'btn-sm', 'Copy');
      cBtn.type = 'button';
      cBtn.addEventListener('click', () => copyText(item.value, cBtn));
      head.appendChild(cBtn);
      row.appendChild(head);
      row.appendChild(el('div', 'hash-val', item.value));
      hashResults.appendChild(row);
    });
  }

  hashInput?.addEventListener('input', renderHashes);
  hashHmacSecret?.addEventListener('input', renderHashes);
  hashUpperToggle?.addEventListener('change', renderHashes);
  document.getElementById('hashSampleBtn')?.addEventListener('click', () => {
    hashInput.value = 'QAKit local-only cryptographic digest';
    renderHashes();
  });
  document.getElementById('hashClearBtn')?.addEventListener('click', () => {
    hashInput.value = '';
    hashHmacSecret.value = '';
    renderHashes();
  });

  // ── Keyboard Shortcuts ────────────────────────────────────────────────────
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      if (activeSub === 'jwt') runJwtDecode();
      else if (activeSub === 'url') runUrlOp(lastUrlOp);
      else if (activeSub === 'base64') runB64Op(lastB64Op);
      else if (activeSub === 'html') runHtmlOp(lastHtmlOp);
      else if (activeSub === 'hex') runHexOp(lastHexOp);
    }
  });

  // ── Initial Route ─────────────────────────────────────────────────────────
  const initialSub = location.hash.slice(1);
  activateSub(SUB_TABS.includes(initialSub) ? initialSub : 'jwt');
  renderHashes();
})();
