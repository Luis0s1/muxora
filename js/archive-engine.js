(function () {
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return { data: bytes, method: 0 };
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const resp = new Response(cs.readable);
      const buf = new Uint8Array(await resp.arrayBuffer());
      if (buf.length < bytes.length) return { data: buf, method: 8 };
    } catch (e) {
      /* fallback to STORE */
    }
    return { data: bytes, method: 0 };
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream unavailable in this browser.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const resp = new Response(ds.readable);
    return new Uint8Array(await resp.arrayBuffer());
  }

  async function decompressGzip(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('GZIP DecompressionStream unavailable.');
    }
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }

  /* Pure-JS ZIP writer (supports STORE & deflate-raw) */
  async function createZip(entries) {
    const encoder = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name.replace(/^\/+/, ''));
      const raw = entry.bytes instanceof Uint8Array
        ? entry.bytes
        : new Uint8Array(await entry.blob.arrayBuffer());
      const crc = crc32(raw);
      const { data: comp, method } = raw.length > 256 ? await deflateRaw(raw) : { data: raw, method: 0 };

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, method, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, comp.length, true);
      lv.setUint32(22, raw.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      locals.push(lh, comp);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, comp.length, true);
      cv.setUint32(24, raw.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);

      offset += lh.length + comp.length;
    }

    const centralSize = centrals.reduce((s, c) => s + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...locals, ...centrals, eocd], { type: 'application/zip' });
  }

  /* Pure-JS ZIP parser (lists Central Directory entries cleanly) */
  function parseZip(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const decoder = new TextDecoder('utf-8');

    let eocdPos = -1;
    const minPos = Math.max(0, bytes.length - 65558);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) throw new Error('Invalid or unsupported ZIP file.');

    const totalEntries = view.getUint16(eocdPos + 10, true);
    const cdOffset = view.getUint32(eocdPos + 16, true);
    const entries = [];
    let ptr = cdOffset;

    for (let i = 0; i < totalEntries && ptr + 46 <= bytes.length; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const uncompSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOffset = view.getUint32(ptr + 42, true);
      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));

      entries.push({
        name,
        isDir: name.endsWith('/'),
        method,
        compSize,
        uncompSize,
        localOffset
      });
      ptr += 46 + nameLen + extraLen + commentLen;
    }

    async function extractEntry(entry) {
      if (entry.isDir) return null;
      const lPtr = entry.localOffset;
      const lNameLen = view.getUint16(lPtr + 26, true);
      const lExtraLen = view.getUint16(lPtr + 28, true);
      const start = lPtr + 30 + lNameLen + lExtraLen;
      const comp = bytes.subarray(start, start + entry.compSize);
      let raw;
      if (entry.method === 0) {
        raw = comp.slice();
      } else if (entry.method === 8) {
        raw = await inflateRaw(comp);
      } else {
        throw new Error(`Compression method ${entry.method} requires an external decoder.`);
      }
      const baseName = entry.name.split('/').filter(Boolean).pop() || entry.name;
      return new File([raw], baseName, { type: guessMime(baseName) });
    }

    return { entries, extractEntry };
  }

  function guessMime(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const map = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif',
      gif: 'image/gif', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg',
      wav: 'audio/wav', ogg: 'audio/ogg', pdf: 'application/pdf', zip: 'application/zip',
      apk: 'application/vnd.android.package-archive', html: 'text/html', css: 'text/css',
      js: 'application/javascript', json: 'application/json', txt: 'text/plain', md: 'text/markdown'
    };
    return map[ext] || 'application/octet-stream';
  }

  function isArchiveName(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    return ['zip', 'apk', 'jar', 'epub'].includes(ext);
  }

  /* UI Controller for Archive View (first-level listing + Back history stack) */
  const stack = []; // [{ label, parser, prefix }]
  const packQueue = [];

  function groupFirstLevel(entries, prefix) {
    const folders = new Map();
    const files = [];
    for (const e of entries) {
      if (!e.name.startsWith(prefix)) continue;
      const rel = e.name.slice(prefix.length);
      if (!rel) continue;
      const slashIdx = rel.indexOf('/');
      if (slashIdx >= 0) {
        const folderName = rel.slice(0, slashIdx);
        if (!folders.has(folderName)) {
          folders.set(folderName, { name: folderName, prefix: prefix + folderName + '/', count: 0 });
        }
        if (!e.isDir) folders.get(folderName).count++;
      } else if (!e.isDir) {
        files.push(e);
      }
    }
    return { folders: Array.from(folders.values()), files };
  }

  function render() {
    const listEl = document.getElementById('arc-list');
    const pathEl = document.getElementById('arc-path');
    const backBtn = document.getElementById('arc-back-btn');
    const warnEl = document.getElementById('arc-notice');
    const packList = document.getElementById('arc-pack-list');
    const buildBtn = document.getElementById('arc-build-btn');

    const t = window.MuxoraI18n.t;

    if (packList) {
      packList.innerHTML = '';
      packQueue.forEach((f, idx) => {
        const row = document.createElement('div');
        row.className = 'file-row';
        row.innerHTML = `
          <div class="file-thumb">${window.MuxoraIcons.file}</div>
          <div class="file-info">
            <div class="file-name">${escapeHtml(f.name)}</div>
            <div class="file-meta"><span>${window.MuxoraApp.formatBytes(f.size)}</span></div>
          </div>
          <div class="file-actions">
            <button class="btn btn-sm btn-danger" type="button" data-rm="${idx}">${t('common.remove')}</button>
          </div>`;
        row.querySelector('[data-rm]').onclick = () => {
          packQueue.splice(idx, 1);
          render();
        };
        packList.appendChild(row);
      });
    }
    if (buildBtn) buildBtn.disabled = packQueue.length === 0;

    if (!listEl) return;
    if (stack.length === 0) {
      if (pathEl) pathEl.textContent = '—';
      if (backBtn) backBtn.disabled = true;
      if (warnEl) warnEl.style.display = 'none';
      listEl.innerHTML = `<div class="notice">${escapeHtml(t('arc.empty'))}</div>`;
      return;
    }

    const top = stack[stack.length - 1];
    if (pathEl) pathEl.textContent = stack.map((s) => s.label).join(' / ') + (top.prefix ? ' / ' + top.prefix.replace(/\/$/, '') : '');
    if (backBtn) backBtn.disabled = stack.length === 1 && !top.prefix;

    if (warnEl) {
      const isApk = top.label.toLowerCase().endsWith('.apk');
      warnEl.style.display = isApk ? 'block' : 'none';
      warnEl.textContent = t('arc.apkWarning');
    }

    const { folders, files } = groupFirstLevel(top.parser.entries, top.prefix);
    listEl.innerHTML = '';

    folders.forEach((folder) => {
      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = `
        <div class="file-thumb">${window.MuxoraIcons.folder}</div>
        <div class="file-info">
          <div class="file-name">${escapeHtml(folder.name)}/</div>
          <div class="file-meta"><span>${folder.count} item(s)</span></div>
        </div>
        <div class="file-actions">
          <button class="btn btn-sm" type="button">${t('home.ai.cta')}</button>
        </div>`;
      row.querySelector('button').onclick = () => {
        stack.push({ label: top.label, parser: top.parser, prefix: folder.prefix, sameZip: true });
        render();
      };
      listEl.appendChild(row);
    });

    files.forEach((entry) => {
      const baseName = entry.name.split('/').pop() || entry.name;
      const canDrill = isArchiveName(baseName);
      const row = document.createElement('div');
      row.className = 'file-row';
      row.innerHTML = `
        <div class="file-thumb">${window.MuxoraIcons.file}</div>
        <div class="file-info">
          <div class="file-name">${escapeHtml(baseName)}</div>
          <div class="file-meta">
            <span>${window.MuxoraApp.formatBytes(entry.uncompSize)}</span>
            <span class="pill">${canDrill ? 'SUB-ZIP' : (entry.method === 8 ? 'DEFLATE' : 'STORE')}</span>
          </div>
        </div>
        <div class="file-actions">
          ${canDrill ? `<button class="btn btn-sm btn-info" type="button" data-drill>${t('arc.inspectSubZip')}</button>` : ''}
          <button class="btn btn-sm btn-primary" type="button" data-ext>${t('arc.extract')}</button>
          <button class="icon-btn" type="button" data-more aria-label="${t('common.options')}">${window.MuxoraIcons.dots}</button>
        </div>`;

      const doExtract = async () => {
        try {
          const extracted = await top.parser.extractEntry(entry);
          if (extracted) window.MuxoraApp.downloadBlob(extracted, extracted.name);
        } catch (err) {
          window.MuxoraApp.toast(err.message);
        }
      };

      const doDrill = async () => {
        try {
          const subFile = await top.parser.extractEntry(entry);
          const subBuf = await subFile.arrayBuffer();
          stack.push({ label: subFile.name, parser: parseZip(subBuf), prefix: '', sameZip: false });
          render();
        } catch (err) {
          window.MuxoraApp.toast(err.message);
        }
      };

      row.querySelector('[data-ext]').onclick = doExtract;
      const drillBtn = row.querySelector('[data-drill]');
      if (drillBtn) drillBtn.onclick = doDrill;
      row.querySelector('[data-more]').onclick = (ev) => {
        const items = [{ label: t('common.download'), action: doExtract }];
        if (canDrill) items.unshift({ label: t('arc.inspectSubZip'), action: doDrill });
        items.push({
          label: t('res.convertAgain'),
          action: async () => {
            try {
              const f = await top.parser.extractEntry(entry);
              window.MuxoraApp.routeFiles([f]);
            } catch (err) {
              window.MuxoraApp.toast(err.message);
            }
          }
        });
        window.MuxoraApp.openContextMenu(ev.currentTarget, items);
      };
      listEl.appendChild(row);
    });

    if (folders.length === 0 && files.length === 0) {
      listEl.innerHTML = `<div class="notice">${escapeHtml(t('common.emptyQueue'))}</div>`;
    }
  }

  async function openFile(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const t = window.MuxoraI18n.t;
    if (ext === 'rar' || ext === 'iso') {
      window.MuxoraApp.toast(t('arc.heavyWarning'));
      return;
    }
    try {
      if (ext === 'gz') {
        const raw = await decompressGzip(new Uint8Array(await file.arrayBuffer()));
        const outName = file.name.replace(/\.gz$/i, '') || 'decompressed.bin';
        const outBlob = new Blob([raw], { type: guessMime(outName) });
        window.MuxoraResults.show([{ name: outName, blob: outBlob, origSize: file.size, format: 'RAW', sourceView: 'archive' }]);
        return;
      }
      const buf = await file.arrayBuffer();
      const parser = parseZip(buf);
      stack.length = 0;
      stack.push({ label: file.name, parser, prefix: '' });
      render();
    } catch (err) {
      window.MuxoraApp.toast(err.message);
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.MuxoraArchive = {
    createZip,
    parseZip,
    openFile,
    render,
    init() {
      const openInput = document.getElementById('arc-open-input');
      const packInput = document.getElementById('arc-pack-input');
      const backBtn = document.getElementById('arc-back-btn');
      const buildBtn = document.getElementById('arc-build-btn');
      const helpBtn = document.getElementById('arc-help-btn');

      document.getElementById('arc-open-btn')?.addEventListener('click', () => openInput?.click());
      document.getElementById('arc-pack-btn')?.addEventListener('click', () => packInput?.click());
      openInput?.addEventListener('change', (e) => {
        if (e.target.files[0]) openFile(e.target.files[0]);
        e.target.value = '';
      });
      packInput?.addEventListener('change', (e) => {
        Array.from(e.target.files).forEach((f) => packQueue.push(f));
        render();
        e.target.value = '';
      });
      backBtn?.addEventListener('click', () => {
        if (stack.length > 1) {
          stack.pop();
          render();
        }
      });
      buildBtn?.addEventListener('click', async () => {
        if (!packQueue.length) return;
        const rawName = (document.getElementById('arc-zip-name')?.value || 'muxora-archive').trim();
        const zipName = rawName.toLowerCase().endsWith('.zip') ? rawName : `${rawName}.zip`;
        const total = packQueue.reduce((s, f) => s + f.size, 0);
        const blob = await createZip(packQueue.map((f) => ({ name: f.name, blob: f })));
        window.MuxoraResults.show([{ name: zipName, blob, origSize: total, format: 'ZIP', sourceView: 'archive' }]);
      });
      helpBtn?.addEventListener('click', () => window.MuxoraResults.openHelp());
      render();
    }
  };
})();
