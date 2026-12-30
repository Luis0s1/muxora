(function () {
  /* Pure-JS GIF89a Encoder with 6x6x6 web-safe/uniform quantization + LZW compression */
  function buildGlobalPalette() {
    const palette = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          palette[idx++] = Math.round((r * 255) / 5);
          palette[idx++] = Math.round((g * 255) / 5);
          palette[idx++] = Math.round((b * 255) / 5);
        }
      }
    }
    // 40 gray steps filling up to 256
    for (let i = 0; i < 40; i++) {
      const v = Math.round((i * 255) / 39);
      palette[idx++] = v;
      palette[idx++] = v;
      palette[idx++] = v;
    }
    return palette;
  }

  function quantizeFrame(rgba, width, height) {
    const count = width * height;
    const out = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const o = i * 4;
      const a = rgba[o + 3];
      if (a < 16) {
        out[i] = 0;
        continue;
      }
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      // Check near grayscale
      if (Math.abs(r - g) < 8 && Math.abs(g - b) < 8) {
        out[i] = 216 + Math.min(39, Math.round((r * 39) / 255));
      } else {
        const ri = Math.round((r * 5) / 255);
        const gi = Math.round((g * 5) / 255);
        const bi = Math.round((b * 5) / 255);
        out[i] = ri * 36 + gi * 6 + bi;
      }
    }
    return out;
  }

  function lzwEncode(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = endCode + 1;
    let maxCode = 1 << codeSize;
    let dict = new Map();

    const bytes = [];
    let curByte = 0;
    let curBits = 0;

    function writeBits(code, size) {
      curByte |= code << curBits;
      curBits += size;
      while (curBits >= 8) {
        bytes.push(curByte & 0xff);
        curByte >>= 8;
        curBits -= 8;
      }
    }

    function resetDict() {
      dict = new Map();
      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
      maxCode = 1 << codeSize;
    }

    writeBits(clearCode, codeSize);
    if (indices.length > 0) {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          writeBits(prefix, codeSize);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > maxCode && codeSize < 12) {
              codeSize++;
              maxCode = 1 << codeSize;
            }
          } else {
            writeBits(clearCode, codeSize);
            resetDict();
          }
          prefix = k;
        }
      }
      writeBits(prefix, codeSize);
    }
    writeBits(endCode, codeSize);
    if (curBits > 0) bytes.push(curByte & 0xff);
    return bytes;
  }

  function writeU16(arr, val) {
    arr.push(val & 0xff, (val >> 8) & 0xff);
  }

  function encodeGif(frames, width, height, delayCs = 10, loop = 0) {
    const out = [];
    // Header GIF89a
    [0x47, 0x49, 0x46, 0x38, 0x39, 0x61].forEach((b) => out.push(b));
    writeU16(out, width);
    writeU16(out, height);
    // Global Color Table Flag (1), Color Res (7), Sort (0), Size (7 -> 256 colors)
    out.push(0xf7, 0x00, 0x00);

    const palette = buildGlobalPalette();
    for (let i = 0; i < palette.length; i++) out.push(palette[i]);

    // NETSCAPE2.0 application extension for looping animation
    if (frames.length > 1) {
      out.push(0x21, 0xff, 0x0b);
      'NETSCAPE2.0'.split('').forEach((ch) => out.push(ch.charCodeAt(0)));
      out.push(0x03, 0x01);
      writeU16(out, loop);
      out.push(0x00);
    }

    const minCodeSize = 8;
    for (let f = 0; f < frames.length; f++) {
      const frame = frames[f];
      const d = frame.delayCs != null ? frame.delayCs : delayCs;
      // Graphic Control Extension
      out.push(0x21, 0xf9, 0x04, 0x04);
      writeU16(out, Math.max(2, Math.round(d)));
      out.push(0x00, 0x00);

      // Image Descriptor
      out.push(0x2c);
      writeU16(out, 0);
      writeU16(out, 0);
      writeU16(out, width);
      writeU16(out, height);
      out.push(0x00);

      // Image Data (LZW)
      out.push(minCodeSize);
      const indices = quantizeFrame(frame.rgba, width, height);
      const lzw = lzwEncode(indices, minCodeSize);
      let pos = 0;
      while (pos < lzw.length) {
        const chunk = Math.min(255, lzw.length - pos);
        out.push(chunk);
        for (let i = 0; i < chunk; i++) out.push(lzw[pos + i]);
        pos += chunk;
      }
      out.push(0x00);
    }

    out.push(0x3b); // Trailer
    return new Blob([new Uint8Array(out)], { type: 'image/gif' });
  }

  window.MuxoraGif = {
    encodeSingleCanvas(canvas) {
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return encodeGif([{ rgba: data, delayCs: 10 }], canvas.width, canvas.height, 10, 0);
    },
    encodeFrames(frames, width, height, fps = 8) {
      const delayCs = Math.max(2, Math.round(100 / Math.max(1, fps)));
      return encodeGif(frames, width, height, delayCs, 0);
    }
  };
})();
