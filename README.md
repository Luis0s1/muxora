<div align="left">
  <img src="./assets/logo-badge.svg" alt="Muxora Logo" width="52" height="52" />
  <h1>Muxora</h1>
  <p><strong>Fast, private, offline-capable Progressive Web App to compress, convert, crop, trim, record, and edit images, videos, and audio 100% locally in your browser.</strong></p>
</div>

<p>
  <img src="https://img.shields.io/badge/processing-100%25_local-0D9488?style=flat-square" alt="100% Local" />
  <img src="https://img.shields.io/badge/PWA-installable_%26_offline-18181B?style=flat-square" alt="Installable PWA" />
  <img src="https://img.shields.io/badge/languages-PT_%7C_EN_%7C_ES-27272A?style=flat-square" alt="PT EN ES" />
  <img src="https://img.shields.io/badge/license-MIT-3F3F46?style=flat-square" alt="MIT License" />
</p>

Muxora runs entirely client-side using native browser APIs with zero external CDN dependencies and zero file uploads. It works offline after the first visit, automatically strips EXIF metadata from exported photos, ships fixed-size PNG icons required by **Samsung Internet**, supports **App Shortcuts** and **Web Share Target**, includes an **Open Graph** preview card for messaging apps, and caches only the active language pack (`pt`, `en`, or `es`).

---

## Features

### Image Studio (`js/image.js`)
- **Single or batch processing:** upload one or multiple images at once and export individually or as a single `.zip` archive.
- **Consistent item cards:** thumbnail, filename (middle-truncated on narrow screens), current dimensions, detected format (`FROM -> TO`), file size, and a **3-dot menu** (View / Open in new window, Share via Web Share API when available, Crop/Edit, and Remove) on both inputs and outputs.
- **Supported formats:** **AVIF** (with automatic WebP fallback when native browser encoding is unavailable), **WebP**, **PNG**, **JPG**, **GIF** (real offline LZW GIF89a encoder), **Exact SVG**, and **Geometric Vector SVG** with adjustable block detail.
- **Interactive editor & cropper:** drag handles to crop, aspect ratio presets (`Free`, `1:1`, `4:3`, `16:9`, `9:16`, `4:5`), resize by **Exact X x Y px** or **Single max side px**, and toggle **Keep aspect ratio vs. Stretch**.
- **Upscaler (2x, 3x, 4x):** enlarges images with a configurable sharpening slider.
- **Privacy & comparison:** automatic **EXIF metadata stripping** on raster exports and an interactive **Before / After** slider comparator.

### Video Editor (`js/video.js`)
- **Input formats:** MP4, WebM, MOV, and other browser-playable video formats.
- **Visual timeline & trimming:** set start/end bounds and apply a **Central Cut** to remove a middle segment with real-time removed and final duration readouts.
- **Audio track controls:** keep original sound, **mute (export video without audio)**, or **replace/add an external audio file** with volume control.
- **Flexible exports:** **WebM / MP4** (auto-detects native browser `MediaRecorder` support), **extract audio only** (WAV or Opus), **export frame / photo** at the current timestamp (PNG, JPG, or WebP), and **animated GIF** (pure-JS GIF89a encoder).
- **Resize & compress:** output `Original`, `Single max px`, or `Exact X x Y px` (keep ratio or stretch) plus bitrate/quality control and cancelable progress indicator.

### Audio Studio (`js/audio.js`)
- **Integrated microphone recorder:** live waveform/level visualizer, pause/resume, elapsed timer, direct download, and one-click send to the editor/converter.
- **Audio & video input support:** load audio files or videos directly to **extract the soundtrack** and **export a still frame** inside the Audio module.
- **Waveform editor & compression:** start/end trim, **Central Cut**, **Volume / Gain**, basic **Fade In / Fade Out**, sample rate selection, **Mono / Stereo** toggle, and bitrate compression with estimated output size.
- **Audio to Static Video:** solid black/custom background color or custom uploaded image (or reused video frame), exportable cover image, and custom video dimensions.
- **Export formats:** **WAV** (16-bit PCM, universal lossless) and **WebM/OGG Opus** (high-efficiency compression). *Note: browsers do not ship native offline MP3 encoders without external libraries; Opus provides smaller files than MP3 while WAV remains universally compatible.*

