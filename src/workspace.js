// Local workspace navigation; page tools receive the explicitly selected tab.
const routes = {
  inspect: ['pagetools', 'inspect'],
  screenshots: ['pagetools', 'screenshot'],
  viewports: ['pagetools', 'responsive'],
  metadata: ['pagetools', 'meta'],
  audit: ['audit'], analytics: ['ddl'], console: ['console'],
  rules: ['rules'], 'intercept-log': ['intercept-log'], network: ['net'], headers: ['headers'],
  cookies: ['cookies'], storage: ['ls'], geolocation: ['geo'],
  environment: ['envmarker'], time: ['time'], settings: ['settings'],
  json: 'json-diff-tool.html', encode: 'encoder-decoder.html',
  compare: 'text-compare.html', help: 'help.html',
  changelog: 'changelog.html', privacy: 'privacy-policy.html', welcome: 'welcome.html',
};
const target = document.getElementById('targetTab');
const targetPicker = document.getElementById('targetPicker');
const status = document.getElementById('targetStatus');
const homeNote = document.getElementById('homeNote');
const homeNoteText = document.getElementById('homeNoteText');
const homeTargetCard = document.getElementById('homeTargetCard');
const homeTargetLabel = document.getElementById('homeTargetLabel');
const homeTargetName = document.getElementById('homeTargetName');
const homeTargetBtn = document.getElementById('homeTargetBtn');
const homeSearchBtn = document.getElementById('homeSearchBtn');
const frame = document.getElementById('workspacePage');
const home = document.getElementById('workspaceHome');
const layout = document.querySelector('.layout');
const menuButton = document.getElementById('workspaceMenuBtn');
const workspaceVersion = document.getElementById('workspaceVersion');
if (workspaceVersion) {
  const version = chrome.runtime?.getManifest?.()?.version;
  if (version) workspaceVersion.textContent = `v${version}`;
}
const search = document.getElementById('workspaceSearch');
const searchKbd = document.querySelector('.nav-search-kbd');
const searchEmpty = document.getElementById('workspaceSearchEmpty');
const rulesNavLink = document.querySelector('[data-testid="ws-nav-rules"]');
const rulesSubmenu = document.getElementById('rulesSubmenu');
const storageNavLink = document.querySelector('[data-testid="ws-nav-storage"]');
const storageSubmenu = document.getElementById('storageSubmenu');
const timeNavLink = document.querySelector('[data-testid="ws-nav-time"]');
const timeSubmenu = document.getElementById('timeSubmenu');
const RULE_TYPES = [
  'redirect-request', 'replace-string', 'query-param',
  'modify-request-body', 'modify-api-response',
  'modify-header', 'user-agent',
  'insert-scripts', 'cancel-request', 'delay-request',
];
const STORAGE_TYPES = ['local', 'session'];
const TIME_TABS = ['clock', 'timestamp'];
let selectedId = new URLSearchParams(location.search).get('target') || '';
try {
  chrome.storage?.local?.set({ qakit_analytics_all_tabs: true });
} catch (_) {}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_PATHS = {
  home: ['M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  inspect: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
  screenshots: ['M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'],
  viewports: ['M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M12 18h.01'],
  metadata: ['M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z', 'M7 7h.01'],
  audit: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  analytics: ['M13 2L3 14h9l-1 8 10-12h-9l1-8z'],
  console: ['M4 17l6-6-6-6', 'M12 19h8'],
  rules: ['M12 3v3m0 12v3M3 12h3m12 0h3', 'M7.5 7.5l2.1 2.1m4.8 4.8l2.1 2.1m0-9l-2.1 2.1m-4.8 4.8l-2.1 2.1'],
  'intercept-log': ['M4 6h16', 'M4 12h10', 'M4 18h14', 'M18 14v6', 'M15 17l3 3 3-3'],
  network: ['M17 1l4 4-4 4', 'M3 11V9a4 4 0 0 1 4-4h14', 'M7 23l-4-4 4-4', 'M21 13v2a4 4 0 0 1-4 4H3'],
  headers: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
  cookies: ['M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5', 'M8.5 8.5h.01', 'M16 15.5h.01', 'M12 12h.01', 'M11 17h.01'],
  storage: ['M4 6c0-1.66 3.58-3 8-3s8 1.34 8 3-3.58 3-8 3-8-1.34-8-3z', 'M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6', 'M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6'],
  geolocation: ['M12 22s7-7.75 7-13a7 7 0 1 0-14 0c0 5.25 7 13 7 13z', 'M12 9m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'],
  environment: ['M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z', 'M4 22v-7'],
  json: ['M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1', 'M16 3h1a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2 2 2 0 0 0-2 2v5a2 2 0 0 1-2 2h-1'],
  encode: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 1 1 8 0v4'],
  compare: ['M16 3h5v5', 'M4 20L21 3', 'M21 16v5h-5', 'M15 15l6 6', 'M4 4l5 5'],
  time: ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M12 6v6l4 2'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
  help: ['M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
  changelog: ['M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2', 'M9 3h6v4H9z', 'M9 12h6', 'M9 16h4'],
  privacy: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
  welcome: ['M12 3l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z'],
};

const CARD_DESCRIPTIONS = {
  inspect: 'Inspect elements, box model, and spacing',
  screenshots: 'Capture regions, full pages, and markup',
  viewports: 'Preview responsive breakpoints',
  metadata: 'Inspect meta tags, Open Graph, and SEO',
  audit: 'Run accessibility, link, and SEO checks',
  analytics: 'Monitor GTM, GA4, and dataLayer events',
  console: 'Capture page logs, warnings, and errors',
  rules: 'Rewrite URLs, headers, responses, and scripts',
  'intercept-log': 'Live log and inspector for all 11 Network Rule types',
  'rules/redirect-request': 'Reroute matching requests to another URL or environment',
  'rules/replace-string': 'Rewrite parts of a URL using RE2 regular expressions',
  'rules/query-param': 'Add, replace, or remove URL query parameters',
  'rules/modify-request-body': 'Override bodies on matching POST, PUT, or PATCH requests',
  'rules/modify-api-response': 'Replace responses from matching Fetch and XHR calls',
  'rules/modify-header': 'Set, append, or remove request and response headers',
  'rules/user-agent': 'Override User-Agent headers with presets or custom values',
  'rules/insert-scripts': 'Run custom JS/CSS or load external scripts on pages',
  'rules/cancel-request': 'Block matching requests before they reach the server',
  'rules/delay-request': 'Add artificial latency to matching Fetch and XHR calls',
  network: 'Mock Fetch and XMLHttpRequest payloads',
  headers: 'Modify request and response headers',
  cookies: 'Inspect, edit, and create site cookies',
  storage: 'View and edit local and session storage',
  geolocation: 'Override browser latitude and longitude',
  environment: 'Display environment badges on pages',
  json: 'Format, search, and diff JSON payloads',
  encode: 'Decode JWTs, URLs, and Base64 strings',
  compare: 'Compare text blocks side by side',
  time: 'Convert timestamps, epochs, and timezones',
  settings: 'Configure domains, theme, and defaults',
  help: 'Browse guides and keyboard shortcuts',
  changelog: 'Review recent releases and fixes',
  privacy: 'Read QAKit local-only data guarantees',
  welcome: 'Quick-start tour of QAKit features',
};

const ICON_TONES = {
  inspect: 'emerald', screenshots: 'blue', viewports: 'indigo', metadata: 'amber',
  audit: 'emerald', analytics: 'violet', console: 'rose',
  rules: 'emerald', 'intercept-log': 'cyan', network: 'blue', headers: 'cyan', cookies: 'amber',
  storage: 'violet', geolocation: 'rose', environment: 'orange',
  json: 'indigo', encode: 'emerald', compare: 'blue', time: 'orange',
  settings: 'slate', help: 'cyan', changelog: 'indigo', privacy: 'emerald', welcome: 'amber',
};

function createIconSvg(routeKey, size) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  (ICON_PATHS[routeKey] || ICON_PATHS.home).forEach(d => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  });
  return svg;
}

