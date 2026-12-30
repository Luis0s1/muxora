(function () {
  const SUPPORTED = ['pt', 'en', 'es'];
  const STORAGE_KEY = 'muxora-lang';
  let dict = {};
  let currentLang = 'pt';
  const listeners = new Set();

  function detectLang() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED.includes(saved)) return saved;
    const nav = (navigator.language || 'pt').toLowerCase().slice(0, 2);
    if (SUPPORTED.includes(nav)) return nav;
    return 'en';
  }

  function notifySW(lang) {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'SET_LANG', lang });
    }
  }

  function t(key, fallback) {
    return dict[key] || fallback || key;
  }

  function applyDom(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) el.textContent = dict[key];
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (dict[key]) el.setAttribute('placeholder', dict[key]);
    });
    root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      if (dict[key]) el.setAttribute('aria-label', dict[key]);
    });
    document.documentElement.lang = currentLang === 'pt' ? 'pt-BR' : currentLang;
  }

  async function setLang(lang) {
    const target = SUPPORTED.includes(lang) ? lang : 'en';
    currentLang = target;
    localStorage.setItem(STORAGE_KEY, target);
    try {
      const resp = await fetch(`./i18n/${target}.json`, { cache: 'no-cache' });
      if (resp.ok) {
        dict = await resp.json();
      }
    } catch (err) {
      console.warn('i18n fetch fallback:', err);
    }
    notifySW(target);
    applyDom();
    const sel = document.getElementById('lang-select');
    if (sel) sel.value = target;
    listeners.forEach((fn) => fn(target));
  }

  window.MuxoraI18n = {
    init: () => setLang(detectLang()),
    setLang,
    getLang: () => currentLang,
    t,
    applyDom,
    onChange: (fn) => listeners.add(fn)
  };
})();
