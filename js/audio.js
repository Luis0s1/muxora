(function () {
  let audioBuffer = null;
  let sourceFile = null;
  let sourceVideoUrl = null;
  let coverBlob = null;
  let coverUrl = null;

  // Recorder state
  let mediaRec = null;
  let recChunks = [];
  let recStream = null;
  let recRaf = null;
  let recTimerInt = null;
  let recSeconds = 0;
  let recBlob = null;
  let recAnalyser = null;
  let recCtx = null;

  function encodeWav(audioBuf, gain = 1, fadeIn = 0, fadeOut = 0, targetRate = 0, mono = false, trimStart = 0, trimEnd = 0, cutOn = false, cutStart = 0, cutEnd = 0) {
    const sr = targetRate > 0 ? targetRate : audioBuf.sampleRate;
    const origSr = audioBuf.sampleRate;
    const totalDur = audioBuf.duration;
    const tS = Math.max(0, trimStart);
    const tE = trimEnd > tS ? Math.min(totalDur, trimEnd) : totalDur;
    const cS = Math.max(tS, Math.min(tE, cutStart));
    const cE = Math.max(cS, Math.min(tE, cutEnd));

    const keptRanges = [];
    if (cutOn && cE > cS) {
      if (cS > tS) keptRanges.push([tS, cS]);
      if (tE > cE) keptRanges.push([cE, tE]);
    } else {
      keptRanges.push([tS, tE]);
    }

    const totalSec = keptRanges.reduce((a, [s, e]) => a + (e - s), 0);
    const outLen = Math.max(1, Math.floor(totalSec * sr));
    const numCh = mono ? 1 : Math.min(2, audioBuf.numberOfChannels);
    const interleaved = new Int16Array(outLen * numCh);

    const chData = [];
    for (let c = 0; c < audioBuf.numberOfChannels; c++) chData.push(audioBuf.getChannelData(c));

    let outIdx = 0;
    for (const [rStart, rEnd] of keptRanges) {
      const segFrames = Math.floor((rEnd - rStart) * sr);
      for (let i = 0; i < segFrames && outIdx < outLen; i++) {
        const tLocal = outIdx / sr;
        let env = gain;
        if (fadeIn > 0 && tLocal < fadeIn) env *= tLocal / fadeIn;
        if (fadeOut > 0 && tLocal > totalSec - fadeOut) env *= Math.max(0, (totalSec - tLocal) / fadeOut);

        const srcPos = Math.min(audioBuf.length - 1, Math.floor((rStart + i / sr) * origSr));
        for (let c = 0; c < numCh; c++) {
          let sample;
          if (mono && chData.length > 1) {
            sample = (chData[0][srcPos] + chData[1][srcPos]) * 0.5;
          } else {
            sample = chData[Math.min(c, chData.length - 1)][srcPos];
          }
          sample = Math.max(-1, Math.min(1, sample * env));
          interleaved[outIdx * numCh + c] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        outIdx++;
      }
    }

    const buf = new ArrayBuffer(44 + interleaved.byteLength);
    const v = new DataView(buf);
    const ws = (off, str) => { for (let i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); };
    ws(0, 'RIFF');
    v.setUint32(4, 36 + interleaved.byteLength, true);
    ws(8, 'WAVE');
    ws(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, numCh, true);
    v.setUint32(24, sr, true);
    v.setUint32(28, sr * numCh * 2, true);
    v.setUint16(32, numCh * 2, true);
    v.setUint16(34, 16, true);
    ws(36, 'data');
    v.setUint32(40, interleaved.byteLength, true);
    new Int16Array(buf, 44).set(interleaved);
    return new Blob([buf], { type: 'audio/wav' });
  }

  function drawWaveform(buf) {
    const c = document.getElementById('aud-wave');
    if (!c || !buf) return;
    const ctx = c.getContext('2d');
    const w = c.width = c.clientWidth * 2;
    const h = c.height = 184;
    ctx.clearRect(0, 0, w, h);
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / w));
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--info').trim() || '#38BDF8';
    for (let i = 0; i < w; i++) {
      let min = 1, max = -1;
      for (let j = 0; j < step; j++) {
        const val = data[i * step + j] || 0;
        if (val < min) min = val;
        if (val > max) max = val;
      }
      const barH = Math.max(2, (max - min) * (h * 0.45));
      ctx.fillRect(i, (h - barH) / 2, 1.5, barH);
    }
  }

  function updateEstSize() {
    const estEl = document.getElementById('aud-est-size');
    if (!estEl || !audioBuffer) return;
    const fmt = document.getElementById('aud-fmt')?.value || 'wav';
    const sr = parseInt(document.getElementById('aud-sr')?.value || String(audioBuffer.sampleRate), 10);
    const mono = document.getElementById('aud-ch')?.value === 'mono';
    const kbps = parseInt(document.getElementById('aud-kbps')?.value || '96', 10);
    const dur = Math.max(0.5, parseFloat(document.getElementById('aud-end')?.value || audioBuffer.duration) - parseFloat(document.getElementById('aud-start')?.value || 0));
    const est = fmt === 'wav' ? dur * sr * (mono ? 1 : 2) * 2 : (dur * kbps * 1000) / 8;
    estEl.textContent = `~${window.MuxoraApp.formatBytes(est)}`;
  }

  async function loadFile(file) {
    sourceFile = file;
    if (sourceVideoUrl) { URL.revokeObjectURL(sourceVideoUrl); sourceVideoUrl = null; }
    const isVid = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
    if (isVid) {
      sourceVideoUrl = URL.createObjectURL(file);
      document.getElementById('aud-vid-extra').style.display = 'flex';
    } else {
      document.getElementById('aud-vid-extra').style.display = 'none';
    }

    const actx = new (window.AudioContext || window.webkitAudioContext)();
    try {
      const ab = await file.arrayBuffer();
      audioBuffer = await actx.decodeAudioData(ab);
      document.getElementById('aud-info').textContent = `${file.name} (${audioBuffer.duration.toFixed(1)}s · ${audioBuffer.sampleRate} Hz)`;
      document.getElementById('aud-start').value = '0';
      document.getElementById('aud-end').value = audioBuffer.duration.toFixed(1);
      document.getElementById('aud-cut-start').value = (audioBuffer.duration * 0.35).toFixed(1);
      document.getElementById('aud-cut-end').value = (audioBuffer.duration * 0.55).toFixed(1);
      document.getElementById('aud-export-btn').disabled = false;
      document.getElementById('aud-a2v-btn').disabled = false;
      drawWaveform(audioBuffer);
      updateEstSize();
    } catch (err) {
      window.MuxoraApp.toast('Could not decode audio track.');
    } finally {
      actx.close();
    }
  }

  async function extractFrameFromSourceVideo() {
    if (!sourceVideoUrl) return null;
    const v = document.createElement('video');
    v.src = sourceVideoUrl;
    v.muted = true;
    await new Promise((res) => { v.onloadeddata = res; });
    v.currentTime = Math.min(1, v.duration / 2 || 0);
    await new Promise((res) => { v.onseeked = res; });
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 1280;
    c.height = v.videoHeight || 720;
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob(res, 'image/png'));
  }

  async function exportAudio() {
    if (!audioBuffer) return;
    const gain = parseInt(document.getElementById('aud-gain')?.value || '100', 10) / 100;
    const fadeIn = parseFloat(document.getElementById('aud-fade-in')?.value || '0');
    const fadeOut = parseFloat(document.getElementById('aud-fade-out')?.value || '0');
    const sr = parseInt(document.getElementById('aud-sr')?.value || '44100', 10);
    const mono = document.getElementById('aud-ch')?.value === 'mono';
    const start = parseFloat(document.getElementById('aud-start')?.value || '0');
    const end = parseFloat(document.getElementById('aud-end')?.value || String(audioBuffer.duration));
    const cutOn = document.getElementById('aud-cut-on')?.checked || false;
    const cutS = parseFloat(document.getElementById('aud-cut-start')?.value || '0');
    const cutE = parseFloat(document.getElementById('aud-cut-end')?.value || '0');
    const fmt = document.getElementById('aud-fmt')?.value || 'wav';

    const wavBlob = encodeWav(audioBuffer, gain, fadeIn, fadeOut, sr, mono, start, end, cutOn, cutS, cutE);
    const base = (sourceFile?.name || 'muxora-audio').replace(/\.[^.]+$/, '');

    if (fmt === 'wav') {
      window.MuxoraResults.show([{ name: `${base}.wav`, blob: wavBlob, origSize: sourceFile?.size || wavBlob.size, format: 'WAV', sourceView: 'audio' }]);
      return;
    }

    // Re-encode via MediaRecorder into WebM/OGG Opus
    const kbps = parseInt(document.getElementById('aud-kbps')?.value || '96', 10);
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/ogg;codecs=opus';
    const url = URL.createObjectURL(wavBlob);
    const el = new Audio(url);
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const src = actx.createMediaElementSource(el);
    const dest = actx.createMediaStreamDestination();
    src.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: kbps * 1000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start();
    await el.play();
    await new Promise((r) => { el.onended = r; });
    rec.stop();
    await done;
    URL.revokeObjectURL(url);
    actx.close().catch(() => {});
    const ext = mime.includes('ogg') ? 'ogg' : 'webm';
    window.MuxoraResults.show([{
      name: `${base}.${ext}`,
      blob: new Blob(chunks, { type: mime }),
      origSize: sourceFile?.size || wavBlob.size,
      format: 'OPUS',
      sourceView: 'audio'
    }]);
  }

  async function exportAudioToVideo() {
    if (!audioBuffer) return;
    const gain = parseInt(document.getElementById('aud-gain')?.value || '100', 10) / 100;
    const start = parseFloat(document.getElementById('aud-start')?.value || '0');
    const end = parseFloat(document.getElementById('aud-end')?.value || String(audioBuffer.duration));
    const wavBlob = encodeWav(audioBuffer, gain, 0, 0, audioBuffer.sampleRate, false, start, end);

    const w = Math.max(320, parseInt(document.getElementById('aud-a2v-w')?.value || '1280', 10));
    const h = Math.max(240, parseInt(document.getElementById('aud-a2v-h')?.value || '720', 10));
    const bgColor = document.getElementById('aud-a2v-color')?.value || '#09090B';

    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
    if (coverBlob) {
      const img = await window.MuxoraApp.loadImageFromBlob(coverBlob);
      const sc = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }

    const url = URL.createObjectURL(wavBlob);
    const el = new Audio(url);
    const actx = new (window.AudioContext || window.webkitAudioContext)();
    const src = actx.createMediaElementSource(el);
    const dest = actx.createMediaStreamDestination();
    src.connect(dest);

    const vStream = c.captureStream(5);
    dest.stream.getAudioTracks().forEach((tr) => vStream.addTrack(tr));
    const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm';
    const rec = new MediaRecorder(vStream, { mimeType: mime, videoBitsPerSecond: 1000000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    window.MuxoraApp.toast('Rendering static audio video...');
    rec.start();
    await el.play();
    await new Promise((r) => { el.onended = r; });
    rec.stop();
    await done;
    URL.revokeObjectURL(url);
    actx.close().catch(() => {});
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const base = (sourceFile?.name || 'muxora-audio').replace(/\.[^.]+$/, '');
    window.MuxoraResults.show([{
      name: `${base}-video.${ext}`,
      blob: new Blob(chunks, { type: mime }),
      origSize: sourceFile?.size || wavBlob.size,
      format: ext.toUpperCase(),
      sourceView: 'audio'
    }]);
  }

  /* Built-in Mic Recorder (off until explicitly clicked) */
  function drawRecWave() {
    if (!recAnalyser) return;
    const c = document.getElementById('aud-rec-wave');
    const ctx = c.getContext('2d');
    const arr = new Uint8Array(recAnalyser.frequencyBinCount);
    const loop = () => {
      if (!recAnalyser) return;
      recAnalyser.getByteTimeDomainData(arr);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const slice = c.width / arr.length;
      for (let i = 0; i < arr.length; i++) {
        const y = (arr[i] / 128) * (c.height / 2);
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * slice, y);
      }
      ctx.stroke();
      recRaf = requestAnimationFrame(loop);
    };
    loop();
  }

  async function startRec() {
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      window.MuxoraApp.toast(window.MuxoraI18n.t('aud.micError'));
      return;
    }
    recCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = recCtx.createMediaStreamSource(recStream);
    recAnalyser = recCtx.createAnalyser();
    recAnalyser.fftSize = 512;
    src.connect(recAnalyser);
    drawRecWave();

    recChunks = [];
    recSeconds = 0;
    mediaRec = new MediaRecorder(recStream);
    mediaRec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
    mediaRec.onstop = () => {
      recBlob = new Blob(recChunks, { type: mediaRec.mimeType || 'audio/webm' });
      document.getElementById('aud-rec-use').disabled = false;
      document.getElementById('aud-rec-dl').disabled = false;
      recStream?.getTracks().forEach((tr) => tr.stop());
      cancelAnimationFrame(recRaf);
      recAnalyser = null;
      recCtx?.close().catch(() => {});
      clearInterval(recTimerInt);
    };
    mediaRec.start();
    recTimerInt = setInterval(() => {
      recSeconds++;
      const m = String(Math.floor(recSeconds / 60)).padStart(2, '0');
      const s = String(recSeconds % 60).padStart(2, '0');
      document.getElementById('aud-rec-timer').textContent = `${m}:${s}`;
    }, 1000);
    document.getElementById('aud-rec-start').disabled = true;
    document.getElementById('aud-rec-pause').disabled = false;
    document.getElementById('aud-rec-stop').disabled = false;
  }

  window.MuxoraAudio = {
    openFile: loadFile,
    encodeWav,
    init() {
      const inEl = document.getElementById('aud-input');
      const coverIn = document.getElementById('aud-cover-input');
      document.getElementById('aud-select-btn')?.addEventListener('click', () => inEl?.click());
      inEl?.addEventListener('change', (e) => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; });
      coverIn?.addEventListener('change', (e) => {
        if (e.target.files[0]) {
          coverBlob = e.target.files[0];
          if (coverUrl) URL.revokeObjectURL(coverUrl);
          coverUrl = URL.createObjectURL(coverBlob);
          document.getElementById('aud-cover-save').disabled = false;
          window.MuxoraApp.toast(coverBlob.name);
        }
      });

      document.getElementById('aud-use-frame')?.addEventListener('click', async () => {
        const b = await extractFrameFromSourceVideo();
        if (b) { coverBlob = b; document.getElementById('aud-cover-save').disabled = false; window.MuxoraApp.toast('Frame loaded as cover.'); }
      });
      document.getElementById('aud-extract-frame')?.addEventListener('click', async () => {
        const b = await extractFrameFromSourceVideo();
        if (b) window.MuxoraResults.show([{ name: 'video-frame.png', blob: b, origSize: sourceFile?.size || b.size, format: 'PNG', sourceView: 'audio' }]);
      });
      document.getElementById('aud-cover-save')?.addEventListener('click', () => {
        if (coverBlob) window.MuxoraApp.downloadBlob(coverBlob, 'audio-cover.png');
      });

      ['aud-fmt', 'aud-sr', 'aud-ch', 'aud-kbps', 'aud-start', 'aud-end'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', updateEstSize);
      });
      document.getElementById('aud-gain')?.addEventListener('input', (e) => {
        document.getElementById('aud-gain-val').textContent = `${e.target.value}%`;
      });

      document.getElementById('aud-export-btn')?.addEventListener('click', exportAudio);
      document.getElementById('aud-a2v-btn')?.addEventListener('click', exportAudioToVideo);

      // Recorder bindings
      document.getElementById('aud-rec-start')?.addEventListener('click', startRec);
      document.getElementById('aud-rec-pause')?.addEventListener('click', () => {
        if (!mediaRec) return;
        if (mediaRec.state === 'recording') { mediaRec.pause(); document.getElementById('aud-rec-pause').textContent = window.MuxoraI18n.t('aud.recResume'); }
        else if (mediaRec.state === 'paused') { mediaRec.resume(); document.getElementById('aud-rec-pause').textContent = window.MuxoraI18n.t('aud.recPause'); }
      });
      document.getElementById('aud-rec-stop')?.addEventListener('click', () => {
        if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop();
        document.getElementById('aud-rec-start').disabled = false;
        document.getElementById('aud-rec-pause').disabled = true;
        document.getElementById('aud-rec-stop').disabled = true;
      });
      document.getElementById('aud-rec-dl')?.addEventListener('click', () => {
        if (recBlob) window.MuxoraApp.downloadBlob(recBlob, `muxora-recording-${Date.now()}.webm`);
      });
      document.getElementById('aud-rec-use')?.addEventListener('click', () => {
        if (recBlob) loadFile(new File([recBlob], `recording-${Date.now()}.webm`, { type: recBlob.type }));
      });
    }
  };
})();