function applyWorkspaceTheme(theme) {
  const isDark = theme === 'dark';
  document.body.classList.toggle('dark-theme', isDark);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', isDark ? 'dark' : 'light');
}

chrome.storage?.local?.get('qa_tools_settings', data => {
  applyWorkspaceTheme(data?.qa_tools_settings?.theme);
});
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === 'local' && changes.qa_tools_settings) {
    applyWorkspaceTheme(changes.qa_tools_settings.newValue?.theme);
  }
});

document.querySelectorAll('nav a:not(.nav-sublink)').forEach(link => {
  const key = (link.getAttribute('href') || '').slice(1) || 'home';
  const iconWrap = document.createElement('span');
  iconWrap.className = 'nav-icon';
  if (ICON_TONES[key]) iconWrap.dataset.tone = ICON_TONES[key];
  iconWrap.setAttribute('aria-hidden', 'true');
  iconWrap.appendChild(createIconSvg(key, 15));
  link.prepend(iconWrap);
});

const HOME_CARD_LABELS = {
  'rules/modify-request-body': 'Modify Req. Body',
};

function getNavLinkLabel(link) {
  const clone = link.cloneNode(true);
  clone.querySelectorAll('.nav-branch-meta, .nav-chevron').forEach(el => el.remove());
  return clone.textContent.trim();
}

