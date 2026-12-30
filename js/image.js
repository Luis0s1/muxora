(function () {
  const queue = []; // [{ id, file, url, w, h, format, editedBlob, origUrl }]
  let activeTab = 'convert';
  let avifSupported = null;
  let editState = null;

  function checkAvif() {
    if (avifSupported !== null) return avifSupported;
    try {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 4;
      avifSupported = c.toDataURL('image/avif').startsWith('data:image/avif');
    } catch (e) {
      avifSupported = false;
    }
    return avifSupported;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function detectFormat(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (file.type.includes('svg') || ext === 'svg') return 'SVG';
    if (file.type.includes('avif') || ext === 'avif') return 'AVIF';
    if (file.type.includes('webp') || ext === 'webp') return 'WEBP';
    if (file.type.includes('png') || ext === 'png') return 'PNG';
    if (file.type.includes('gif') || ext === 'gif') return 'GIF';
    return 'JPG';
  }

  function getTargetDimensions(w, h) {
    const mode = document.getElementById('img-size-mode')?.value || 'original';
    const keepRatio = document.getElementById('img-keep-ratio')?.checked ?? true;
    const upscale = activeTab === 'upscale' ? parseInt(document.getElementById('img-upscale-factor')?.value || '2', 10) : 1;

    let tw = w * upscale;
    let th = h * upscale;

    if (mode === 'max') {
      const maxSide = Math.max(16, parseInt(document.getElementById('img-max-side')?.value || String(Math.max(tw, th)), 10));
      const scale = maxSide / Math.max(tw, th);
      tw = Math.max(1, Math.round(tw * scale));
      th = Math.max(1, Math.round(th * scale));
    } else if (mode === 'exact') {
      const reqW = parseInt(document.getElementById('img-exact-w')?.value || '0', 10);
      const reqH = parseInt(document.getElementById('img-exact-h')?.value || '0', 10);
      if (keepRatio) {
        if (reqW > 0 && reqH > 0) {
          const s = Math.min(reqW / w, reqH / h);
          tw = Math.max(1, Math.round(w * s));
          th = Math.max(1, Math.round(h * s));
        } else if (reqW > 0) {
          tw = reqW;
          th = Math.max(1, Math.round((h * reqW) / w));
        } else if (reqH > 0) {
          th = reqH;
          tw = Math.max(1, Math.round((w * reqH) / h));
        }
      } else {
        if (reqW > 0) tw = reqW;
        if (reqH > 0) th = reqH;
      }
    }

    // Memory guard to avoid browser tab crash on gigantic canvases
    const maxSafe = 8192;
    if (tw > maxSafe || th > maxSafe) {
      const s = maxSafe / Math.max(tw, th);
      tw = Math.round(tw * s);
      th = Math.round(th * s);
    }
    return { tw, th };
  }

  function applySharpen(ctx, w, h, amount) {
    if (amount <= 0) return;
    const imgData = ctx.getImageData(0, 0, w, h);
    const src = new Uint8ClampedArray(imgData.data);
    const dst = imgData.data;
    const k = Math.min(1.2, amount / 100);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const val = src[i + c] * (1 + 4 * k)
            - k * (src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c]);
          dst[i + c] = Math.max(0, Math.min(255, Math.round(val)));
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function generateGeometricSvg(canvas, detail) {
    const grid = Math.max(8, Math.min(64, Math.round(detail)));
    const small = document.createElement('canvas');
    small.width = grid;
    small.height = Math.max(1, Math.round((grid * canvas.height) / canvas.width));
    const sctx = small.getContext('2d');
    sctx.drawImage(canvas, 0, 0, small.width, small.height);
    const data = sctx.getImageData(0, 0, small.width, small.height).data;
    const rects = [];
    for (let y = 0; y < small.height; y++) {
      let x = 0;
      while (x < small.width) {
        const i = (y * small.width + x) * 4;
        const a = data[i + 3];
        if (a < 20) { x++; continue; }
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
        let span = 1;
        while (x + span < small.width) {
          const j = (y * small.width + x + span) * 4;
          if (Math.abs(data[j] - r) < 12 && Math.abs(data[j + 1] - g) < 12 && Math.abs(data[j + 2] - b) < 12 && Math.abs(data[j + 3] - a) < 20) {
            span++;
          } else break;
        }
        const op = a < 250 ? ` fill-opacity="${(a / 255).toFixed(2)}"` : '';
        rects.push(`<rect x="${x}" y="${y}" width="${span}" height="1" fill="${hex}"${op}/>`);
        x += span;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${small.width} ${small.height}" width="${canvas.width}" height="${canvas.height}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  }

  function render() {
    const list = document.getElementById('img-queue');
    const expBtn = document.getElementById('img-export-btn');
    const avifWarn = document.getElementById('img-avif-warn');
    const targetFmt = document.getElementById('img-format')?.value || 'webp';
    const t = window.MuxoraI18n.t;

    if (avifWarn) {
      avifWarn.style.display = targetFmt === 'avif' && !checkAvif() ? 'block' : 'none';
    }

    if (list) {
      list.innerHTML = '';
      if (!queue.length) {
        list.innerHTML = `<div class="notice">${escapeHtml(t('common.emptyQueue'))}</div>`;
      } else {
        queue.forEach((item, idx) => {
          const row = document.createElement('div');
          row.className = 'file-row';
          row.innerHTML = `
            <div class="file-thumb"><img src="${item.url}" alt="${escapeHtml(item.file.name)}" /></div>
            <div class="file-info">
              <div class="file-name">${escapeHtml(item.file.name)}</div>
              <div class="file-meta">
                <span>${item.w} × ${item.h} px</span>
                <span>${window.MuxoraApp.formatBytes(item.file.size)}</span>
                <span class="pill">${item.format} → ${targetFmt.toUpperCase()}</span>
                ${item.editedBlob ? `<span class="pill is-green">EDITED</span>` : ''}
              </div>
            </div>
            <div class="file-actions">
              <button class="btn btn-sm" type="button" data-crop>${t('common.edit')}</button>
              <button class="icon-btn" type="button" data-more aria-label="${t('common.options')}">${window.MuxoraIcons.dots}</button>
            </div>`;
          row.querySelector('[data-crop]').onclick = () => openEditor(idx);
          row.querySelector('[data-more]').onclick = (ev) => {
            window.MuxoraApp.openContextMenu(ev.currentTarget, [
              { label: t('common.view'), action: () => window.MuxoraApp.openPreviewModal(item.file.name, item.url, item.file.type) },
              { label: t('common.openNewTab'), action: () => window.open(item.url, '_blank', 'noopener') },
              { label: t('common.edit'), action: () => openEditor(idx) },
              { label: t('common.share'), action: () => window.MuxoraApp.shareBlob(item.editedBlob || item.file, item.file.name) },
              {
                label: t('common.remove'),
                danger: true,
                action: () => {
                  URL.revokeObjectURL(item.url);
                  queue.splice(idx, 1);
                  render();
                }
              }
            ]);
          };
          list.appendChild(row);
        });
      }
    }

    if (expBtn) {
      expBtn.disabled = queue.length === 0;
      expBtn.textContent = queue.length > 1 ? t('img.exportBatchBtn') : t('img.exportBtn');
    }
  }

  async function addFiles(files) {
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/') && !/\.(png|jpe?g|webp|avif|gif|svg|bmp)$/i.test(f.name)) continue;
      const url = URL.createObjectURL(f);
      try {
        const img = await window.MuxoraApp.loadImageFromBlob(f);
        queue.push({
          id: Math.random().toString(36).slice(2),
          file: f,
          url,
          origUrl: url,
          w: img.naturalWidth || 512,
          h: img.naturalHeight || 512,
          format: detectFormat(f),
          editedBlob: null
        });
      } catch (e) {
        URL.revokeObjectURL(url);
      }
    }
    render();
  }

  async function processAll() {
    if (!queue.length) return;
    let fmt = document.getElementById('img-format')?.value || 'webp';
    const quality = Math.max(0.1, Math.min(1, parseInt(document.getElementById('img-quality')?.value || '82', 10) / 100));
    const sharpen = parseInt(document.getElementById('img-sharpen')?.value || '0', 10);
    const vecDetail = parseInt(document.getElementById('img-vec-detail')?.value || '32', 10);
    if (fmt === 'avif' && !checkAvif()) fmt = 'webp';

    const results = [];
    for (const item of queue) {
      const srcBlob = item.editedBlob || item.file;
      const img = await window.MuxoraApp.loadImageFromBlob(srcBlob);
      const { tw, th } = getTargetDimensions(img.naturalWidth || item.w, img.naturalHeight || item.h);
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (fmt === 'jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, tw, th);
      }
      ctx.drawImage(img, 0, 0, tw, th);
      if (activeTab === 'upscale' && sharpen > 0 && tw * th < 12000000) {
        applySharpen(ctx, tw, th, sharpen);
      }

      const base = item.file.name.replace(/\.[^.]+$/, '');
      let outBlob;
      let ext = fmt === 'jpeg' ? 'jpg' : fmt;
      let label = ext.toUpperCase();

      if (fmt === 'gif') {
        outBlob = window.MuxoraGif.encodeSingleCanvas(canvas);
      } else if (fmt === 'svg-exact') {
        const pngData = canvas.toDataURL('image/png');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tw} ${th}" width="${tw}" height="${th}"><image href="${pngData}" width="${tw}" height="${th}"/></svg>`;
        outBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        ext = 'svg'; label = 'SVG';
      } else if (fmt === 'svg-vector') {
        const svg = generateGeometricSvg(canvas, vecDetail);
        outBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        ext = 'svg'; label = 'SVG-VEC';
      } else if (fmt === 'js') {
        const pngBlob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        outBlob = await window.MuxoraBundler.convertBlobToJs(`${base}.png`, pngBlob, 'esm');
        ext = 'js'; label = 'JS';
      } else {
        const mime = fmt === 'jpeg' ? 'image/jpeg' : `image/${fmt}`;
        outBlob = await new Promise((r) => canvas.toBlob(r, mime, quality));
        if (!outBlob) {
          outBlob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
          ext = 'png'; label = 'PNG';
        }
      }

      results.push({
        name: `${base}.${ext}`,
        blob: outBlob,
        origSize: item.file.size,
        origUrl: item.origUrl,
        format: label,
        sourceView: 'image'
      });
    }
    window.MuxoraResults.show(results);
  }

  /* Interactive Crop / Rotate / Flip / Color Eraser Modal */
  async function openEditor(idx) {
    const item = queue[idx];
    if (!item) return;
    const img = await window.MuxoraApp.loadImageFromBlob(item.editedBlob || item.file);
    const canvas = document.getElementById('crop-canvas');
    const ctx = canvas.getContext('2d');

    const maxPreview = 900;
    const scale = Math.min(1, maxPreview / Math.max(img.naturalWidth, img.naturalHeight));
    const workCanvas = document.createElement('canvas');
    workCanvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    workCanvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    workCanvas.getContext('2d').drawImage(img, 0, 0, workCanvas.width, workCanvas.height);

    editState = {
      idx,
      workCanvas,
      crop: { x: 0, y: 0, w: workCanvas.width, h: workCanvas.height },
      dragging: false,
      startX: 0,
      startY: 0
    };

    const draw = () => {
      canvas.width = editState.workCanvas.width;
      canvas.height = editState.workCanvas.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(editState.workCanvas, 0, 0);
      const { x, y, w, h } = editState.crop;
      ctx.fillStyle = 'rgba(9, 9, 11, 0.55)';
      ctx.fillRect(0, 0, canvas.width, y);
      ctx.fillRect(0, y + h, canvas.width, canvas.height - (y + h));
      ctx.fillRect(0, y, x, h);
      ctx.fillRect(x + w, y, canvas.width - (x + w), h);
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = Math.max(2, canvas.width / 300);
      ctx.strokeRect(x, y, w, h);
    };
    editState.draw = draw;
    draw();
    document.getElementById('crop-modal')?.classList.add('is-open');
  }

  function applyColorErase(hex, tol) {
    if (!editState) return;
    const rT = parseInt(hex.slice(1, 3), 16);
    const gT = parseInt(hex.slice(3, 5), 16);
    const bT = parseInt(hex.slice(5, 7), 16);
    const wctx = editState.workCanvas.getContext('2d');
    const id = wctx.getImageData(0, 0, editState.workCanvas.width, editState.workCanvas.height);
    const d = id.data;
    const maxDist = tol * 4.4;
    for (let i = 0; i < d.length; i += 4) {
      const dist = Math.hypot(d[i] - rT, d[i + 1] - gT, d[i + 2] - bT);
      if (dist <= maxDist) d[i + 3] = 0;
    }
    wctx.putImageData(id, 0, 0);
    editState.draw();
  }

  function setTab(tab) {
    activeTab = tab;
    document.querySelectorAll('[data-img-tab]').forEach((b) =>
      b.classList.toggle('is-active', b.getAttribute('data-img-tab') === tab)
    );
    const fmt = document.getElementById('img-format');
    const upBox = document.getElementById('img-upscale-box');
    const vecBox = document.getElementById('img-vec-box');
    if (upBox) upBox.style.display = tab === 'upscale' ? 'grid' : 'none';
    if (vecBox) vecBox.style.display = tab === 'vector' ? 'block' : 'none';
    if (tab === 'vector' && fmt && !fmt.value.startsWith('svg') && fmt.value !== 'js') fmt.value = 'svg-vector';
    if (tab === 'compress' && document.getElementById('img-quality')) {
      document.getElementById('img-quality').value = '65';
      document.getElementById('img-quality-val').textContent = '65%';
    }
    render();
  }

  window.MuxoraImage = {
    addFiles,
    render,
    init() {
      const input = document.getElementById('img-input');
      document.getElementById('img-add-btn')?.addEventListener('click', () => input?.click());
      input?.addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
      document.getElementById('img-clear-btn')?.addEventListener('click', () => {
        queue.forEach((it) => URL.revokeObjectURL(it.url));
        queue.length = 0;
        render();
      });
      document.getElementById('img-export-btn')?.addEventListener('click', processAll);
      document.getElementById('img-format')?.addEventListener('change', render);
      document.getElementById('img-quality')?.addEventListener('input', (e) => {
        document.getElementById('img-quality-val').textContent = `${e.target.value}%`;
      });
      document.getElementById('img-sharpen')?.addEventListener('input', (e) => {
        document.getElementById('img-sharpen-val').textContent = `${e.target.value}%`;
      });
      document.getElementById('img-vec-detail')?.addEventListener('input', (e) => {
        document.getElementById('img-vec-val').textContent = e.target.value;
      });
      document.getElementById('img-size-mode')?.addEventListener('change', (e) => {
        const m = e.target.value;
        document.getElementById('img-max-wrap').style.display = m === 'max' ? 'flex' : 'none';
        document.getElementById('img-exact-wrap').style.display = m === 'exact' ? 'grid' : 'none';
      });
      document.querySelectorAll('[data-img-tab]').forEach((btn) =>
        btn.addEventListener('click', () => setTab(btn.getAttribute('data-img-tab')))
      );

      // Crop Canvas Pointer Events
      const canvas = document.getElementById('crop-canvas');
      const getCoords = (ev) => {
        const r = canvas.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(canvas.width, ((ev.clientX - r.left) * canvas.width) / r.width)),
          y: Math.max(0, Math.min(canvas.height, ((ev.clientY - r.top) * canvas.height) / r.height))
        };
      };
      canvas?.addEventListener('pointerdown', (ev) => {
        if (!editState) return;
        const p = getCoords(ev);
        if (document.getElementById('crop-eraser-on')?.checked) {
          const px = editState.workCanvas.getContext('2d').getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data;
          const hex = '#' + [px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
          document.getElementById('crop-eraser-color').value = hex;
          applyColorErase(hex, parseInt(document.getElementById('crop-eraser-tol')?.value || '18', 10));
          return;
        }
        editState.dragging = true;
        editState.startX = p.x;
        editState.startY = p.y;
      });
      canvas?.addEventListener('pointermove', (ev) => {
        if (!editState || !editState.dragging) return;
        const p = getCoords(ev);
        editState.crop = {
          x: Math.min(editState.startX, p.x),
          y: Math.min(editState.startY, p.y),
          w: Math.max(12, Math.abs(p.x - editState.startX)),
          h: Math.max(12, Math.abs(p.y - editState.startY))
        };
        editState.draw();
      });
      window.addEventListener('pointerup', () => { if (editState) editState.dragging = false; });

      // Aspect presets inside cropper
      document.querySelectorAll('[data-crop-ratio]').forEach((b) =>
        b.addEventListener('click', () => {
          if (!editState) return;
          const val = b.getAttribute('data-crop-ratio');
          const cw = editState.workCanvas.width;
          const ch = editState.workCanvas.height;
          if (val === 'free') {
            editState.crop = { x: 0, y: 0, w: cw, h: ch };
          } else {
            const [rw, rh] = val.split(':').map(Number);
            const target = rw / rh;
            let w = cw, h = cw / target;
            if (h > ch) { h = ch; w = ch * target; }
            editState.crop = { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
          }
          editState.draw();
        })
      );

      document.getElementById('crop-rotate')?.addEventListener('click', () => {
        if (!editState) return;
        const src = editState.workCanvas;
        const nc = document.createElement('canvas');
        nc.width = src.height; nc.height = src.width;
        const nctx = nc.getContext('2d');
        nctx.translate(nc.width / 2, nc.height / 2);
        nctx.rotate(Math.PI / 2);
        nctx.drawImage(src, -src.width / 2, -src.height / 2);
        editState.workCanvas = nc;
        editState.crop = { x: 0, y: 0, w: nc.width, h: nc.height };
        editState.draw();
      });

      document.getElementById('crop-flip')?.addEventListener('click', () => {
        if (!editState) return;
        const src = editState.workCanvas;
        const nc = document.createElement('canvas');
        nc.width = src.width; nc.height = src.height;
        const nctx = nc.getContext('2d');
        nctx.translate(nc.width, 0);
        nctx.scale(-1, 1);
        nctx.drawImage(src, 0, 0);
        editState.workCanvas = nc;
        editState.draw();
      });

      document.getElementById('crop-erase-btn')?.addEventListener('click', () => {
        applyColorErase(
          document.getElementById('crop-eraser-color')?.value || '#FFFFFF',
          parseInt(document.getElementById('crop-eraser-tol')?.value || '18', 10)
        );
      });

      document.getElementById('crop-apply')?.addEventListener('click', () => {
        if (!editState) return;
        const { x, y, w, h } = editState.crop;
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(w));
        out.height = Math.max(1, Math.round(h));
        out.getContext('2d').drawImage(editState.workCanvas, x, y, w, h, 0, 0, out.width, out.height);
        out.toBlob((blob) => {
          const item = queue[editState.idx];
          if (item && blob) {
            item.editedBlob = blob;
            item.url = URL.createObjectURL(blob);
            item.w = out.width;
            item.h = out.height;
          }
          document.getElementById('crop-modal')?.classList.remove('is-open');
          render();
        }, 'image/png');
      });

      document.querySelectorAll('[data-close-crop]').forEach((b) =>
        b.addEventListener('click', () => document.getElementById('crop-modal')?.classList.remove('is-open'))
      );
      setTab('convert');
    }
  };
})();
