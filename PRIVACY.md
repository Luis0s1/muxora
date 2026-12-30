# Privacy Policy — Muxora

Muxora runs strictly on your device. No file, image, video, audio clip, PDF, ZIP archive, or microphone recording is ever sent to external servers.

## 1. 100% Local Processing
All media conversion, compression, cropping, upscaling, trimming, audio mixing, GIF encoding, ZIP inspection/creation, PDF extraction, and code bundling execute inside the browser using native APIs (`Canvas`, `Web Audio`, `MediaRecorder`, `CompressionStream` / `DecompressionStream`, and `IndexedDB`).

## 2. Automatic EXIF Removal
When raster images (JPG, WebP, AVIF, PNG, GIF) are re-encoded via Canvas, hidden metadata such as GPS coordinates, camera model, and capture dates are stripped automatically.

## 3. Microphone & External URLs
- Microphone access is off by default and requested only when you click **Start Recording** in the Audio module.
- Direct URL imports (`fetch()`) contact only the link you explicitly paste and remain blocked by standard browser CORS policies on protected domains.

## 4. Offline Cache & Single-Language Storage
The Service Worker caches the app shell plus **only your active language pack** (`pt`, `en`, or `es`). Switching languages removes the previous language JSON from cache automatically.

## 5. Temporary History & Local Storage
- `localStorage` stores only your theme preference, active language code, and cached `@luis0s1` ecosystem JSON for offline viewing.
- Processed file history lives strictly in RAM and clears automatically when the tab closes.
- Files shared via Android Web Share Target are temporarily staged in local `IndexedDB` only to load them on launch, then deleted immediately.

## 6. Zero Tracking
No third-party analytics, ads, tracking cookies, or external CDN scripts.