function createHomeCard({ href, testId, tone, iconSvg, labelText, description }) {
  const card = document.createElement('a');
  card.className = 'home-card';
  card.href = href;
  card.dataset.testid = testId;
  const icon = document.createElement('span');
  icon.className = 'card-icon';
  if (tone) icon.dataset.tone = tone;
  icon.setAttribute('aria-hidden', 'true');
  icon.appendChild(iconSvg);
  const copy = document.createElement('span');
  copy.className = 'card-copy';
  const label = document.createElement('span');
  label.className = 'card-label';
  label.textContent = labelText;
  copy.appendChild(label);
  if (description) {
    const desc = document.createElement('span');
    desc.className = 'card-desc';
    desc.setAttribute('aria-hidden', 'true');
    desc.textContent = description;
    copy.appendChild(desc);
  }
  const arrow = document.createElement('span');
  arrow.className = 'card-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '→';
  card.append(icon, copy, arrow);
  return card;
}

function createHomeCardFromNavLink(link) {
  const key = (link.getAttribute('href') || '').slice(1);
  if (link.classList.contains('nav-sublink')) {
    const subSvg = link.querySelector('svg');
    const iconSvg = subSvg ? subSvg.cloneNode(true) : createIconSvg('rules', 18);
    iconSvg.setAttribute('width', '18');
    iconSvg.setAttribute('height', '18');
    return createHomeCard({
      href: link.getAttribute('href'),
      testId: 'ws-home-card-' + key.replace('/', '-'),
      tone: link.dataset.tone,
      iconSvg,
      labelText: HOME_CARD_LABELS[key] || getNavLinkLabel(link),
      description: CARD_DESCRIPTIONS[key],
    });
  }
  return createHomeCard({
    href: link.getAttribute('href'),
    testId: 'ws-home-card-' + key,
    tone: ICON_TONES[key],
    iconSvg: createIconSvg(key, 18),
    labelText: getNavLinkLabel(link),
    description: CARD_DESCRIPTIONS[key],
  });
}

function appendHomeSection(sectionTitle, navLinks) {
  if (!navLinks.length) return;
  const heading = document.createElement('h2');
  heading.className = 'home-section';
  heading.textContent = sectionTitle;
  const links = document.createElement('div');
  links.className = 'home-links';
  navLinks.forEach(link => links.appendChild(createHomeCardFromNavLink(link)));
  homeDirectory.append(heading, links);
}

const homeDirectory = document.getElementById('homeDirectory');
document.querySelectorAll('nav .nav-group').forEach(group => {
  const title = group.querySelector('h2');
  if (!title) return;
  const groupRulesSubmenu = group.querySelector('#rulesSubmenu');
  if (groupRulesSubmenu) {
    const networkLinks = [
      ...groupRulesSubmenu.querySelectorAll('.nav-sublink'),
      ...['#intercept-log', '#network', '#headers'].map(href => group.querySelector(`a[href="${href}"]`)).filter(Boolean),
    ];
    const sessionLinks = ['#cookies', '#storage', '#geolocation', '#environment']
      .map(href => group.querySelector(`a[href="${href}"]`))
      .filter(Boolean);
    appendHomeSection('Network Rules', networkLinks);
    appendHomeSection('Cookie & Session', sessionLinks);
    return;
  }
  appendHomeSection(
    title.textContent,
    [...group.querySelectorAll(':scope > a, :scope > .nav-branch > a')],
  );
});

