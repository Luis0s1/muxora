<div align="left">
  <img src="./assets/imagens/logo.svg" alt="Muxora Logo" width="52" height="52" />
  <h1>Muxora</h1>
  <p><strong>Universal, offline-capable Progressive Web App to convert, compress, crop, trim, record, unzip, and bundle files 100% locally in your browser.</strong></p>
</div>

<p>
  <img src="https://img.shields.io/badge/processing-100%25_local-10B981?style=flat-square" alt="100% Local" />
  <img src="https://img.shields.io/badge/design-forge--ui--md-17171D?style=flat-square" alt="forge-ui-md" />
  <img src="https://img.shields.io/badge/PWA-installable_%26_offline-38BDF8?style=flat-square" alt="PWA" />
  <img src="https://img.shields.io/badge/languages-PT_%7C_EN_%7C_ES-27272A?style=flat-square" alt="Languages" />
  <img src="https://img.shields.io/badge/license-MIT-3F3F46?style=flat-square" alt="MIT License" />
</p>

Muxora follows the **forge-ui-md** 60-30-10 Obsidian Minimal design system (`#09090B` / `#111115` base, `#17171D` surfaces, `#10B981` emerald & `#38BDF8` technical blue focal accents, zero emojis, zero purple gradients) with full Light/Dark theme switching, zero external CDN dependencies, and single-language offline caching.

---

## Features

### Image Studio (`js/image.js`)
- Single or batch file queue with thumbnails, middle-truncated filenames, dimensions, detected format (`FROM -> TO`), file size, and **3-dot menu** (View / New window, Share, Crop/Edit, Remove) on both inputs and outputs.
- Formats: **AVIF** (automatic WebP fallback when native encoding is unavailable), **WebP**, **PNG**, **JPG**, **GIF** (pure-JS LZW GIF89a encoder), **Exact SVG**, **Geometric Vector SVG** (adjustable detail), and **JS module export**.
- Interactive **Crop & Resize Editor**: drag frame/handles, aspect presets (`Free`, `1:1`, `4:3`, `16:9`, `9:16`, `4:5`), `Original` / `Single max px` / `Exact X x Y px`, **Keep aspect ratio vs. Stretch** toggle, and color background eraser.
- **Upscaler (2x, 3x, 4x)** with convolution sharpening slider.
- **Automatic EXIF stripping** on raster exports and interactive **Before / After** comparison slider.

### Video Editor (`js/video.js`)
- Supports MP4, WebM, MOV, GIF/Image-to-Video, and PDF slideshow video (`PDF -> MP4/WebM`).
- Visual timeline with playhead, start/end trim, and **Central Cut** (remove middle segment with live removed/final duration readouts).
- Audio track options: keep original, **Mute (export video without sound)**, or **Replace/Add external audio** with volume control and playback sync.
- Export modes: **WebM / MP4** (auto-detects native browser `MediaRecorder` support), **Extract audio only** (`WAV` or `Opus`), **Extract frame/photo** (`PNG`, `JPG`, `WebP`), and **Animated GIF** (real GIF89a encoder).
- Resize (`Original`, `Single max px`, `Exact X x Y px` with Keep Ratio/Stretch), bitrate control, and cancelable progress indicator.

### Audio Studio (`js/audio.js`)
- Built-in **microphone recorder** with live canvas waveform, pause/resume, timer, download, and one-click send to editor.
- Accepts both **audio files and videos** (extract soundtrack and still frame inside the Audio module).
- Waveform preview, trim, **Central Cut**, **Volume / Gain (0-200%)**, **Fade In / Fade Out**, sample rate (`16-48 kHz`), **Mono/Stereo**, and Opus bitrate compression with estimated size.
- **Audio to Static Video**: solid black/custom color or uploaded image (plus option to reuse loaded video frame), exportable cover image, and custom `W x H` resolution.
- Formats: **WAV (16-bit PCM)** and **WebM/OGG Opus**. *(Offline browsers do not ship native MP3 encoders; Opus offers higher compression than MP3 while WAV remains lossless.)*

### Archive, PDF & Code Bundler (`js/archive-engine.js`, `js/pdf-tools.js`, `js/bundler.js`)
- **First-level ZIP extractor** using native `DecompressionStream('deflate-raw')` (with STORE support) and a **navigation Back stack** for nested sub-ZIP archives.
- **ZIP compressor** (pure-JS builder supporting Store and Deflate-raw).
- **Transparent format notices:** `.apk` files (ZIP-based) can be inspected, while signed installable Android APK builds require full Android manifest compilation and keystore signing. `.rar` and `.iso` require optional heavy external WebAssembly decoders not bundled by default.
- **GZIP** decompression via native `DecompressionStream('gzip')`.
- **PDF Tools:** extract embedded JPEG images and raw text strings from local PDFs, build real multi-page **Images -> PDF**, and send extracted slides to **PDF -> MP4/WebM**.
- **Code Bundler:** merge `HTML` + `CSS` + `JS` (+ local assets) into a single standalone `.html` file, or convert any `Image` / `SVG` into a reusable `.js` module.

