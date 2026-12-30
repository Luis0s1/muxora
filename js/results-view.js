(function () {
  let items = []; // [{ name, blob, url, origSize, format, sourceView, isImage, origUrl }]

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function clearUrls() {
    items.forEach((it) => { if (it.url) URL.revokeObjectURL(it.url); });
    items = [];
  }

  function render() {
    const list = document.getElementById('res-list');
    const dlAllBtn = document.getElementById('res-dl-all');
    const againBtn = document.getElementById('res-again-btn');
    const t = window.MuxoraI18n.t;
    if (!list) return;

    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = `<div class="notice">${escapeHtml(t('res.empty'))}</div>`;
      if (dlAllBtn) dlAllBtn.disabled = true;
      return;
    }

    if (dlAllBtn) {
      dlAllBtn.disabled = false;
      dlAllBtn.querySelector('span').textContent = items.length > 1 ? t('common.downloadZip') : t('common.download');
    }
    if (againBtn) {
      againBtn.onclick = () => window.MuxoraApp.showView(items[0].sourceView || 'home');
    }

    items.forEach((it, idx) => {
      const pct = it.origSize > 0 ? Math.round((1 - it.blob.size / it.origSize) * 100) : 0;
      const pctText = pct > 0 ? `-${pct}%` : pct < 0 ? `+${Math.abs(pct)}%` : '0%';
      const isImg = /^image\//.test(it.blob.type) || /\.(png|jpe?g|webp|avif|gif|svg)$/i.test(it.name);

      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = `
        <div class="file-thumb">
          ${isImg ? `<img src="${it.url}" alt="${escapeHtml(it.name)}" />` : window.MuxoraIcons.file}
        </div>
        <div class="file-info">
          <div class="file-name">${escapeHtml(it.name)}</div>
          <div class="file-meta">
            <span>${window.MuxoraApp.formatBytes(it.blob.size)}</span>
            <span class="pill ${pct > 0 ? 'is-green' : ''}">${pctText}</span>
            <span class="pill">${escapeHtml(it.format || 'OUT')}</span>
          </div>
        </div>
        <div class="file-actions">
          <button class="btn btn-sm btn-primary" type="button" data-dl>${window.MuxoraIcons.download}<span class="btn-label">${t('common.download')}</span></button>
          <button class="icon-btn" type="button" data-more aria-label="${t('common.options')}">${window.MuxoraIcons.dots}</button>
        </div>`;

      row.querySelector('[data-dl]').onclick = () => window.MuxoraApp.downloadBlob(it.blob, it.name);
      row.querySelector('[data-more]').onclick = (ev) => {
        const menu = [
          { label: t('common.view'), action: () => window.MuxoraApp.openPreviewModal(it.name, it.url, it.blob.type, it.origUrl) },
          { label: t('common.openNewTab'), action: () => window.open(it.url, '_blank', 'noopener') },
          { label: t('common.share'), action: () => window.MuxoraApp.shareBlob(it.blob, it.name) },
          {
            label: t('res.convertAgain'),
            action: () => window.MuxoraApp.routeFiles([new File([it.blob], it.name, { type: it.blob.type })])
          },
          {
            label: t('common.remove'),
            danger: true,
            action: () => {
              URL.revokeObjectURL(it.url);
              items.splice(idx, 1);
              render();
            }
          }
        ];
        window.MuxoraApp.openContextMenu(ev.currentTarget, menu);
      };
      list.appendChild(row);
    });
  }

  function show(newItems) {
    clearUrls();
    items = newItems.map((it) => {
      const url = URL.createObjectURL(it.blob);
      const record = { ...it, url };
      window.MuxoraApp.addHistory({
        name: it.name,
        format: it.format || 'OUT',
        size: it.blob.size,
        origSize: it.origSize || it.blob.size,
        blob: it.blob
      });
      return record;
    });
    render();
    window.MuxoraApp.showView('results');
  }

  function openHelp() {
    document.getElementById('zip-help-modal')?.classList.add('is-open');
  }

  window.MuxoraResults = {
    show,
    openHelp,
    render,
    init() {
      document.getElementById('res-dl-all')?.addEventListener('click', async () => {
        if (!items.length) return;
        if (items.length === 1) {
          window.MuxoraApp.downloadBlob(items[0].blob, items[0].name);
          return;
        }
        try {
          const zipBlob = await window.MuxoraArchive.createZip(
            items.map((it) => ({ name: it.name, blob: it.blob }))
          );
          window.MuxoraApp.downloadBlob(zipBlob, 'muxora-results.zip');
        } catch (err) {
          window.MuxoraApp.toast(err.message);
        }
      });
      document.getElementById('res-help-btn')?.addEventListener('click', openHelp);
      document.querySelectorAll('[data-close-help]').forEach((b) =>
        b.addEventListener('click', () => document.getElementById('zip-help-modal')?.classList.remove('is-open'))
      );
      render();
    }
  };
})();
