import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, it } from 'node:test';
import {
  computeAsciiGrid,
  computeOutputDimensions,
  DEFAULT_ASCII_CHARS,
  DEFAULT_ASCII_SETTINGS,
  downsampleInterArea,
  encodeAnimatedGif,
  mapPixelsToAsciiIndices,
} from '../src/utils/asciiPixel.ts';

describe('ASCII Pixel Studio — Upstream Algorithms, GIF89a & Demo Assets', () => {
  it('defaults to exact upstream colour_eye.py parameters (zero contrast/brightness distortion)', () => {
    assert.equal(DEFAULT_ASCII_SETTINGS.mode, 'rgb');
    assert.equal(DEFAULT_ASCII_SETTINGS.cols, 110);
    assert.equal(DEFAULT_ASCII_SETTINGS.contrast, 1.0);
    assert.equal(DEFAULT_ASCII_SETTINGS.brightness, 0);
    assert.equal(DEFAULT_ASCII_SETTINGS.charset, ' .:-=+*#%@');
    assert.equal(DEFAULT_ASCII_SETTINGS.fgColor, '#ffffff');
    assert.equal(DEFAULT_ASCII_SETTINGS.bgColor, '#000000');
  });

  it('downsamples frames with exact INTER_AREA box averaging', () => {
    // 2x2 RGBA block averaging into 1x1 must preserve exact mean color (100, 150, 200, 255)
    const src = new Uint8ClampedArray([
      80, 120, 180, 255,
      120, 180, 220, 255,
      100, 140, 200, 255,
      100, 160, 200, 255,
    ]);
    const dst = downsampleInterArea(src, 2, 2, 1, 1);
    assert.equal(dst[0], 100);
    assert.equal(dst[1], 150);
    assert.equal(dst[2], 200);
    assert.equal(dst[3], 255);
  });

  it('maps pixels with eye.py mono MINMAX normalization and colour_eye.py RGB mode', () => {
    // 2x1 low-contrast frame: dark gray (40,40,40) and mid gray (120,120,120)
    const rgba = new Uint8ClampedArray([40, 40, 40, 255, 120, 120, 120, 255]);
    const mono = mapPixelsToAsciiIndices(rgba, 2, DEFAULT_ASCII_CHARS.length, 'mono');
    // MINMAX stretches 40 -> 0 (space) and 120 -> max index (@)
    assert.equal(mono[0], 0);
    assert.equal(mono[1], DEFAULT_ASCII_CHARS.length - 1);

    const rgb = mapPixelsToAsciiIndices(rgba, 2, DEFAULT_ASCII_CHARS.length, 'rgb');
    assert.ok(rgb[1] > rgb[0]);
    assert.ok(rgb[1] < DEFAULT_ASCII_CHARS.length - 1);
  });

  it('computes dynamic zero-padding aspect ratio grids matching upstream eye.py/colour_eye.py', () => {
    const dims169 = computeOutputDimensions(720, 1280, {
      ...DEFAULT_ASCII_SETTINGS,
      aspectPreset: '16:9',
      outputWidth: 800,
    });
    assert.equal(dims169.width, 800);
    assert.equal(dims169.height, 450);

    const gridPortrait = computeAsciiGrid(432, 768, 110);
    assert.equal(gridPortrait.cols, 110);
    assert.equal(gridPortrait.rows, Math.floor((110 * (768 / 432)) / (11 / 6)));
    // Tight grid closely matches original 9:16 portrait ratio (432/768 = 0.5625)
    const ratioDiff = Math.abs(gridPortrait.width / gridPortrait.height - 432 / 768);
    assert.ok(ratioDiff < 0.02, `Expected tight portrait ratio, diff=${ratioDiff}`);
  });

  it('encodes valid looping GIF89a bytes from RGBA frames', () => {
    const frameA = new Uint8ClampedArray(4 * 4 * 4);
    const frameB = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) {
      frameA[i * 4] = 255;
      frameA[i * 4 + 3] = 255;
      frameB[i * 4 + 1] = 200;
      frameB[i * 4 + 3] = 255;
    }
    const gif = encodeAnimatedGif([frameA, frameB], 4, 4, 10);
    const header = Buffer.from(gif.slice(0, 6)).toString('ascii');
    assert.equal(header, 'GIF89a');
    assert.equal(gif[gif.length - 1], 0x3b); // GIF trailer
    assert.ok(Buffer.from(gif).includes(Buffer.from('NETSCAPE2.0')));
  });

  it('ships genuine upstream eye.mp4 before/after demo assets and valid Python bridge syntax', () => {
    const demoDir = path.join(process.cwd(), 'public', 'demos', 'ascii-pixel');
    for (const f of ['eye-original.mp4', 'eye-ascii-demo.mp4', 'eye-original-poster.jpg', 'eye-ascii-poster.jpg']) {
      const full = path.join(demoDir, f);
      assert.ok(fs.existsSync(full), `Missing demo asset ${f}`);
      assert.ok(fs.statSync(full).size > 5_000, `Demo asset ${f} is unexpectedly small`);
    }

    const out = execFileSync('python3', ['-m', 'py_compile', 'engine/ascii_pixel_bridge.py'], { encoding: 'utf8' });
    assert.equal(out.trim(), '');
  });
});