### Completed Screen, Batch ZIP & Help (`js/results-view.js`)
- Processing routes cleanly to the **Completed** screen with per-file Download + 3-dot menu (Share, Edit/Convert again, Preview, Open in new window, Remove).
- **Download All** downloads directly when 1 file is present, or bundles multiple files into a single `.zip` archive (with individual download fallback).
- Visual **ZIP Extraction Help** guide with clean inline SVG step cards for Android, iOS, and Desktop.

### Secondary Local AI Hub (`js/local-ai.js`)
- **Offline Prompt Cutter / Compressor:** strips duplicate phrases, repeated tags, filler words, and excess punctuation with real-time savings metrics.
- **Prompt Builder:** structured templates for image, video, and code prompts.
- **Hardware Profiler & Model Manager:** inspects CPU threads, memory, and WebGPU availability with a local resource budget slider and opt-in offline model documentation (zero automatic downloads).

### PWA, Languages & Ecosystem
- Animated SVG splash screen on launch (draws `M` logo + caches app shell silently in background; respects `prefers-reduced-motion`).
- Slide-out top-right menu (`☰`) navigation with top-left Back button inside every tool and zero bottom bar clutter.
- Direct URL import bar for CORS-enabled public media links (honest error message if blocked by CORS/DRM).
- Single-language offline caching (`pt`, `en`, `es`): only the active language JSON stays in Cache API.
- **Projects** footer button integrated with `github.com/Luis0s1/Luis0s1` (`ecosystem.json` cached automatically for offline access).

---

## Project Structure

```text
muxora/
├── index.html                  # Shell, splash, menu drawer, modals & @luis0s1 link
├── 404.html                    # Fallback page for GitHub Pages
├── manifest.json               # PWA manifest (logo-192.png, logo-512.png, shortcuts, share_target)
├── sw.js                       # Service Worker (shell cache, 1-lang i18n cache, share POST)
├── robots.txt                  # SEO rules
├── sitemap.xml                 # Sitemap
├── llms.txt                    # AI/GEO summary
├── _headers                    # Security headers & noindex on .md
├── _redirects                  # Internal route rules for Cloudflare/Pages
├── PRIVACY.md                  # Local-only privacy documentation
├── LICENSE                     # MIT
├── README.md                   # This guide
├── css/
│   ├── tokens.css              # forge-ui-md Light/Dark tokens
│   ├── layout.css              # Grid, header, splash, drawer & responsive layout
│   └── components.css          # Cards, buttons, 3-dot menus, editor & completed view
├── js/
│   ├── i18n.js                 # Auto-detect & dynamic PT/EN/ES loader
│   ├── app.js                  # Navigation stack, theme, URL import, session history & @luis0s1
│   ├── results-view.js         # Completed screen, single/ZIP download & SVG help guide
│   ├── bundler.js              # HTML+CSS+JS bundler & Image/SVG->JS converter
│   ├── gif-encoder.js          # Pure-JS offline GIF89a LZW encoder
│   ├── archive-engine.js       # First-level ZIP unzipper, nested sub-ZIP stack, ZIP/GZIP writer
│   ├── pdf-tools.js            # Local PDF extractor, Images->PDF & PDF->Video bridge
│   ├── image.js                # Image queue, cropper, resize, upscale, SVG, EXIF & compare
│   ├── video.js                # Timeline, trim, central cut, mute, audio sync, frame & GIF
│   ├── audio.js                # Recorder, waveform, gain, fade, compression & audio->video
│   └── local-ai.js             # Prompt cutter, builder, hardware profiler & model hub
├── i18n/
│   ├── pt.json                 # Portuguese
│   ├── en.json                 # English
│   └── es.json                 # Spanish
└── assets/
    └── imagens/
        ├── logo.svg            # Main M vector logo (convert to logo-192.png & logo-512.png)
        └── banner-og.png       # 1200x630 Open Graph banner (convert to banner-og.png)
```

---

## Converting Required PNG Assets (Before Publishing)

Use Muxora's own **Image Studio** (or any SVG converter) to export these three PNG files into `assets/imagens/`:
1. `logo.svg` -> `logo-192.png` (`192 x 192 px`)
2. `logo.svg` -> `logo-512.png` (`512 x 512 px`)
3. `banner-og.png` -> `banner-og.png` (`1200 x 630 px`) for WhatsApp, Discord & Telegram previews

The `manifest.json` and Open Graph `<meta>` tags already point to these exact filenames. The Service Worker caches optional PNGs gracefully so the app installs offline even before you generate them.

---

## Deploy on GitHub Pages

1. Push the contents of `muxora/` to the root of a public repository (for example, `muxora`).
2. Go to **Settings -> Pages -> Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save.
3. Update `https://luis0s1.github.io/muxora/` in `index.html`, `robots.txt`, `sitemap.xml`, and `llms.txt` if your repository name differs.

## Run Locally

```bash
cd muxora
python3 -m http.server 8000
```

Open `http://localhost:8000`.

---

## Recommended GitHub Metadata

- **Description:** `Fast, offline-first PWA to convert, compress, crop, trim, record, unzip, and bundle files 100% locally in your browser.`
- **Topics:** `pwa`, `offline-first`, `media-converter`, `image-compressor`, `video-editor`, `audio-recorder`, `svg-converter`, `gif-maker`, `zip-extractor`, `pdf-tools`, `privacy`, `local-first`, `web-audio-api`, `canvas-api`, `github-pages`

## License

MIT — see [LICENSE](./LICENSE).
