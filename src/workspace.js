// Local workspace navigation; page tools receive the explicitly selected tab.
const routes = {
  inspect: ['pagetools', 'inspect'],
  screenshots: ['pagetools', 'screenshot'],
  viewports: ['pagetools', 'responsive'],
  metadata: ['pagetools', 'meta'],
  audit: ['audit'], analytics: ['ddl'], console: ['console'],
  rules: ['rules'], network: ['net'], headers: ['headers'],
  cookies: ['cookies'], storage: ['ls'], geolocation: ['geo'],
  environment: ['envmarker'], time: ['time'], settings: ['settings'],
  json: 'json-diff-tool.html', encode: 'encoder-decoder.html',
  compare: 'text-compare.html', help: 'help.html',
  changelog: 'changelog.html', privacy: 'privacy-policy.html', welcome: 'welcome.html',
};
const target = document.getElementById('targetTab');
const status = document.getElementById('targetStatus');
const frame = document.getElementById('workspacePage');
const home = document.getElementById('workspaceHome');
const layout = document.querySelector('.layout');
const menuButton = document.getElementById('workspaceMenuBtn');
const search = document.getElementById('workspaceSearch');
const searchEmpty = document.getElementById('workspaceSearchEmpty');
let selectedId = new URLSearchParams(location.search).get('target') || '';

document.querySelectorAll('nav .nav-group').forEach(group => {
  const title = group.querySelector('h2');
  if (!title) return;
  const heading = document.createElement('h2');
  heading.className = 'home-section';
  heading.textContent = title.textContent;
  const links = document.createElement('div');
  links.className = 'home-links';
  group.querySelectorAll('a').forEach(link => {
    const card = document.createElement('a');
    card.className = 'home-card';
    card.href = link.getAttribute('href');
    const icon = document.createElement('span');
    icon.className = 'card-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = link.dataset.icon;
    const label = document.createElement('span');
    label.className = 'card-label';
    label.textContent = link.textContent;
    const arrow = document.createElement('span');
    arrow.className = 'card-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    card.append(icon, label, arrow);
    links.appendChild(card);
  });
  document.getElementById('homeDirectory').append(heading, links);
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
  }
});
window.matchMedia('(max-width: 760px)').addEventListener('change', event => {
  if (!event.matches) setMenuOpen(false);
});
search.addEventListener('input', () => {
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  document.querySelectorAll('.nav-group').forEach(group => {
    let groupMatches = 0;
    group.querySelectorAll('a').forEach(link => {
      const visible = link.textContent.toLowerCase().includes(query);
      link.hidden = !visible;
      if (visible) groupMatches++;
    });
    group.hidden = groupMatches === 0;
    matches += groupMatches;
  });
  searchEmpty.hidden = matches !== 0;
});

function routeUsesTarget() {
  const name = location.hash.slice(1);
  return Array.isArray(routes[name]) && name !== 'rules' && name !== 'time';
}

function showRoute() {
  const name = location.hash.slice(1) || 'home';
  const route = routes[name];
  if (name !== 'home' && !route) {
    status.textContent = 'Unknown workspace page.';
    return;
  }
  document.querySelectorAll('nav a').forEach(link => {
    const active = link.hash === '#' + name;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  home.hidden = name !== 'home';
  frame.hidden = name === 'home';
  if (name === 'home') return;
  if (Array.isArray(route)) {
    const params = new URLSearchParams({ workspace: 'panel', panel: route[0], target: selectedId });
    if (route[1]) params.set('sub', route[1]);
    frame.src = 'popup.html?' + params;
  } else {
    const sub = new URLSearchParams(location.search).get('sub');
    frame.src = route + (name === 'encode' && ['jwt', 'url', 'base64'].includes(sub) ? '#' + sub : '');
  }
  frame.title = document.querySelector('nav a.active').textContent;
}

async function refreshTargets() {
  try {
    const previousId = selectedId;
    const tabs = await chrome.tabs.query({});
    const webTabs = tabs.filter(tab => tab.id && /^https?:/.test(tab.url || ''));
    target.replaceChildren(new Option('Select a web tab', ''));
    webTabs.forEach(tab => target.add(new Option(tab.title || tab.url, String(tab.id))));
    if (!webTabs.some(tab => String(tab.id) === selectedId)) selectedId = '';
    target.value = selectedId;
    status.textContent = selectedId ? '' : 'Select a web tab for page-specific tools.';
    if (previousId && !selectedId && routeUsesTarget()) showRoute();
  } catch (error) {
    console.error('[QAKit] Could not list target tabs', error);
    status.textContent = 'Could not list browser tabs.';
  }
}

target.addEventListener('change', () => {
  selectedId = target.value;
  const url = new URL(location.href);
  if (selectedId) url.searchParams.set('target', selectedId);
  else url.searchParams.delete('target');
  history.replaceState(null, '', url);
  status.textContent = selectedId ? '' : 'Select a web tab for page-specific tools.';
  if (routeUsesTarget()) showRoute();
});
window.addEventListener('hashchange', showRoute);
chrome.tabs.onRemoved.addListener(async () => {
  await refreshTargets();
});
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (!change.url && !change.title) return;
  await refreshTargets();
  if (change.url && String(tabId) === selectedId && routeUsesTarget()) showRoute();
});
chrome.tabs.onCreated.addListener(refreshTargets);
refreshTargets().then(showRoute);
