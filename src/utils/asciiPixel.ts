/**
 * Pure Browser-Native ASCII Pixel Rendering & Export Engine
 *
 * Faithful browser implementation of the exact algorithms in:
 *  - `eye.py`        : monochrome, COLS=140, BGR2GRAY -> resize -> NORM_MINMAX -> white on black
 *  - `colour_eye.py` : RGB color, COLS=110, INTER_AREA resize -> exact BGR2RGB + BGR2GRAY -> raw RGB on black
 *
 * Also includes a zero-dependency pure TypeScript Animated GIF89a encoder (LZW + 6x6x6
 * RGB web palette / grayscale ramp), PNG export, and dynamic aspect-ratio helpers.
 */

export const DEFAULT_ASCII_CHARS = ' .:-=+*#%@';

/** Upstream Courier New Bold metric ratio (CELL_H / CELL_W ≈ 11 / 6). */
export const COURIER_ADVANCE_RATIO = 0.6001;
export const COURIER_CELL_ASPECT = 11 / 6;

export const CHARSET_PRESETS: Array<{ id: string; label: string; chars: string }> = [
  { id: 'upstream', label: 'Default ( .:-=+*#%@)', chars: ' .:-=+*#%@' },
  { id: 'detailed', label: 'Detailed Ramp', chars: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$" },
  { id: 'blocks', label: 'Pixel Blocks', chars: ' ░▒▓█' },
  { id: 'minimal', label: 'Minimal', chars: ' .+*#' },
  { id: 'matrix', label: 'Binary / Code', chars: ' .01#%' },
];

export type AspectPresetId = 'original' | '16:9' | '9:16' | '1:1' | '4:3' | 'custom';

export const ASPECT_PRESETS: Array<{ id: AspectPresetId; label: string; ratio: number | null }> = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: 'custom', label: 'Custom', ratio: null },
];

export interface AsciiRenderSettings {
  mode: 'rgb' | 'mono';
  cols: number; // 24..200
  charset: string;
  fgColor: string;
  bgColor: string;
  contrast: number; // 0.5..2.5 (1.0 = exact unmodified source)
  brightness: number; // -0.5..0.5 (0.0 = exact unmodified source)
  fps: number; // 4..30
  aspectPreset: AspectPresetId;
  outputWidth: number;
  outputHeight: number;
  cellAspect: number; // glyph height / width ratio (Courier New bold ≈ 1.833)
}

export const DEFAULT_ASCII_SETTINGS: AsciiRenderSettings = {
  mode: 'rgb',
  cols: 110,
  charset: DEFAULT_ASCII_CHARS,
  fgColor: '#ffffff',
  bgColor: '#000000',
  contrast: 1.0,
  brightness: 0,
  fps: 30,
  aspectPreset: 'original',
  outputWidth: 720,
  outputHeight: 720,
  cellAspect: COURIER_CELL_ASPECT,
};

export interface AsciiGridDimensions {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  width: number;
  height: number;
}

export function computeOutputDimensions(
  srcWidth: number,
  srcHeight: number,
  settings: AsciiRenderSettings
): { width: number; height: number } {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  if (settings.aspectPreset === 'custom') {
    return {
      width: Math.max(160, Math.min(1920, Math.round(settings.outputWidth / 2) * 2)),
      height: Math.max(160, Math.min(1920, Math.round(settings.outputHeight / 2) * 2)),
    };
  }
  const preset = ASPECT_PRESETS.find((p) => p.id === settings.aspectPreset);
  const ratio = preset?.ratio || safeW / safeH;
  const maxDim = Math.max(320, Math.min(1280, settings.outputWidth || 720));
  if (ratio >= 1) {
    const w = Math.round(maxDim / 2) * 2;
    const h = Math.max(160, Math.round(w / ratio / 2) * 2);
    return { width: w, height: h };
  }
  const h = Math.round(maxDim / 2) * 2;
  const w = Math.max(160, Math.round((h * ratio) / 2) * 2);
  return { width: w, height: h };
}

/**
 * Computes exact tight cell grid with zero black padding bars, matching:
 *   ROWS = int(COLS * h / w * CELL_W / CELL_H)
 *   screen = (COLS * CELL_W, ROWS * CELL_H)
 */