function setMenuOpen(open) {
  layout.classList.toggle('nav-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
}

menuButton.addEventListener('click', () => {
  setMenuOpen(!layout.classList.contains('nav-open'));
});
document.querySelector('nav').addEventListener('click', event => {
  if (event.target.closest('a') && layout.classList.contains('nav-open')) {
    setMenuOpen(false);
    menuButton.focus();
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && layout.classList.contains('nav-open')) {
    setMenuOpen(false);
    menuButton.focus();
    return;
  }
  const activeTag = document.activeElement?.tagName;
  const editing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag);
  if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !editing)) {
    event.preventDefault();
    if (window.matchMedia('(max-width: 760px)').matches) setMenuOpen(true);
    search.focus();
    search.select();
  }
});
window.matchMedia('(max-width: 760px)').addEventListener('change', event => {
  if (!event.matches) setMenuOpen(false);
});
function isRulesRouteName(name) {
  return name === 'rules' || (name.startsWith('rules/') && RULE_TYPES.includes(name.slice('rules/'.length)));
}

function isStorageRouteName(name) {
  return name === 'storage' || (name.startsWith('storage/') && STORAGE_TYPES.includes(name.slice('storage/'.length)));
}

function isTimeRouteName(name) {
  return name === 'time' || (name.startsWith('time/') && TIME_TABS.includes(name.slice('time/'.length)));
}

function setSubmenuOpen(parentLink, submenu, open) {
  if (!submenu || !parentLink) return;
  submenu.hidden = !open;
  parentLink.classList.toggle('expanded', open);
  parentLink.setAttribute('aria-expanded', String(open));
}

function setRulesSubmenuOpen(open) {
  setSubmenuOpen(rulesNavLink, rulesSubmenu, open);
}

function setStorageSubmenuOpen(open) {
  setSubmenuOpen(storageNavLink, storageSubmenu, open);
}

function setTimeSubmenuOpen(open) {
  setSubmenuOpen(timeNavLink, timeSubmenu, open);
}

