(function () {
  const FILLERS = new Set([
    'muito', 'bem', 'super', 'extremamente', 'realmente', 'basicamente', 'meio', 'tipo', 'por favor',
    'very', 'really', 'extremely', 'basically', 'just', 'please', 'muy', 'bien', 'realmente'
  ]);

  function compressPrompt(raw) {
    const cleanedRaw = raw.replace(/\s+/g, ' ').trim();
    if (!cleanedRaw) return { out: '', before: 0, after: 0, pct: 0 };

    // Split by comma/semicolon/period to deduplicate repeated clauses
    const parts = cleanedRaw
      .split(/[,;|\n]+/)
      .map((s) => s.trim().replace(/^\.+|\.+$/g, ''))
      .filter(Boolean);

    const seen = new Set();
    const outParts = [];

    for (const part of parts) {
      // Remove duplicate adjacent words inside each clause
      const words = part.split(/\s+/);
      const dedupWords = [];
      for (let i = 0; i < words.length; i++) {
        const wLow = words[i].toLowerCase().replace(/[^a-z0-9áàãâéêíóôõúç]/gi, '');
        if (!wLow) continue;
        if (FILLERS.has(wLow) && words.length > 3) continue;
        if (dedupWords.length && dedupWords[dedupWords.length - 1].toLowerCase() === words[i].toLowerCase()) continue;
        dedupWords.push(words[i]);
      }
      const phrase = dedupWords.join(' ').trim();
      const key = phrase.toLowerCase();
      if (phrase && !seen.has(key)) {
        seen.add(key);
        outParts.push(phrase);
      }
    }

    const out = outParts.join(', ');
    const pct = Math.max(0, Math.round((1 - out.length / cleanedRaw.length) * 100));
    return { out, before: cleanedRaw.length, after: out.length, pct };
  }

  function answerOffline(msg) {
    const q = msg.toLowerCase();
    if (q.includes('mp3')) return 'Offline browsers do not include built-in MP3 encoders. Use Opus (WebM/OGG) for smaller files or WAV for lossless audio.';
    if (q.includes('avif') || q.includes('webp')) return 'Image Studio supports AVIF (with automatic WebP fallback), WebP, PNG, JPG, GIF89a, Exact SVG, and Geometric Vector SVG.';
    if (q.includes('apk')) return 'APK files are ZIP-based containers you can inspect in Files & ZIP. Building an installable Android APK requires manifest compilation and keystore signing outside the browser.';
    if (q.includes('rar') || q.includes('iso')) return 'RAR and ISO formats require large optional WebAssembly decoders. Muxora runs native ZIP and GZIP offline out of the box.';
    if (q.includes('zip')) return 'Use Files & ZIP to inspect only the first level of any .zip archive, drill into nested sub-ZIPs with Back history, or create new ZIP files.';
    if (q.includes('html') || q.includes('css') || q.includes('js') || q.includes('bundle')) return 'Open Code & Bundle to merge HTML, CSS, JS, and images into a single standalone HTML file, or export SVG/Image as a JS module.';
    if (q.includes('exif')) return 'Every raster image exported via Canvas in Muxora automatically strips EXIF metadata (GPS coordinates, camera model, timestamps).';
    if (q.includes(',')) {
      const res = compressPrompt(msg);
      return `Optimized prompt (${res.pct}% shorter): ${res.out}`;
    }
    return 'I am the offline helper. Ask about formats (AVIF, WAV, Opus, GIF, ZIP, APK, PDF, bundle) or paste a comma-separated prompt to compress it.';
  }

  function detectHardware() {
    const threadsEl = document.getElementById('ai-hw-threads');
    const memEl = document.getElementById('ai-hw-mem');
    const gpuEl = document.getElementById('ai-hw-gpu');
    if (threadsEl) threadsEl.textContent = navigator.hardwareConcurrency || '—';
    if (memEl) memEl.textContent = navigator.deviceMemory ? `~${navigator.deviceMemory} GB` : 'N/A';
    if (gpuEl) gpuEl.textContent = navigator.gpu ? 'Available' : 'Unavailable (CPU/Wasm)';
  }

  function appendChat(text, isUser) {
    const log = document.getElementById('ai-chat-log');
    if (!log) return;
    const div = document.createElement('div');
    div.className = `chat-msg ${isUser ? 'is-user' : 'is-bot'}`;
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  window.MuxoraAI = {
    compressPrompt,
    init() {
      detectHardware();
      document.getElementById('ai-cut-btn')?.addEventListener('click', () => {
        const raw = document.getElementById('ai-prompt-in')?.value || '';
        const res = compressPrompt(raw);
        document.getElementById('ai-prompt-out').value = res.out;
        document.getElementById('ai-prompt-stats').textContent = `${res.before} → ${res.after} chars (-${res.pct}%)`;
      });
      document.getElementById('ai-copy-btn')?.addEventListener('click', () => {
        const txt = document.getElementById('ai-prompt-out')?.value || '';
        if (!txt) return;
        navigator.clipboard?.writeText(txt).then(() => window.MuxoraApp.toast(window.MuxoraI18n.t('common.copied')));
      });
      document.getElementById('ai-budget')?.addEventListener('input', (e) => {
        document.getElementById('ai-budget-val').textContent = `${e.target.value}%`;
      });

      const sendChat = () => {
        const input = document.getElementById('ai-chat-in');
        const txt = (input?.value || '').trim();
        if (!txt) return;
        appendChat(txt, true);
        input.value = '';
        setTimeout(() => appendChat(answerOffline(txt), false), 140);
      };
      document.getElementById('ai-chat-send')?.addEventListener('click', sendChat);
      document.getElementById('ai-chat-in')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') sendChat();
      });
    }
  };
})();