export function computeAsciiGrid(
  outWidth: number,
  outHeight: number,
  colsInput: number,
  cellAspect = COURIER_CELL_ASPECT
): AsciiGridDimensions {
  const cols = Math.max(20, Math.min(200, Math.round(colsInput)));
  const safeAspect = Math.max(1.0, Math.min(2.6, cellAspect || COURIER_CELL_ASPECT));
  // Ensure each character cell is wide enough for legible bold Courier glyphs
  const rawCellW = outWidth / cols;
  const cellW = Math.max(4, rawCellW);
  const cellH = cellW * safeAspect;
  // Exact upstream formula: ROWS = int(COLS * h / w * CELL_W / CELL_H)
  const rows = Math.max(10, Math.floor((cols * (outHeight / Math.max(1, outWidth))) / safeAspect));
  const width = Math.max(2, Math.round((cols * cellW) / 2) * 2);
  const height = Math.max(2, Math.round((rows * cellH) / 2) * 2);
  return { cols, rows, cellW: width / cols, cellH: height / rows, width, height };
}

/**
 * Exact box/area-averaging resampler matching OpenCV `cv2.INTER_AREA`.
 * Preserves sharp colors without bilinear aliasing/muddying when downscaling.
 */
export function downsampleInterArea(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return out;

  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let dy = 0; dy < dstH; dy++) {
    const sy0 = dy * scaleY;
    const sy1 = (dy + 1) * scaleY;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(srcH, Math.ceil(sy1));

    for (let dx = 0; dx < dstW; dx++) {
      const sx0 = dx * scaleX;
      const sx1 = (dx + 1) * scaleX;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(srcW, Math.ceil(sx1));

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let wSum = 0;

      for (let sy = iy0; sy < iy1; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        const rowOff = sy * srcW * 4;
        for (let sx = ix0; sx < ix1; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const off = rowOff + sx * 4;
          r += srcRgba[off] * w;
          g += srcRgba[off + 1] * w;
          b += srcRgba[off + 2] * w;
          a += srcRgba[off + 3] * w;
          wSum += w;
        }
      }

      const dOff = (dy * dstW + dx) * 4;
      if (wSum > 0) {
        out[dOff] = Math.round(r / wSum);
        out[dOff + 1] = Math.round(g / wSum);
        out[dOff + 2] = Math.round(b / wSum);
        out[dOff + 3] = Math.round(a / wSum);
      } else {
        out[dOff + 3] = 255;
      }
    }
  }
  return out;
}

/**
 * Pure frame-mapping math matching `eye.py` (MINMAX mono) and `colour_eye.py` (raw RGB).
 */
export function mapPixelsToAsciiIndices(
  rgba: Uint8ClampedArray,
  count: number,
  charsetLength: number,
  mode: 'rgb' | 'mono',
  contrast = 1,
  brightness = 0
): Uint8Array {
  const out = new Uint8Array(count);
  const charsMax = Math.max(1, charsetLength - 1);
  const hasAdjust = Math.abs(contrast - 1) > 1e-4 || Math.abs(brightness) > 1e-4;
  const lum = new Float32Array(count);
  let minL = 255;
  let maxL = 0;

  for (let i = 0; i < count; i++) {
    const off = i * 4;
    // Exact OpenCV BGR->GRAY / Rec.601 luminance
    let l = Math.round(0.299 * rgba[off] + 0.587 * rgba[off + 1] + 0.114 * rgba[off + 2]);
    if (hasAdjust) {
      l = ((l / 255 - 0.5) * contrast + 0.5 + brightness) * 255;
      if (l < 0) l = 0;
      else if (l > 255) l = 255;
    }
    lum[i] = l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }

  // `eye.py` performs cv2.normalize(small, None, 0, 255, cv2.NORM_MINMAX)
  const range = mode === 'mono' && maxL - minL > 0 ? maxL - minL : 0;

  for (let i = 0; i < count; i++) {
    const v = range > 0 ? ((lum[i] - minL) / range) * 255 : lum[i];
    const idx = Math.floor((v / 255) * charsMax);
    out[i] = idx < 0 ? 0 : idx > charsMax ? charsMax : idx;
  }
  return out;
}

/**
 * Draw an image/video frame into the target canvas as crisp ASCII characters
 * matching `eye.py` (mono MINMAX) and `colour_eye.py` (INTER_AREA + exact RGB).
 */