### PWA, Languages & Interface
- **Fixed-size icons (Samsung Internet ready):** PNG icons at `144x144`, `192x192`, `512x512`, `maskable` variants, `180x180` Apple touch icon, `favicon.ico`, and adaptive SVG marks (`currentColor`).
- **App Shortcuts:** long-press the installed app icon to open **Image**, **Video**, or **Audio** directly.
- **Web Share Target:** share images, videos, or audio from other apps into Muxora (`sw.js` intercepts `POST ./share-target` and hands files over via local `IndexedDB`).
- **Single-language offline cache (`i18n/`):** automatically detects Portuguese, Spanish, or English (with manual switcher). Only the active language JSON stays cached offline; switching languages deletes the previous language file automatically.
- **Clean, adaptive UI:** zero emojis, zero purple palette, light/dark mode matching system preferences plus a manual header toggle, top-left Back button inside every tool, categorized bottom navigation (**Home**, **Image**, **Video**, **Audio**, **Menu**), Privacy Policy view, and temporary in-memory session history.

---

## Project Structure

```text
muxora/
├── index.html          # Main shell, Open Graph metadata, modals & navigation
├── manifest.json       # PWA manifest (fixed PNG icons, shortcuts, share_target)
├── sw.js               # Service Worker (shell cache, 1-lang i18n cache, share POST)
├── css/
│   └── style.css       # Light/Dark token-based CSS (zero external CDN)
├── js/
│   ├── i18n.js         # Language auto-detect & single-language JSON loader
│   ├── gif-encoder.js  # Pure-JS offline GIF89a encoder
│   ├── app.js          # Theme, navigation, session history, ZIP export & modals
│   ├── image.js        # Image queue, cropper, resize, SVG, upscale & comparator
│   ├── video.js        # Video timeline, trim, central cut, mute, extract & GIF
│   └── audio.js        # Recorder, waveform editor, compression & audio-to-video
├── i18n/
│   ├── pt.json         # Portuguese
│   ├── en.json         # English
│   └── es.json         # Spanish
├── assets/
│   ├── logo.svg        # Adaptive monochrome currentColor SVG logo
│   ├── logo-badge.svg  # Dark badge SVG icon
│   ├── logo-light.svg  # Light badge SVG icon
│   ├── og-preview.png  # 1200x630 Open Graph preview card (< 300 KB)
│   ├── favicon.ico     # Multi-size ICO fallback
│   └── icons/          # Fixed PNG sizes (144, 180, 192, 512, maskable, shortcuts)
├── robots.txt
├── sitemap.xml
├── llms.txt
├── PRIVACY.md
├── LICENSE
└── README.md
```

---

## Deploy on GitHub Pages

1. Create a public GitHub repository (for example, `muxora`).
2. Extract the project archive and push the contents of `muxora/` to the repository root (`index.html` must sit at the root).
3. Open **Settings -> Pages -> Build and deployment**, select **Deploy from a branch**, pick `main` and `/ (root)`, then save.
4. Update the absolute HTTPS URLs in `index.html` (`og:url`, `og:image`), `robots.txt`, `sitemap.xml`, and `llms.txt` to match your actual GitHub username and repository name so WhatsApp, Telegram, and social previews render the image card properly.

---

## Run Locally

Service Workers and `fetch('./i18n/...')` require HTTP/HTTPS instead of opening `index.html` via `file://`:

```bash
cd muxora
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

---

## Browser Limitations & Privacy

- **Video encoding:** export runs locally in real time via `Canvas` and `MediaRecorder`. MP4 export is enabled automatically only where the browser supports it natively; otherwise WebM is used.
- **No servers, no tracking:** all media processing happens on-device. Only theme/language preferences are stored in `localStorage`, and session history clears automatically when the tab closes. See [PRIVACY.md](./PRIVACY.md) for details.

---

## License

MIT — see [LICENSE](./LICENSE).
