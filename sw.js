const SHELL_CACHE = 'muxora-shell-v0.5.0';
const I18N_CACHE = 'muxora-i18n-v0.5.0';
const ALLOWED_LANGS = ['pt', 'en', 'es'];

const SHELL_ASSETS = [
  './',
  './index.html',
  './404.html',
  './manifest.json',
  './css/tokens.css',
  './css/layout.css',
  './css/components.css',
  './js/i18n.js',
  './js/gif-encoder.js',
  './js/archive-engine.js',
  './js/bundler.js',
  './js/pdf-tools.js',
  './js/results-view.js',
  './js/image.js',
  './js/video.js',
  './js/audio.js',
  './js/local-ai.js',
  './js/app.js',
  './assets/imagens/logo.svg',
  './assets/imagens/banner-og.svg'
];

const OPTIONAL_ASSETS = [
  './assets/imagens/logo-192.png',
  './assets/imagens/logo-512.png',
  './assets/imagens/banner-og.png'
];

function openShareDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('muxora-share-db', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('shared')) {
        db.createObjectStore('shared', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storeSharedFiles(files) {
  const db = await openShareDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('shared', 'readwrite');
    const store = tx.objectStore('shared');
    store.clear();
    files.forEach((file) => {
      store.add({
        name: file.name || 'shared-file',
        type: file.type || '',
        blob: file
      });
    });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function cacheOnlyLanguage(lang) {
  if (!ALLOWED_LANGS.includes(lang)) return;
  const cache = await caches.open(I18N_CACHE);
  const targetUrl = new URL(`./i18n/${lang}.json`, self.registration.scope).href;
  try {
    const resp = await fetch(targetUrl, { cache: 'no-store' });
    if (resp && resp.ok) {
      await cache.put(targetUrl, resp.clone());
      const keys = await cache.keys();
      await Promise.all(keys.map((req) => (req.url !== targetUrl ? cache.delete(req) : Promise.resolve())));
    }
  } catch (err) {
    /* keep existing cached language when offline */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await cache.addAll(SHELL_ASSETS);
      await Promise.all(
        OPTIONAL_ASSETS.map((url) =>
          fetch(url).then((res) => (res.ok ? cache.put(url, res) : null)).catch(() => null)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== I18N_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SET_LANG' && data.lang) {
    event.waitUntil(cacheOnlyLanguage(data.lang));
  } else if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const files = formData.getAll('media').filter((item) => item instanceof File && item.size > 0);
          if (files.length > 0) await storeSharedFiles(files);
        } catch (err) {
          return Response.redirect('./index.html', 303);
        }
        return Response.redirect('./index.html?shared=1', 303);
      })()
    );
    return;
  }

  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (/\/i18n\/(pt|en|es)\.json$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(I18N_CACHE);
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const fresh = await fetch(event.request);
        if (fresh && fresh.ok) {
          await cache.put(event.request, fresh.clone());
          const keys = await cache.keys();
          await Promise.all(keys.map((req) => (req.url !== event.request.url ? cache.delete(req) : Promise.resolve())));
        }
        return fresh;
      })()
    );
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const fresh = await fetch(event.request);
          if (fresh && fresh.ok) await cache.put('./index.html', fresh.clone());
          return fresh;
        } catch (err) {
          return (await cache.match('./index.html')) || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      try {
        const fresh = await fetch(event.request);
        if (fresh && fresh.ok) await cache.put(event.request, fresh.clone());
        return fresh;
      } catch (err) {
        return Response.error();
      }
    })()
  );
});
