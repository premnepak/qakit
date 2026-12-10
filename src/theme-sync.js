// Shared live theme sync for QAKit standalone & docs pages
(() => {
  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('dark-theme', isDark);
    let meta = document.querySelector('meta[name="color-scheme"]');
    if (!meta && document.head) {
      meta = document.createElement('meta');
      meta.name = 'color-scheme';
      document.head.appendChild(meta);
    }
    if (meta) meta.setAttribute('content', isDark ? 'dark' : 'light');
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get('qa_tools_settings', data => {
        if (data?.qa_tools_settings?.theme) {
          applyTheme(data.qa_tools_settings.theme);
        }
      });
      chrome.storage.onChanged?.addListener((changes, area) => {
        if (area === 'local' && changes.qa_tools_settings?.newValue?.theme) {
          applyTheme(changes.qa_tools_settings.newValue.theme);
        }
      });
    }
  } catch (_) {
    // Ignore storage access errors in restricted contexts
  }
})();
