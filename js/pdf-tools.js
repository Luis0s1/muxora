(function () {
  let currentPdf = null;
  let extractedSlides = []; // [{ blob, url, label }]
  const imgQueue = [];

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* Scan binary PDF for embedded JPEG images (FF D8 FF ... FF D9) */
  function extractEmbeddedJpegs(bytes) {
    const found = [];
    let i = 0;
    while (i < bytes.length - 4) {
      if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
        let j = i + 3;
        while (j < bytes.length - 1) {
          if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
            const slice = bytes.subarray(i, j + 2);
            if (slice.length > 2048) {
              found.push(new Blob([slice], { type: 'image/jpeg' }));
            }
            i = j + 2;
            break;
          }
          j++;
        }
        if (j >= bytes.length - 1) break;
      } else {
        i++;
      }
    }
    return found;
  }

  function extractReadableStrings(bytes) {
    const text = new TextDecoder('latin1').decode(bytes);
    const matches = [];
    const re = /\(([^()\\]{3,200})\)\s*Tj/g;
    let m;
    while ((m = re.exec(text)) !== null && matches.length < 40) {
      const cleaned = m[1].replace(/[^\x20-\x7E\xC0-\xFF]/g, '').trim();
      if (cleaned.length >= 3) matches.push(cleaned);
    }
    return matches;
  }

  function makeTextSlideBlob(title, lines, pageNum) {
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, c.width - 96, c.height - 96);
    ctx.fillStyle = '#10B981';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`MUXORA PDF SLIDE ${pageNum}`, 84, 112);
    ctx.fillStyle = '#FAFAFA';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(title.slice(0, 48), 84, 174);
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '24px system-ui, sans-serif';
    let y = 240;
    lines.slice(0, 10).forEach((ln) => {
      ctx.fillText(ln.slice(0, 68), 84, y);
      y += 42;
    });
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
  }

  /* Real multi-page PDF 1.4 builder from JPEG bytes */
  async function buildPdfFromImages(files) {
    const encoder = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    let pos = 0;

    function push(data) {
      const b = typeof data === 'string' ? encoder.encode(data) : data;
      chunks.push(b);
      pos += b.length;
    }

    push('%PDF-1.4\n');
    const pages = [];
    let objId = 3; // 1 = Catalog, 2 = Pages

    for (const file of files) {
      const img = await window.MuxoraApp.loadImageFromBlob(file);
      const canvas = document.createElement('canvas');
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const jpegBlob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
      const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
      pages.push({ w: canvas.width, h: canvas.height, jpegBytes, imgObj: objId, contObj: objId + 1, pageObj: objId + 2 });
      objId += 3;
    }

    // Object 1: Catalog
    offsets[1] = pos;
    push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    // Object 2: Pages
    offsets[2] = pos;
    push(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((p) => `${p.pageObj} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

    for (const p of pages) {
      const ptW = 595.28;
      const ptH = Math.round((ptW * p.h) / p.w);
      offsets[p.imgObj] = pos;
      push(`${p.imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`);
      push(p.jpegBytes);
      push('\nendstream\nendobj\n');

      const stream = `q\n${ptW.toFixed(2)} 0 0 ${ptH.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
      offsets[p.contObj] = pos;
      push(`${p.contObj} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`);

      offsets[p.pageObj] = pos;
      push(`${p.pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 ${p.imgObj} 0 R >> >> /MediaBox [0 0 ${ptW.toFixed(2)} ${ptH.toFixed(2)}] /Contents ${p.contObj} 0 R >>\nendobj\n`);
    }

    const xrefPos = pos;
    push(`xref\n0 ${objId}\n0000000000 65535 f \n`);
    for (let i = 1; i < objId; i++) {
      push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }
    push(`trailer\n<< /Size ${objId} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function slidesToVideo(slides, secPerSlide = 2.5) {
    if (!slides.length) throw new Error('No slides available.');
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const stream = canvas.captureStream(25);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((res) => { rec.onstop = res; });
    rec.start();

    for (const s of slides) {
      const img = await window.MuxoraApp.loadImageFromBlob(s.blob);
      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      await new Promise((r) => setTimeout(r, secPerSlide * 1000));
    }

    rec.stop();
    await done;
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    return { blob: new Blob(chunks, { type: mime }), ext };
  }

  function render() {
    const out = document.getElementById('pdf-status');
    const vidBtn = document.getElementById('pdf-tovid-btn');
    const extBtn = document.getElementById('pdf-extract-btn');
    const buildBtn = document.getElementById('pdf-build-btn');
    const t = window.MuxoraI18n.t;

    if (out) {
      if (currentPdf) {
        out.innerHTML = `<div class="notice is-info"><strong>${escapeHtml(currentPdf.name)}</strong> (${window.MuxoraApp.formatBytes(currentPdf.size)}) — ${extractedSlides.length} slide(s)/imagem(ns) detectado(s).</div>`;
      } else if (imgQueue.length) {
        out.innerHTML = `<div class="notice">${imgQueue.length} imagem(ns) pronta(s) para gerar PDF multipágina.</div>`;
      } else {
        out.innerHTML = `<div class="notice">${escapeHtml(t('pdf.limitNote'))}</div>`;
      }
    }
    if (extBtn) extBtn.disabled = !currentPdf;
    if (vidBtn) vidBtn.disabled = extractedSlides.length === 0 && imgQueue.length === 0;
    if (buildBtn) buildBtn.disabled = imgQueue.length === 0;
  }

  async function loadPdfFile(file) {
    currentPdf = file;
    extractedSlides = [];
    const bytes = new Uint8Array(await file.arrayBuffer());
    const jpegs = extractEmbeddedJpegs(bytes);
    if (jpegs.length) {
      jpegs.forEach((blob, idx) => extractedSlides.push({ blob, name: `${file.name.replace(/\.pdf$/i, '')}-img-${idx + 1}.jpg` }));
    } else {
      const lines = extractReadableStrings(bytes);
      const slideBlob = await makeTextSlideBlob(file.name, lines.length ? lines : ['PDF sem streams JPEG embutidos.', 'Abra em visualizador completo para paginas vetoriais.'], 1);
      extractedSlides.push({ blob: slideBlob, name: `${file.name.replace(/\.pdf$/i, '')}-slide-1.jpg` });
    }
    render();
  }

  window.MuxoraPdf = {
    openFile: loadPdfFile,
    init() {
      const pdfIn = document.getElementById('pdf-input');
      const imgIn = document.getElementById('pdf-imgs-input');
      document.getElementById('pdf-open-btn')?.addEventListener('click', () => pdfIn?.click());
      document.getElementById('pdf-imgs-btn')?.addEventListener('click', () => imgIn?.click());
      pdfIn?.addEventListener('change', (e) => { if (e.target.files[0]) loadPdfFile(e.target.files[0]); e.target.value = ''; });
      imgIn?.addEventListener('change', (e) => { Array.from(e.target.files).forEach((f) => imgQueue.push(f)); render(); e.target.value = ''; });

      document.getElementById('pdf-extract-btn')?.addEventListener('click', () => {
        if (!extractedSlides.length) return;
        window.MuxoraResults.show(extractedSlides.map((s) => ({
          name: s.name, blob: s.blob, origSize: currentPdf?.size || s.blob.size, format: 'JPG', sourceView: 'pdf'
        })));
      });

      document.getElementById('pdf-build-btn')?.addEventListener('click', async () => {
        if (!imgQueue.length) return;
        const pdfBlob = await buildPdfFromImages(imgQueue);
        const orig = imgQueue.reduce((s, f) => s + f.size, 0);
        window.MuxoraResults.show([{ name: 'muxora-document.pdf', blob: pdfBlob, origSize: orig, format: 'PDF', sourceView: 'pdf' }]);
      });

      document.getElementById('pdf-tovid-btn')?.addEventListener('click', async () => {
        const slides = extractedSlides.length
          ? extractedSlides
          : imgQueue.map((f) => ({ blob: f, name: f.name }));
        if (!slides.length) return;
        const dur = parseFloat(document.getElementById('pdf-slide-dur')?.value) || 2.5;
        const btn = document.getElementById('pdf-tovid-btn');
        btn.disabled = true;
        window.MuxoraApp.toast('Rendering PDF video...');
        try {
          const { blob, ext } = await slidesToVideo(slides, Math.max(1, Math.min(10, dur)));
          const baseName = (currentPdf?.name || 'muxora-slides').replace(/\.pdf$/i, '');
          window.MuxoraResults.show([{ name: `${baseName}.${ext}`, blob, origSize: currentPdf?.size || blob.size, format: ext.toUpperCase(), sourceView: 'pdf' }]);
        } catch (err) {
          window.MuxoraApp.toast(err.message);
        } finally {
          btn.disabled = false;
        }
      });
      render();
    }
  };
})();