export function renderAsciiFrame(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  targetCanvas: HTMLCanvasElement,
  sampleCanvas: HTMLCanvasElement,
  settings: AsciiRenderSettings
): AsciiGridDimensions {
  const dims = computeOutputDimensions(srcWidth, srcHeight, settings);
  const grid = computeAsciiGrid(dims.width, dims.height, settings.cols, settings.cellAspect);

  if (targetCanvas.width !== grid.width || targetCanvas.height !== grid.height) {
    targetCanvas.width = grid.width;
    targetCanvas.height = grid.height;
  }

  const tctx = targetCanvas.getContext('2d');
  if (!tctx) return grid;

  // Compute source crop ("cover") only when aspect preset differs from source
  const srcRatio = srcWidth / Math.max(1, srcHeight);
  const dstRatio = grid.width / Math.max(1, grid.height);
  let sx = 0;
  let sy = 0;
  let sw = srcWidth;
  let sh = srcHeight;
  if (settings.aspectPreset !== 'original') {
    if (srcRatio > dstRatio) {
      sw = srcHeight * dstRatio;
      sx = (srcWidth - sw) / 2;
    } else if (srcRatio < dstRatio) {
      sh = srcWidth / dstRatio;
      sy = (srcHeight - sh) / 2;
    }
  }

  // Capture source into bounded intermediate buffer (<=4x target grid for fast INTER_AREA)
  const capW = Math.max(grid.cols, Math.min(Math.round(sw), grid.cols * 4, 640));
  const capH = Math.max(grid.rows, Math.min(Math.round(sh), grid.rows * 4, 640));
  if (sampleCanvas.width !== capW || sampleCanvas.height !== capH) {
    sampleCanvas.width = capW;
    sampleCanvas.height = capH;
  }

  const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sctx) return grid;

  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.clearRect(0, 0, capW, capH);
  sctx.drawImage(source, sx, sy, sw, sh, 0, 0, capW, capH);
  const rawBuffer = sctx.getImageData(0, 0, capW, capH).data;

  // Exact OpenCV cv2.INTER_AREA box downsampling to (cols, rows)
  const imgData =
    capW === grid.cols && capH === grid.rows
      ? rawBuffer
      : downsampleInterArea(rawBuffer, capW, capH, grid.cols, grid.rows);

  const charset = settings.charset && settings.charset.length >= 2 ? settings.charset : DEFAULT_ASCII_CHARS;
  const total = grid.cols * grid.rows;
  const indices = mapPixelsToAsciiIndices(
    imgData,
    total,
    charset.length,
    settings.mode,
    settings.contrast,
    settings.brightness
  );

  // Fill background (upstream: screen.fill((0, 0, 0)))
  tctx.fillStyle = settings.bgColor || '#000000';
  tctx.fillRect(0, 0, grid.width, grid.height);

  // Exact upstream font: Courier New Bold sized cleanly to each cell
  const fontSize = Math.max(5, grid.cellW / COURIER_ADVANCE_RATIO);
  tctx.font = `bold ${fontSize.toFixed(2)}px "Courier New", Courier, monospace`;
  tctx.textBaseline = 'top';
  tctx.textAlign = 'left';

  const hasAdjust = Math.abs(settings.contrast - 1) > 1e-4 || Math.abs(settings.brightness) > 1e-4;
  // Center glyph vertically inside cell line height just like pygame font.render + blit
  const glyphPadY = (grid.cellH - fontSize) * 0.5;

  if (settings.mode === 'mono') {
    tctx.fillStyle = settings.fgColor || '#ffffff';
    for (let r = 0; r < grid.rows; r++) {
      const y = r * grid.cellH + glyphPadY;
      for (let c = 0; c < grid.cols; c++) {
        const ch = charset[indices[r * grid.cols + c]];
        if (ch === ' ') continue;
        tctx.fillText(ch, c * grid.cellW, y);
      }
    }
  } else {
    for (let r = 0; r < grid.rows; r++) {
      const y = r * grid.cellH + glyphPadY;
      for (let c = 0; c < grid.cols; c++) {
        const i = r * grid.cols + c;
        const ch = charset[indices[i]];
        if (ch === ' ') continue;
        const off = i * 4;
        if (!hasAdjust) {
          // Exact unmodified RGB from colour_eye.py!
          tctx.fillStyle = `rgb(${imgData[off]},${imgData[off + 1]},${imgData[off + 2]})`;
        } else {
          const cr = clampByte((imgData[off] - 128) * settings.contrast + 128 + settings.brightness * 255);
          const cg = clampByte((imgData[off + 1] - 128) * settings.contrast + 128 + settings.brightness * 255);
          const cb = clampByte((imgData[off + 2] - 128) * settings.contrast + 128 + settings.brightness * 255);
          tctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        }
        tctx.fillText(ch, c * grid.cellW, y);
      }
    }
  }

  return grid;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/* -------------------------------------------------------------------------- */
