(function () {
  let vidFile = null;
  let vidUrl = null;
  let extAudioFile = null;
  let extAudioUrl = null;
  let extAudioEl = null;
  let cancelFlag = false;
  let duration = 0;

  function fmt(sec) {
    const s = Math.max(0, sec || 0);
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function getSettings() {
    const start = Math.max(0, parseFloat(document.getElementById('vid-start')?.value || '0'));
    const end = Math.min(duration || 10, parseFloat(document.getElementById('vid-end')?.value || String(duration || 10)));
    const cutOn = document.getElementById('vid-cut-on')?.checked || false;
    const cutStart = Math.max(start, Math.min(end, parseFloat(document.getElementById('vid-cut-start')?.value || '0')));
    const cutEnd = Math.max(cutStart, Math.min(end, parseFloat(document.getElementById('vid-cut-end')?.value || '0')));
    const removed = cutOn ? Math.max(0, cutEnd - cutStart) : 0;
    const finalDur = Math.max(0, end - start - removed);
    return { start, end, cutOn, cutStart, cutEnd, removed, finalDur };
  }

  function updateTimeline() {
    const s = getSettings();
    const d = Math.max(0.1, duration || 1);
    const actEl = document.getElementById('vid-tl-active');
    const cutEl = document.getElementById('vid-tl-cut');
    if (actEl) {
      actEl.style.left = `${(s.start / d) * 100}%`;
      actEl.style.width = `${((s.end - s.start) / d) * 100}%`;
    }
    if (cutEl) {
      cutEl.style.display = s.cutOn && s.removed > 0 ? 'block' : 'none';
      cutEl.style.left = `${(s.cutStart / d) * 100}%`;
      cutEl.style.width = `${(s.removed / d) * 100}%`;
    }
    const remEl = document.getElementById('vid-removed-val');
    const finEl = document.getElementById('vid-final-val');
    if (remEl) remEl.textContent = fmt(s.removed);
    if (finEl) finEl.textContent = fmt(s.finalDur);
  }

  async function loadFile(file) {
    if (vidUrl) URL.revokeObjectURL(vidUrl);
    vidFile = file;
    vidUrl = URL.createObjectURL(file);
    const video = document.getElementById('vid-player');
    const info = document.getElementById('vid-info');
    if (info) info.textContent = `${file.name} (${window.MuxoraApp.formatBytes(file.size)})`;

    if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) {
      document.getElementById('vid-gif-notice').style.display = 'block';
      document.getElementById('vid-export-btn').disabled = false;
      duration = 4;
      updateTimeline();
      return;
    }

    document.getElementById('vid-gif-notice').style.display = 'none';
    video.src = vidUrl;
    video.onloadedmetadata = () => {
      duration = video.duration || 0;
      document.getElementById('vid-start').value = '0';
      document.getElementById('vid-end').value = duration.toFixed(1);
      document.getElementById('vid-cut-start').value = (duration * 0.35).toFixed(1);
      document.getElementById('vid-cut-end').value = (duration * 0.55).toFixed(1);
      document.getElementById('vid-end').max = duration.toFixed(1);
      document.getElementById('vid-cut-end').max = duration.toFixed(1);
      document.getElementById('vid-export-btn').disabled = false;
      updateTimeline();
    };
  }

  async function exportFrame() {
    if (!vidFile) return;
    const video = document.getElementById('vid-player');
    const c = document.createElement('canvas');
    c.width = video.videoWidth || 1280;
    c.height = video.videoHeight || 720;
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    const fmt = document.getElementById('vid-frame-fmt')?.value || 'png';
    const mime = fmt === 'jpg' ? 'image/jpeg' : `image/${fmt}`;
    const blob = await new Promise((r) => c.toBlob(r, mime, 0.92));
    const base = vidFile.name.replace(/\.[^.]+$/, '');
    window.MuxoraResults.show([{ name: `${base}-frame.${fmt}`, blob, origSize: vidFile.size, format: fmt.toUpperCase(), sourceView: 'video' }]);
  }

  async function exportGif() {
    const video = document.getElementById('vid-player');
    const s = getSettings();
    const fps = Math.max(2, Math.min(12, parseInt(document.getElementById('vid-gif-fps')?.value || '6', 10)));
    const targetW = Math.max(120, Math.min(480, parseInt(document.getElementById('vid-gif-w')?.value || '320', 10)));
    const vw = video.videoWidth || 320;
    const vh = video.videoHeight || 240;
    const targetH = Math.max(1, Math.round((targetW * vh) / vw));

    const c = document.createElement('canvas');
    c.width = targetW; c.height = targetH;
    const ctx = c.getContext('2d');
    const step = 1 / fps;
    const frames = [];
    const prog = document.getElementById('vid-progress-wrap');
    const fill = document.getElementById('vid-progress-fill');
    prog.style.display = 'block';
    cancelFlag = false;

    const totalFrames = Math.min(90, Math.max(1, Math.floor(s.finalDur * fps)));
    let cur = s.start;
    for (let i = 0; i < totalFrames; i++) {
      if (cancelFlag) { prog.style.display = 'none'; return; }
      if (s.cutOn && cur >= s.cutStart && cur < s.cutEnd) cur = s.cutEnd;
      if (cur > s.end) break;
      video.currentTime = cur;
      await new Promise((res) => { video.onseeked = res; });
      ctx.drawImage(video, 0, 0, targetW, targetH);
      const data = new Uint8ClampedArray(ctx.getImageData(0, 0, targetW, targetH).data);
      frames.push({ rgba: data });
      fill.style.width = `${Math.round(((i + 1) / totalFrames) * 100)}%`;
      cur += step;
    }
    const gifBlob = window.MuxoraGif.encodeFrames(frames, targetW, targetH, fps);
    prog.style.display = 'none';
    const base = vidFile.name.replace(/\.[^.]+$/, '');
    window.MuxoraResults.show([{ name: `${base}.gif`, blob: gifBlob, origSize: vidFile.size, format: 'GIF', sourceView: 'video' }]);
  }

  async function exportAudioOnly() {
    if (!vidFile) return;
    const ab = await vidFile.arrayBuffer();
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    try {
      const buf = await actx.decodeAudioData(ab);
      const wav = window.MuxoraAudio.encodeWav(buf, 1.0, 0, 0);
      const base = vidFile.name.replace(/\.[^.]+$/, '');
      window.MuxoraResults.show([{ name: `${base}.wav`, blob: wav, origSize: vidFile.size, format: 'WAV', sourceView: 'video' }]);
    } catch (err) {
      window.MuxoraApp.toast('No decodable audio track found.');
    } finally {
      actx.close();
    }
  }

  async function exportVideo() {
    if (!vidFile) return;
    const mode = document.getElementById('vid-export-mode')?.value || 'video';
    if (mode === 'frame') return exportFrame();
    if (mode === 'gif') return exportGif();
    if (mode === 'audio') return exportAudioOnly();

    const video = document.getElementById('vid-player');
    const prog = document.getElementById('vid-progress-wrap');
    const fill = document.getElementById('vid-progress-fill');
    const isGifIn = vidFile.type === 'image/gif' || vidFile.name.toLowerCase().endsWith('.gif');
    const s = getSettings();

    let tw = video.videoWidth || 640;
    let th = video.videoHeight || 360;
    const rw = parseInt(document.getElementById('vid-res-w')?.value || '0', 10);
    const rh = parseInt(document.getElementById('vid-res-h')?.value || '0', 10);
    const keepR = document.getElementById('vid-keep-ratio')?.checked ?? true;
    if (rw > 0 && rh > 0) {
      if (keepR) {
        const sc = Math.min(rw / tw, rh / th);
        tw = Math.max(2, Math.round(tw * sc));
        th = Math.max(2, Math.round(th * sc));
      } else { tw = rw; th = rh; }
    } else if (rw > 0) {
      th = Math.max(2, Math.round((th * rw) / tw));
      tw = rw;
    }

    const canvas = document.createElement('canvas');
    canvas.width = tw; canvas.height = th;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(30);

    const audioMode = document.getElementById('vid-audio-mode')?.value || 'keep';
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const dest = actx.createMediaStreamDestination();
    let audioAdded = false;

    if (audioMode === 'replace' && extAudioUrl) {
      extAudioEl = new Audio(extAudioUrl);
      extAudioEl.volume = parseInt(document.getElementById('vid-audio-vol')?.value || '100', 10) / 100;
      const srcNode = actx.createMediaElementSource(extAudioEl);
      srcNode.connect(dest);
      audioAdded = true;
    } else if (audioMode === 'keep' && !isGifIn) {
      try {
        const vStream = video.captureStream ? video.captureStream() : (video.mozCaptureStream ? video.mozCaptureStream() : null);
        if (vStream) {
          vStream.getAudioTracks().forEach((tr) => { stream.addTrack(tr); audioAdded = true; });
        }
      } catch (e) { /* keep silent fallback */ }
    }
    if (audioAdded && audioMode === 'replace') {
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }

    const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    const bps = (parseInt(document.getElementById('vid-bitrate')?.value || '2500', 10)) * 1000;
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });

    prog.style.display = 'block';
    fill.style.width = '2%';
    cancelFlag = false;

    if (isGifIn) {
      const img = await window.MuxoraApp.loadImageFromBlob(vidFile);
      rec.start();
      const totalMs = 3000;
      const t0 = performance.now();
      while (performance.now() - t0 < totalMs) {
        if (cancelFlag) break;
        ctx.drawImage(img, 0, 0, tw, th);
        fill.style.width = `${Math.min(100, Math.round(((performance.now() - t0) / totalMs) * 100))}%`;
        await new Promise((r) => setTimeout(r, 33));
      }
      rec.stop();
    } else {
      video.muted = audioMode === 'mute';
      video.currentTime = s.start;
      await new Promise((res) => { video.onseeked = res; });
      rec.start();
      await video.play();
      if (extAudioEl && audioMode === 'replace') { extAudioEl.currentTime = 0; extAudioEl.play().catch(() => {}); }

      let jumped = false;
      await new Promise((resolve) => {
        const tick = () => {
          if (cancelFlag || video.ended || video.currentTime >= s.end) {
            video.pause();
            if (extAudioEl) extAudioEl.pause();
            resolve();
            return;
          }
          if (s.cutOn && !jumped && video.currentTime >= s.cutStart && video.currentTime < s.cutEnd) {
            jumped = true;
            video.currentTime = s.cutEnd;
          }
          ctx.drawImage(video, 0, 0, tw, th);
          const pct = Math.min(100, Math.round(((video.currentTime - s.start) / Math.max(0.1, s.end - s.start)) * 100));
          fill.style.width = `${pct}%`;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      rec.stop();
    }

    await done;
    actx.close().catch(() => {});
    prog.style.display = 'none';
    if (cancelFlag) { window.MuxoraApp.toast('Export cancelled.'); return; }

    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const base = vidFile.name.replace(/\.[^.]+$/, '');
    window.MuxoraResults.show([{
      name: `${base}-edited.${ext}`,
      blob: new Blob(chunks, { type: mime }),
      origSize: vidFile.size,
      format: ext.toUpperCase(),
      sourceView: 'video'
    }]);
  }

  window.MuxoraVideo = {
    openFile: loadFile,
    init() {
      const inEl = document.getElementById('vid-input');
      const audIn = document.getElementById('vid-audio-input');
      document.getElementById('vid-select-btn')?.addEventListener('click', () => inEl?.click());
      inEl?.addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
      audIn?.addEventListener('change', (e) => {
        if (e.target.files[0]) {
          extAudioFile = e.target.files[0];
          if (extAudioUrl) URL.revokeObjectURL(extAudioUrl);
          extAudioUrl = URL.createObjectURL(extAudioFile);
          document.getElementById('vid-audio-name').textContent = extAudioFile.name;
        }
      });
      ['vid-start', 'vid-end', 'vid-cut-on', 'vid-cut-start', 'vid-cut-end'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', updateTimeline);
      });
      document.getElementById('vid-audio-mode')?.addEventListener('change', (e) => {
        document.getElementById('vid-replace-wrap').style.display = e.target.value === 'replace' ? 'flex' : 'none';
      });
      document.getElementById('vid-export-mode')?.addEventListener('change', (e) => {
        document.getElementById('vid-gif-opts').style.display = e.target.value === 'gif' ? 'grid' : 'none';
        document.getElementById('vid-frame-opts').style.display = e.target.value === 'frame' ? 'block' : 'none';
      });
      document.getElementById('vid-player')?.addEventListener('timeupdate', (e) => {
        const head = document.getElementById('vid-tl-head');
        if (head && duration > 0) head.style.left = `${(e.target.currentTime / duration) * 100}%`;
      });
      document.getElementById('vid-export-btn')?.addEventListener('click', exportVideo);
      document.getElementById('vid-cancel-btn')?.addEventListener('click', () => { cancelFlag = true; });
    }
  };
})();
