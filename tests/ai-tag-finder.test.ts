import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeAiImageTags,
  embedStealthRgbPayloadIntoImageData,
  extractContainerChunks,
  extractPixelAiTagsFromImageData,
  injectAiTagsIntoCleanPng,
  scrubPixelLsbTags,
} from '../src/utils/aiTagFinder.ts';

function buildMinimalPngBytes(): Uint8Array {
  // Minimal valid 1x1 transparent PNG
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
    0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
    0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);
}

function encodeStealthPngInfoAlpha(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  payloadText: string
): void {
  const enc = new TextEncoder();
  const magic = enc.encode('stealth_pnginfo');
  const body = enc.encode(payloadText);
  const packet = new Uint8Array(magic.length + 4 + body.length);
  packet.set(magic, 0);
  new DataView(packet.buffer).setUint32(magic.length, body.length * 8, false);
  packet.set(body, magic.length + 4);

  let gBit = 0;
  for (let i = 0; i < packet.length; i++) {
    for (let bit = 7; bit >= 0; bit--) {
      const bitVal = (packet[i] >> bit) & 1;
      const x = Math.floor(gBit / height);
      const y = gBit % height;
      const aIdx = (y * width + x) * 4 + 3;
      data[aIdx] = (data[aIdx] & 0xfe) | bitVal;
      gBit += 1;
    }
  }
}

test('aiTagFinder extracts pixelated stealth_pnginfo alpha LSB tags and scrubs them cleanly', async () => {
  const width = 40;
  const height = 40;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 120;
    pixels[i + 1] = 140;
    pixels[i + 2] = 160;
    pixels[i + 3] = 255;
  }

  const secretStealthPayload = JSON.stringify({
    generator: 'NovelAI',
    prompt: 'cyberpunk observatory under aurora, detailed lighting',
    steps: 28,
    seed: 987654321,
  });
  encodeStealthPngInfoAlpha(pixels, width, height, secretStealthPayload);

  const extracted = await extractPixelAiTagsFromImageData(pixels, width, height);
  assert.equal(extracted.detected, true);
  assert.equal(extracted.mode, 'stealth_pnginfo');
  assert.equal(extracted.rawPayload, secretStealthPayload);

  const report = await analyzeAiImageTags({
    fileBytes: buildMinimalPngBytes(),
    rawExifTags: null,
    pixelData: { data: pixels, width, height },
  });
  assert.equal(report.detected, true);
  assert.equal(report.confidence, 'confirmed');
  assert.equal(report.primaryGenerator, 'NovelAI');
  assert.equal(report.extractedParams.prompt, 'cyberpunk observatory under aurora, detailed lighting');
  assert.equal(report.extractedParams.seed, '987654321');

  // Verify scrubbing clears the pixel tag completely
  scrubPixelLsbTags(pixels);
  const afterScrub = await extractPixelAiTagsFromImageData(pixels, width, height);
  assert.equal(afterScrub.detected, false);
});

test('aiTagFinder embeds and re-detects stealth_rgbinfo pixels + clean PNG tEXt AI tags without PII', async () => {
  const width = 48;
  const height = 48;
  const pixels = new Uint8ClampedArray(width * height * 4).fill(200);

  const sampleParams =
    'editorial blueprint of a mountain cabin\nNegative prompt: blurry, watermark\nSteps: 30, Sampler: Euler a, CFG scale: 7, Seed: 424242, Model: flux-dev';

  const sourceReport = await analyzeAiImageTags({
    fileBytes: buildMinimalPngBytes(),
    rawExifTags: {
      Make: 'Canon Camera Should Be Stripped',
      parameters: sampleParams,
      DigitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia',
    },
    pixelData: { data: pixels, width, height },
  });

  assert.equal(sourceReport.detected, true);
  assert.equal(sourceReport.extractedParams.seed, '424242');
  assert.equal(sourceReport.extractedParams.model, 'flux-dev');

  // Inject clean AI tags + stealth_rgbinfo pixels and round-trip verify
  const okPixel = embedStealthRgbPayloadIntoImageData(pixels, width, height, sampleParams);
  assert.equal(okPixel, true);
  const taggedPng = injectAiTagsIntoCleanPng(buildMinimalPngBytes(), sourceReport);
  const chunks = await extractContainerChunks(taggedPng);
  assert.ok(chunks.some((c) => c.keyword === 'DigitalSourceType'));
  assert.ok(chunks.some((c) => c.keyword === 'AI_Generator'));
  assert.ok(chunks.some((c) => c.keyword === 'parameters'));

  const reDetected = await analyzeAiImageTags({
    fileBytes: taggedPng,
    rawExifTags: null,
    pixelData: { data: pixels, width, height },
  });
  assert.equal(reDetected.detected, true);
  assert.equal(reDetected.pixelExtraction.detected, true);
  assert.equal(reDetected.pixelExtraction.mode, 'stealth_rgbinfo');
  assert.equal(reDetected.extractedParams.seed, '424242');
  // Camera PII must never appear inside the AI-tagged clean export
  assert.ok(!chunks.some((c) => c.value.includes('Canon Camera Should Be Stripped')));
});

test('aiTagFinder returns clean non-AI verdict for ordinary camera pixel data', async () => {
  const width = 20;
  const height = 20;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = (i * 7) % 255;
    pixels[i + 1] = (i * 11) % 255;
    pixels[i + 2] = (i * 13) % 255;
    pixels[i + 3] = 255;
  }

  const report = await analyzeAiImageTags({
    fileBytes: buildMinimalPngBytes(),
    rawExifTags: { Make: 'Nikon', Model: 'Z8' },
    pixelData: { data: pixels, width, height },
  });

  assert.equal(report.detected, false);
  assert.equal(report.confidence, 'none');
  assert.equal(report.signals.length, 0);
});