/* Zero-dependency pure TypeScript Animated GIF89a Encoder (6x6x6 RGB + gray) */
/* -------------------------------------------------------------------------- */

function buildGlobalColorTable(): Uint8Array {
  const table = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        table[idx++] = Math.round((r * 255) / 5);
        table[idx++] = Math.round((g * 255) / 5);
        table[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  for (let k = 0; k < 40; k++) {
    const v = Math.round((k * 255) / 39);
    table[idx++] = v;
    table[idx++] = v;
    table[idx++] = v;
  }
  return table;
}

function quantizeRgbaToPalette(rgba: Uint8ClampedArray, pixels: number): Uint8Array {
  const out = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const off = i * 4;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    if (Math.abs(r - g) <= 6 && Math.abs(g - b) <= 6) {
      const grayIdx = Math.min(39, Math.max(0, Math.round(((r + g + b) / 3 / 255) * 39)));
      out[i] = 216 + grayIdx;
    } else {
      const rq = Math.min(5, Math.max(0, Math.round((r * 5) / 255)));
      const gq = Math.min(5, Math.max(0, Math.round((g * 5) / 255)));
      const bq = Math.min(5, Math.max(0, Math.round((b * 5) / 255)));
      out[i] = rq * 36 + gq * 6 + bq;
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): number[] {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let dict = new Map<number, number>();

  const out: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  const resetDict = () => {
    dict = new Map<number, number>();
    codeSize = minCodeSize + 1;
    nextCode = endCode + 1;
  };

  emit(clearCode);
  if (indices.length === 0) {
    emit(endCode);
    if (bitCount > 0) out.push(bitBuf & 0xff);
    return out;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * 256 + k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        resetDict();
      }
      prefix = k;
    }
  }
  emit(prefix);
  emit(endCode);
  if (bitCount > 0) out.push(bitBuf & 0xff);
  return out;
}

function writeU16LE(bytes: number[], val: number) {
  bytes.push(val & 0xff, (val >> 8) & 0xff);
}

/**
 * Encode one or more RGBA frames into a looping GIF89a Uint8Array.
 */
export function encodeAnimatedGif(
  frames: Uint8ClampedArray[],
  width: number,
  height: number,
  delayCentiseconds = 10
): Uint8Array {
  const bytes: number[] = [];
  for (const ch of 'GIF89a') bytes.push(ch.charCodeAt(0));
  writeU16LE(bytes, width);
  writeU16LE(bytes, height);
  bytes.push(0xf7, 0x00, 0x00);
  const gct = buildGlobalColorTable();
  for (let i = 0; i < gct.length; i++) bytes.push(gct[i]);

  if (frames.length > 1) {
    bytes.push(0x21, 0xff, 0x0b);
    for (const ch of 'NETSCAPE2.0') bytes.push(ch.charCodeAt(0));
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);
  }

  const pixels = width * height;
  const delay = Math.max(2, Math.min(200, Math.round(delayCentiseconds)));

  for (const rgba of frames) {
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    writeU16LE(bytes, delay);
    bytes.push(0x00, 0x00);

    bytes.push(0x2c);
    writeU16LE(bytes, 0);
    writeU16LE(bytes, 0);
    writeU16LE(bytes, width);
    writeU16LE(bytes, height);
    bytes.push(0x00);

    const indexed = quantizeRgbaToPalette(rgba, pixels);
    const lzw = lzwEncode(indexed, 8);
    bytes.push(0x08);
    for (let i = 0; i < lzw.length; i += 255) {
      const end = Math.min(lzw.length, i + 255);
      bytes.push(end - i);
      for (let j = i; j < end; j++) bytes.push(lzw[j]);
    }
    bytes.push(0x00);
  }

  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
