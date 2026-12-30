(function () {
  window.MuxoraIcons = {
    dots: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    file: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    folder: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
  };

  const navStack = ['home'];
  const historyRam = []; // RAM-only session history (cleared when tab closes)
  let activeMenuBtn = null;

  const FALLBACK_ECOSYSTEM = [
    { name: 'forge-ui-md', description: '60-30-10 Obsidian Minimal design system & specs', url: 'https://github.com/Luis0s1/forge-ui-md', repo: 'https://github.com/Luis0s1/forge-ui-md' },
    { name: 'PlayHub', description: 'Official web gaming & utility hub', url: 'https://github.com/Luis0s1', repo: 'https://github.com/Luis0s1' },
    { name: 'Xadra Chess Web', description: 'Lightweight browser chess experience', url: 'https://github.com/Luis0s1', repo: 'https://github.com/Luis0s1' },
    { name: 'PulseChat', description: 'Clean real-time web communication app', url: 'https://github.com/Luis0s1', repo: 'https://github.com/Luis0s1' }
  ];

  function formatBytes(bytes) {
    if (!bytes || bytes < 1) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-show'), 2800);
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function shareBlob(blob, name) {
    try {
      const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: name, text: name });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    downloadBlob(blob, name);
    toast('Download started (Share API unavailable).');
  }

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
      img.src = url;
    });
  }

  /* Navigation & Top-Left Back Button */
  function showView(viewId, push = true) {
    const target = document.getElementById(`view-${viewId}`);
    if (!target) viewId = 'home';

    document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
    document.getElementById(`view-${viewId}`)?.classList.add('is-active');

    document.querySelectorAll('[data-nav]').forEach((btn) =>
      btn.classList.toggle('is-active', btn.getAttribute('data-nav') === viewId)
    );

    if (push && navStack[navStack.length - 1] !== viewId) {
      navStack.push(viewId);
    }

    const backBtn = document.getElementById('topbar-back');
    const brandBtn = document.getElementById('topbar-brand');
    if (backBtn && brandBtn) {
      const isHome = viewId === 'home';
      backBtn.style.display = isHome ? 'none' : 'inline-flex';
      brandBtn.style.display = isHome ? 'inline-flex' : 'none';
    }

    closeDrawer();
    if (viewId === 'history') renderHistory();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function goBack() {
    if (navStack.length > 1) {
      navStack.pop();
      showView(navStack[navStack.length - 1], false);
    } else {
      showView('home', false);
    }
  }

  function openDrawer() {
    document.getElementById('drawer')?.classList.add('is-open');
    document.getElementById('drawer-backdrop')?.classList.add('is-open');
  }

  function closeDrawer() {
    document.getElementById('drawer')?.classList.remove('is-open');
    document.getElementById('drawer-backdrop')?.classList.remove('is-open');
  }

  /* Theme (System default + manual toggle) */
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('muxora-theme', theme);
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.innerHTML = theme === 'dark' ? window.MuxoraIcons.sun : window.MuxoraIcons.moon;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#09090B' : '#F4F5F7');
  }

  function initTheme() {
    const saved = localStorage.getItem('muxora-theme');
    if (saved === 'light' || saved === 'dark') {
      applyTheme(saved);
    } else {
      const sysLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      applyTheme(sysLight ? 'light' : 'dark');
    }
  }

  /* Smart Universal File Router */
  function routeFiles(fileList) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    const imgs = [];
    const codeFiles = [];
    const others = [];

    for (const f of files) {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (ext === 'gif') {
        others.push({ kind: 'video', file: f });
      } else if (f.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'avif', 'svg', 'bmp'].includes(ext)) {
        imgs.push(f);
      } else if (f.type.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv'].includes(ext)) {
        others.push({ kind: 'video', file: f });
      } else if (f.type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext)) {
        others.push({ kind: 'audio', file: f });
      } else if (ext === 'pdf' || f.type === 'application/pdf') {
        others.push({ kind: 'pdf', file: f });
      } else if (['zip', 'gz', 'apk', 'rar', 'iso', 'jar', 'epub'].includes(ext)) {
        others.push({ kind: 'archive', file: f });
      } else if (['html', 'htm', 'css', 'js', 'mjs', 'json'].includes(ext)) {
        codeFiles.push(f);
      } else {
        others.push({ kind: 'archive', file: f });
      }
    }

    if (codeFiles.length) {
      window.MuxoraBundler.addFiles([...codeFiles, ...imgs]);
      showView('bundler');
      return;
    }
    if (imgs.length) {
      window.MuxoraImage.addFiles(imgs);
      showView('image');
      return;
    }
    if (others.length) {
      const first = others[0];
      if (first.kind === 'video') { window.MuxoraVideo.openFile(first.file); showView('video'); }
      else if (first.kind === 'audio') { window.MuxoraAudio.openFile(first.file); showView('audio'); }
      else if (first.kind === 'pdf') { window.MuxoraPdf.openFile(first.file); showView('pdf'); }
      else { window.MuxoraArchive.openFile(first.file); showView('archive'); }
    }
  }

  /* Direct URL Loader (honest CORS handling) */
  async function loadFromUrl() {
    const input = document.getElementById('home-url-input');
    const urlStr = (input?.value || '').trim();
    if (!urlStr) return;
    const t = window.MuxoraI18n.t;
    toast(t('home.urlLoading'));
    try {
      const parsed = new URL(urlStr);
      const resp = await fetch(parsed.href);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const blob = await resp.blob();
      const rawName = parsed.pathname.split('/').filter(Boolean).pop() || 'downloaded-file';
      const file = new File([blob], rawName, { type: blob.type || '' });
      routeFiles([file]);
      input.value = '';
    } catch (err) {
      toast(t('home.urlError'));
    }
  }

  /* Floating 3-Dot Context Menu */
  function closeContextMenu() {
    document.getElementById('context-menu')?.classList.remove('is-open');
    activeMenuBtn = null;
  }

  function openContextMenu(anchorEl, actions) {
    const pop = document.getElementById('context-menu');
    if (!pop) return;
    if (activeMenuBtn === anchorEl && pop.classList.contains('is-open')) {
      closeContextMenu();
      return;
    }
    activeMenuBtn = anchorEl;
    pop.innerHTML = '';
    actions.forEach((act) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (act.danger) btn.classList.add('is-danger');
      btn.textContent = act.label;
      btn.onclick = () => { closeContextMenu(); act.action(); };
      pop.appendChild(btn);
    });
    const rect = anchorEl.getBoundingClientRect();
    pop.classList.add('is-open');
    const popW = pop.offsetWidth || 196;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.right - popW));
    const top = Math.min(window.innerHeight - pop.offsetHeight - 8, rect.bottom + 6);
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(8, top)}px`;
  }

  /* Preview & Before/After Comparator Modal */
  function openPreviewModal(title, url, mime, origUrl) {
    const modal = document.getElementById('preview-modal');
    const body = document.getElementById('preview-body');
    const head = document.getElementById('preview-title');
    if (!modal || !body) return;
    head.textContent = title;
    const isImg = /^image\//.test(mime || '') || /\.(png|jpe?g|webp|avif|gif|svg)$/i.test(title);
    const isVid = /^video\//.test(mime || '');
    const isAud = /^audio\//.test(mime || '');

    if (isImg && origUrl && origUrl !== url) {
      body.innerHTML = `
        <div class="compare-wrap">
          <img src="${origUrl}" alt="Original" />
          <div class="compare-after" id="cmp-after"><img src="${url}" alt="Processed" /></div>
        </div>
        <div class="range-wrap" style="margin-top:12px;">
          <span class="mono-val" style="min-width:auto">${window.MuxoraI18n.t('common.original')}</span>
          <input type="range" min="0" max="100" value="50" id="cmp-range" />
          <span class="mono-val" style="min-width:auto">${window.MuxoraI18n.t('common.processed')}</span>
        </div>`;
      body.querySelector('#cmp-range').addEventListener('input', (e) => {
        body.querySelector('#cmp-after').style.clipPath = `inset(0 0 0 ${e.target.value}%)`;
      });
    } else if (isImg) {
      body.innerHTML = `<img src="${url}" alt="${title}" style="max-width:100%;max-height:60dvh;display:block;margin:0 auto;border-radius:10px;" />`;
    } else if (isVid) {
      body.innerHTML = `<video src="${url}" controls class="video-preview"></video>`;
    } else if (isAud) {
      body.innerHTML = `<audio src="${url}" controls style="width:100%;"></audio>`;
    } else {
      body.innerHTML = `<div class="notice">${title}</div>`;
    }
    modal.classList.add('is-open');
  }

  /* RAM-Only Session History */
  function addHistory(entry) {
    historyRam.unshift({ ...entry, ts: new Date().toLocaleTimeString() });
    if (historyRam.length > 40) historyRam.pop();
  }

  function renderHistory() {
    const list = document.getElementById('hist-list');
    const t = window.MuxoraI18n.t;
    if (!list) return;
    list.innerHTML = '';
    if (!historyRam.length) {
      list.innerHTML = `<div class="notice">${t('hist.empty')}</div>`;
      return;
    }
    historyRam.forEach((h) => {
      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = `
        <div class="file-thumb"><span class="pill">${h.format}</span></div>
        <div class="file-info">
          <div class="file-name">${h.name}</div>
          <div class="file-meta"><span>${formatBytes(h.size)}</span><span>${h.ts}</span></div>
        </div>
        <div class="file-actions">
          <button class="btn btn-sm btn-primary" type="button" data-dl>${t('common.download')}</button>
        </div>`;
      row.querySelector('[data-dl]').onclick = () => downloadBlob(h.blob, h.name);
      list.appendChild(row);
    });
  }

  /* Official @luis0s1 Ecosystem Modal (dynamic fetch + offline cache) */
  async function openEcosystemModal() {
    const modal = document.getElementById('eco-modal');
    const grid = document.getElementById('eco-grid');
    const note = document.getElementById('eco-note');
    const t = window.MuxoraI18n.t;
    modal?.classList.add('is-open');
    note.textContent = t('eco.loading');

    let projects = null;
    try {
      const resp = await fetch('https://raw.githubusercontent.com/Luis0s1/Luis0s1/main/ecosystem.json', { cache: 'no-cache' });
      if (resp.ok) {
        const data = await resp.json();
        projects = Array.isArray(data) ? data : (data.projects || data.apps || []);
        localStorage.setItem('muxora-eco-cache', JSON.stringify(projects));
        note.textContent = '';
      }
    } catch (e) {
      /* offline */
    }

    if (!projects || !projects.length) {
      try {
        const cached = JSON.parse(localStorage.getItem('muxora-eco-cache') || 'null');
        if (Array.isArray(cached) && cached.length) projects = cached;
      } catch (e) {}
      note.textContent = t('eco.offlineFallback');
    }
    if (!projects || !projects.length) projects = FALLBACK_ECOSYSTEM;

    grid.innerHTML = '';
    projects.forEach((p) => {
      const name = p.name || p.title || 'Project';
      const desc = p.description || p.summary || '';
      const site = p.url || p.live || p.site || '';
      const repo = p.repo || p.github || 'https://github.com/Luis0s1';
      const card = document.createElement('div');
      card.className = 'eco-card';
      card.innerHTML = `
        <div class="eco-card-top">
          ${p.logo ? `<img src="${p.logo}" alt="${name}" loading="lazy" />` : `<div class="eco-icon-box"><strong style="font-size:13px">${name.slice(0, 2).toUpperCase()}</strong></div>`}
          <strong>${name}</strong>
        </div>
        <p style="margin:0;font-size:12.5px;color:var(--text-muted);line-height:1.4;flex:1;">${desc}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${site ? `<a class="btn btn-sm btn-primary" href="${site}" target="_blank" rel="noopener">${t('eco.openSite')}</a>` : ''}
          <a class="btn btn-sm" href="${repo}" target="_blank" rel="noopener">${t('eco.openRepo')}</a>
        </div>`;
      grid.appendChild(card);
    });
  }

  /* Android Web Share Target Reader */
  async function checkSharedFiles() {
    if (!location.search.includes('shared=1')) return;
    try {
      const req = indexedDB.open('muxora-share-db', 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('shared')) { db.close(); return; }
        const tx = db.transaction('shared', 'readwrite');
        const store = tx.objectStore('shared');
        const all = store.getAll();
        all.onsuccess = () => {
          const rows = all.result || [];
          store.clear();
          db.close();
          if (rows.length) {
            routeFiles(rows.map((r) => new File([r.blob], r.name || 'shared', { type: r.type || '' })));
          }
          history.replaceState({}, '', location.pathname + location.hash);
        };
      };
    } catch (e) {}
  }

  /* Animated Splash Screen (skippable, loads SW offline shell in background) */
  function runSplash() {
    const splash = document.getElementById('splash');
    const bar = document.getElementById('splash-fill');
    if (!splash) return;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (bar) bar.style.width = '100%';
      setTimeout(() => splash.classList.add('is-done'), 180);
    };
    splash.addEventListener('click', finish);
    requestAnimationFrame(() => { if (bar) bar.style.width = '65%'; });
    setTimeout(finish, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 250 : 1250);
  }

  /* Register Service Worker */
  function initSW() {
    const badge = document.getElementById('offline-status');
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      if (badge) badge.textContent = window.MuxoraI18n.t('home.offlineReady');
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'activated' && badge) badge.textContent = window.MuxoraI18n.t('home.offlineReady');
        });
      });
    }).catch(() => {});
  }

  window.MuxoraApp = {
    formatBytes,
    toast,
    downloadBlob,
    shareBlob,
    loadImageFromBlob,
    showView,
    routeFiles,
    openContextMenu,
    openPreviewModal,
    addHistory
  };

  document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    await window.MuxoraI18n.init();
    runSplash();
    initSW();

    // Init all modules
    window.MuxoraResults.init();
    window.MuxoraImage.init();
    window.MuxoraVideo.init();
    window.MuxoraAudio.init();
    window.MuxoraArchive.init();
    window.MuxoraBundler.init();
    window.MuxoraPdf.init();
    window.MuxoraAI.init();

    // Bind navigation
    document.querySelectorAll('[data-nav]').forEach((el) =>
      el.addEventListener('click', () => showView(el.getAttribute('data-nav')))
    );
    document.getElementById('topbar-brand')?.addEventListener('click', () => showView('home'));
    document.getElementById('topbar-back')?.addEventListener('click', goBack);
    document.getElementById('menu-btn')?.addEventListener('click', openDrawer);
    document.getElementById('drawer-close')?.addEventListener('click', closeDrawer);
    document.getElementById('drawer-backdrop')?.addEventListener('click', closeDrawer);

    // Language & Theme
    document.getElementById('lang-select')?.addEventListener('change', (e) => window.MuxoraI18n.setLang(e.target.value));
    document.getElementById('theme-toggle')?.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });

    // Home file pickers & drag-drop
    const homeInput = document.getElementById('home-file-input');
    const homeZipIn = document.getElementById('home-zip-input');
    document.getElementById('home-select-btn')?.addEventListener('click', () => homeInput?.click());
    document.getElementById('home-zip-btn')?.addEventListener('click', () => homeZipIn?.click());
    homeInput?.addEventListener('change', (e) => { routeFiles(e.target.files); e.target.value = ''; });
    homeZipIn?.addEventListener('change', (e) => { if (e.target.files[0]) { window.MuxoraArchive.openFile(e.target.files[0]); showView('archive'); } e.target.value = ''; });
    document.getElementById('home-url-btn')?.addEventListener('click', loadFromUrl);

    const dropEl = document.getElementById('home-drop');
    if (dropEl) {
      dropEl.addEventListener('click', () => homeInput?.click());
      ['dragenter', 'dragover'].forEach((ev) => dropEl.addEventListener(ev, (e) => { e.preventDefault(); dropEl.classList.add('is-drag'); }));
      ['dragleave', 'drop'].forEach((ev) => dropEl.addEventListener(ev, (e) => { e.preventDefault(); dropEl.classList.remove('is-drag'); }));
      dropEl.addEventListener('drop', (e) => routeFiles(e.dataTransfer?.files));
    }

    // Ecosystem trigger & History clear & Modal closes
    document.querySelectorAll('[data-eco-open]').forEach((b) => b.addEventListener('click', openEcosystemModal));
    document.getElementById('hist-clear-btn')?.addEventListener('click', () => { historyRam.length = 0; renderHistory(); });
    document.querySelectorAll('[data-close-modal]').forEach((b) =>
      b.addEventListener('click', () => b.closest('.modal-backdrop')?.classList.remove('is-open'))
    );
    document.getElementById('footer-help-zip')?.addEventListener('click', () => window.MuxoraResults.openHelp());

    // Close floating 3-dot popover on outside click
    document.addEventListener('click', (e) => {
      const pop = document.getElementById('context-menu');
      if (pop?.classList.contains('is-open') && !pop.contains(e.target) && !e.target.closest('[data-more]')) {
        closeContextMenu();
      }
    });

    // Respect hash shortcut routes from manifest.json
    const h = location.hash.replace('#', '');
    if (['image', 'video', 'audio', 'archive', 'bundler', 'pdf', 'ai'].includes(h)) showView(h);

    checkSharedFiles();
  });
})();