function syncSubmenuSelection(submenu, dataKey, selectedValue) {
  if (!submenu) return;
  submenu.querySelectorAll('.nav-sublink').forEach(link => {
    const active = selectedValue !== null && link.dataset[dataKey] === selectedValue;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function syncRulesSubmenuSelection(ruleType) {
  syncSubmenuSelection(rulesSubmenu, 'workspaceRuleType', ruleType);
}

function syncStorageSubmenuSelection(storageType) {
  syncSubmenuSelection(storageSubmenu, 'workspaceStorageType', storageType);
}

function syncTimeSubmenuSelection(timeTab) {
  syncSubmenuSelection(timeSubmenu, 'workspaceTimeTab', timeTab);
}

function bindBranchToggle(parentLink, submenu, setOpenFn, isRouteActiveFn) {
  parentLink?.addEventListener('click', event => {
    if (!submenu) return;
    const willOpen = submenu.hidden;
    setOpenFn(willOpen);
    if (!willOpen && isRouteActiveFn(location.hash.slice(1) || 'home')) {
      event.preventDefault();
    }
  });
}

bindBranchToggle(rulesNavLink, rulesSubmenu, setRulesSubmenuOpen, isRulesRouteName);
bindBranchToggle(storageNavLink, storageSubmenu, setStorageSubmenuOpen, isStorageRouteName);
bindBranchToggle(timeNavLink, timeSubmenu, setTimeSubmenuOpen, isTimeRouteName);

function applySearchFilter() {
  const query = search.value.trim().toLowerCase();
  if (searchKbd) searchKbd.hidden = query.length > 0 || document.activeElement === search;
  let matches = 0;
  const activeRouteName = location.hash.slice(1) || 'home';
  document.querySelectorAll('.nav-group').forEach(group => {
    let groupMatches = 0;
    group.querySelectorAll(':scope > a').forEach(link => {
      const visible = link.textContent.toLowerCase().includes(query);
      link.hidden = !visible;
      if (visible) groupMatches++;
    });
    group.querySelectorAll(':scope > .nav-branch').forEach(branch => {
      const parentLink = branch.querySelector(':scope > a');
      const submenu = branch.querySelector(':scope > .nav-submenu');
      if (!parentLink || !submenu) return;
      const parentMatches = parentLink.textContent.toLowerCase().includes(query);
      let subMatches = 0;
      submenu.querySelectorAll('.nav-submenu-group').forEach(subGroup => {
        let subGroupMatches = 0;
        subGroup.querySelectorAll('.nav-sublink').forEach(subLink => {
          const visible = !query || subLink.textContent.toLowerCase().includes(query);
          subLink.hidden = !visible;
          if (visible) subGroupMatches++;
        });
        subGroup.hidden = query ? subGroupMatches === 0 : false;
        subMatches += subGroupMatches;
      });
      const branchVisible = !query || parentMatches || subMatches > 0;
      parentLink.hidden = !branchVisible;
      branch.hidden = !branchVisible;
      if (query) {
        setSubmenuOpen(parentLink, submenu, subMatches > 0);
      } else {
        const openByRoute = submenu === rulesSubmenu
          ? isRulesRouteName(activeRouteName)
          : submenu === timeSubmenu
            ? isTimeRouteName(activeRouteName)
            : isStorageRouteName(activeRouteName);
        setSubmenuOpen(parentLink, submenu, openByRoute);
      }
      if (branchVisible) groupMatches += (parentMatches ? 1 : 0) + subMatches;
    });
    group.hidden = groupMatches === 0;
    matches += groupMatches;
  });
  searchEmpty.hidden = matches !== 0;
}
search.addEventListener('input', applySearchFilter);
search.addEventListener('focus', () => { if (searchKbd) searchKbd.hidden = true; });
search.addEventListener('blur', () => { if (searchKbd) searchKbd.hidden = search.value.trim().length > 0; });
search.addEventListener('keydown', event => {
  if (event.key === 'Escape' && search.value && !layout.classList.contains('nav-open')) {
    search.value = '';
    applySearchFilter();
  }
});

function routeUsesTarget() {
  const name = location.hash.slice(1);
  if (isStorageRouteName(name)) return true;
  if (isTimeRouteName(name)) return false;
  return Array.isArray(routes[name]) && name !== 'rules' && name !== 'time';
}

function showRoute() {
  const name = location.hash.slice(1) || 'home';
  const isRules = isRulesRouteName(name);
  const isStorage = isStorageRouteName(name);
  const isTime = isTimeRouteName(name);
  const ruleType = isRules
    ? (name.startsWith('rules/') ? name.slice('rules/'.length) : 'redirect-request')
    : null;
  const storageType = isStorage
    ? (name.startsWith('storage/') ? name.slice('storage/'.length) : 'local')
    : null;
  const timeTab = isTime
    ? (name.startsWith('time/') ? name.slice('time/'.length) : 'clock')
    : null;
  const route = isRules ? routes.rules : isStorage ? routes.storage : isTime ? routes.time : routes[name];
  if (name !== 'home' && !route) {
    status.textContent = 'Unknown workspace page.';
    return;
  }
  document.querySelectorAll('nav a:not(.nav-sublink)').forEach(link => {
    const active = isRules
      ? link === rulesNavLink
      : isStorage
        ? link === storageNavLink
        : isTime
          ? link === timeNavLink
          : link.hash === '#' + name;
    link.classList.toggle('active', active);
    if (active && !isRules && !isStorage && !isTime) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  setRulesSubmenuOpen(isRules);
  setStorageSubmenuOpen(isStorage);
  setTimeSubmenuOpen(isTime);
  syncRulesSubmenuSelection(ruleType);
  syncStorageSubmenuSelection(storageType);
  syncTimeSubmenuSelection(timeTab);
  home.hidden = name !== 'home';
  frame.hidden = name === 'home';
  if (name === 'home') return;
  if (Array.isArray(route)) {
    const params = new URLSearchParams({ workspace: 'panel', panel: route[0], target: selectedId });
    if (route[1]) params.set('sub', route[1]);
    if (storageType) params.set('sub', storageType);
    if (timeTab) params.set('sub', timeTab);
    if (ruleType) params.set('ruleType', ruleType);
    frame.src = 'popup.html?' + params;
  } else {
    const sub = new URLSearchParams(location.search).get('sub');
    frame.src = route + (name === 'encode' && ['jwt', 'url', 'base64'].includes(sub) ? '#' + sub : '');
  }
  const activeSublink = (isRules || isStorage || isTime) ? document.querySelector('.nav-sublink.active') : null;
  const branchLabel = isRules ? 'Network Rules' : isStorage ? 'Storage' : 'Time & Epoch';
  frame.title = activeSublink
    ? `${branchLabel} — ${activeSublink.textContent.trim()}`
    : document.querySelector('nav a.active').textContent;
}

window.addEventListener('message', event => {
  if (event.source !== frame.contentWindow) return;
  if (
    event.data?.type === 'qakit-workspace-rule-type-changed' &&
    RULE_TYPES.includes(event.data.ruleType) &&
    isRulesRouteName(location.hash.slice(1) || 'home')
  ) {
    syncRulesSubmenuSelection(event.data.ruleType);
    const nextHash = '#rules/' + event.data.ruleType;
    if (location.hash !== nextHash) {
      history.replaceState(null, '', nextHash);
    }
  }
});

homeSearchBtn?.addEventListener('click', () => {
  if (window.matchMedia('(max-width: 760px)').matches) setMenuOpen(true);
  search.focus();
  search.select();
});

homeTargetBtn?.addEventListener('click', () => {
  target.focus();
  if (!targetPicker) return;
  targetPicker.classList.remove('pulse');
  void targetPicker.offsetWidth;
  targetPicker.classList.add('pulse');
  setTimeout(() => targetPicker.classList.remove('pulse'), 900);
});

function formatTargetUrl(rawUrl, maxLength = 60) {
  if (!rawUrl) return '';
  if (rawUrl.length <= maxLength) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (!segments.length) return parsed.host;
    const lastNode = segments[segments.length - 1];
    return segments.length > 1
      ? `${parsed.host}/.../${lastNode}`
      : `${parsed.host}/${lastNode}`;
  } catch (_) {
    return `${rawUrl.slice(0, maxLength - 3)}...`;
  }
}

function updateTargetUi() {
  const connected = Boolean(selectedId);
  const selectedOption = target.selectedOptions?.[0];
  const label = selectedOption?.textContent || '';
  const tabUrl = selectedOption?.dataset?.url || '';
  const formattedUrl = formatTargetUrl(tabUrl);
  targetPicker?.classList.toggle('connected', connected);
  homeNote?.classList.toggle('connected', connected);
  homeTargetCard?.classList.toggle('connected', connected);
  if (homeTargetLabel) homeTargetLabel.textContent = connected ? 'Connected' : 'No target';
  if (homeTargetBtn) homeTargetBtn.textContent = connected ? 'Switch' : 'Select';
  if (homeTargetName) {
    homeTargetName.textContent = connected ? label : 'Select a web tab';
    homeTargetName.title = connected ? (tabUrl ? `${label} (${tabUrl})` : label) : '';
  }
  status.textContent = connected ? '' : 'Select a web tab for page-specific tools.';
  if (homeNoteText) {
    const targetSummary = formattedUrl && formattedUrl !== label ? `${label} (${formattedUrl})` : label;
    homeNoteText.textContent = connected
      ? `Target connected: ${targetSummary}. Interactive tools and screenshots bring that page to the foreground.`
      : 'Select a target page above for page-specific tools. Interactive tools and screenshots bring that page to the foreground. Switching tools, or changing the target in a page-specific tool, clears unsaved input.';
    homeNoteText.title = connected && tabUrl ? tabUrl : '';
  }
}

async function refreshTargets() {
  try {
    const previousId = selectedId;
    const tabs = await chrome.tabs.query({});
    const webTabs = tabs.filter(tab => tab.id && /^https?:/.test(tab.url || ''));
    target.replaceChildren(new Option('Select a web tab', ''));
    webTabs.forEach(tab => {
      const option = new Option(tab.title || tab.url, String(tab.id));
      option.dataset.url = tab.url || '';
      target.add(option);
    });
    if (!webTabs.some(tab => String(tab.id) === selectedId)) selectedId = '';
    target.value = selectedId;
    updateTargetUi();
    if (previousId && !selectedId && routeUsesTarget()) showRoute();
  } catch (error) {
    console.error('[QAKit] Could not list target tabs', error);
    status.textContent = 'Could not list browser tabs.';
  }
}

target.addEventListener('change', async () => {
  selectedId = target.value;
  const url = new URL(location.href);
  if (selectedId) url.searchParams.set('target', selectedId);
  else url.searchParams.delete('target');
  history.replaceState(null, '', url);
  try {
    await chrome.storage?.local?.set({ qakit_analytics_all_tabs: !selectedId });
  } catch (_) {}
  updateTargetUi();
  if (routeUsesTarget()) showRoute();
});
window.addEventListener('hashchange', showRoute);
chrome.tabs.onRemoved.addListener(async () => {
  await refreshTargets();
});
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (!change.url && !change.title && change.status !== 'complete') return;
  if (change.url || change.title) await refreshTargets();
  if (String(tabId) !== selectedId) return;
  if (change.url && routeUsesTarget()) {
    showRoute();
  } else if (change.status === 'complete' && (location.hash.slice(1) === 'cookies') && frame.contentWindow) {
    frame.contentWindow.postMessage({ type: 'qakit-workspace-refresh-cookies' }, '*');
  }
});
chrome.tabs.onCreated.addListener(refreshTargets);
showRoute();
refreshTargets();
