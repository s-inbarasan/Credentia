export type AiSignalLayer =
  | 'metadata'
  | 'c2pa'
  | 'prompt-workflow'
  | 'pixel-stealth'
  | 'pixel-lsb';

export interface AiTagSignal {
  id: string;
  layer: AiSignalLayer;
  label: string;
  generator?: string;
  detail: string;
  extractedValue?: string;
}

export interface ExtractedGenerationParams {
  generator?: string;
  prompt?: string;
  negativePrompt?: string;
  steps?: string;
  sampler?: string;
  cfgScale?: string;
  seed?: string;
  model?: string;
  modelHash?: string;
  digitalSourceType?: string;
  rawParameters?: string;
}

export interface ContainerChunkRecord {
  source: string;
  keyword: string;
  value: string;
}

export interface PixelStegoExtraction {
  detected: boolean;
  mode?:
    | 'stealth_pnginfo'
    | 'stealth_pngcomp'
    | 'stealth_rgbinfo'
    | 'stealth_rgbcomp'
    | 'credentia_rgb_lsb'
    | 'rgba_lsb_text';
  rawPayload?: string;
  parsedJson?: Record<string, unknown>;
  alphaLsbAnomalyRatio: number;
  rgbLsbTransitionRate: number;
  scannedPixels: number;
}

export interface AiTagAnalysisReport {
  detected: boolean;
  confidence: 'confirmed' | 'high' | 'medium' | 'none';
  primaryGenerator: string | null;
  verdictLabel: string;
  summary: string;
  signals: AiTagSignal[];
  extractedParams: ExtractedGenerationParams;
  containerChunks: ContainerChunkRecord[];
  pixelExtraction: PixelStegoExtraction;
}

const MAX_CONTAINER_BYTES = 16 * 1024 * 1024;
const MAX_CHUNKS_TO_READ = 64;
const MAX_INFLATED_BYTES = 2 * 1024 * 1024;

const textDecoderUtf8 = new TextDecoder('utf-8', { fatal: false });
const textDecoderLatin1 = new TextDecoder('latin1');
const textEncoder = new TextEncoder();

interface GeneratorSignatureRule {
  generator: string;
  pattern: RegExp;
  layer: AiSignalLayer;
  label: string;
}

const GENERATOR_RULES: GeneratorSignatureRule[] = [
  {
    generator: 'OpenAI (ChatGPT / DALL·E)',
    pattern: /\b(?:OpenAI|DALL[·\- ]?E(?:\s*3|\s*2)?|ChatGPT|GPT-4o)\b/i,
    layer: 'c2pa',
    label: 'OpenAI / DALL·E C2PA Claim',
  },
  {
    generator: 'Google AI (Imagen / Gemini)',
    pattern: /\b(?:Made with Google AI|Google\s+Imagen|Google DeepMind|Gemini\s+Image|SynthID)\b/i,
    layer: 'c2pa',
    label: 'Google AI / Imagen Provenance',
  },
  {
    generator: 'Adobe Firefly',
    pattern: /\bAdobe\s+Firefly\b/i,
    layer: 'c2pa',
    label: 'Adobe Firefly Content Credentials',
  },
  {
    generator: 'Midjourney',
    pattern: /\bMidjourney\b/i,
    layer: 'metadata',
    label: 'Midjourney Signature',
  },
  {
    generator: 'ComfyUI',
    pattern: /\bComfyUI\b|"class_type"\s*:\s*"(?:KSampler|CLIPTextEncode|CheckpointLoaderSimple)"/i,
    layer: 'prompt-workflow',
    label: 'ComfyUI Node Workflow',
  },
  {
    generator: 'AUTOMATIC1111 / Forge (Stable Diffusion)',
    pattern: /\b(?:AUTOMATIC1111|Stable\s*Diffusion|SD\s*WebUI|reForge)\b/i,
    layer: 'prompt-workflow',
    label: 'Stable Diffusion / WebUI Metadata',
  },
  {
    generator: 'NovelAI',
    pattern: /\bNovelAI\b/i,
    layer: 'metadata',
    label: 'NovelAI Generation Tag',
  },
  {
    generator: 'InvokeAI',
    pattern: /\b(?:InvokeAI|invokeai_metadata|sd-metadata)\b/i,
    layer: 'prompt-workflow',
    label: 'InvokeAI Metadata',
  },
  {
    generator: 'Microsoft Designer / Bing Image Creator',
    pattern: /\b(?:Bing\s+Image\s+Creator|Microsoft\s+Designer|Microsoft\s+Copilot)\b/i,
    layer: 'c2pa',
    label: 'Microsoft AI Provenance',
  },
  {
    generator: 'Ideogram',
    pattern: /\bIdeogram\b/i,
    layer: 'metadata',
    label: 'Ideogram AI Tag',
  },
  {
    generator: 'Black Forest Labs (FLUX)',
    pattern: /\b(?:FLUX\.1|flux-dev|flux-schnell|Black Forest Labs)\b/i,
    layer: 'prompt-workflow',
    label: 'FLUX Diffusion Signature',
  },
  {
    generator: 'Leonardo.Ai',
    pattern: /\bLeonardo\.?Ai\b/i,
    layer: 'metadata',
    label: 'Leonardo.Ai Tag',
  },
  {
    generator: 'Recraft',
    pattern: /\bRecraft(?:\.ai)?\b/i,
    layer: 'c2pa',
    label: 'Recraft AI Signature',
  },
  {
    generator: 'Fooocus',
    pattern: /\bFooocus\b/i,
    layer: 'prompt-workflow',
    label: 'Fooocus Diffusion Signature',
  },
  {
    generator: 'xAI (Grok Aurora)',
    pattern: /\b(?:Grok\s+Aurora|xAI\s+Image)\b/i,
    layer: 'metadata',
    label: 'xAI Aurora Signature',
  },
];

async function inflateStreamWithLimit(
  bytes: Uint8Array,
  format: 'deflate' | 'deflate-raw' | 'gzip'
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream(format);
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    void writer.write(copy).then(() => writer.close()).catch(() => {});
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_INFLATED_BYTES) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(value);
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return merged;
  } catch {
    return null;
  }
}

function extractReadableStrings(bytes: Uint8Array, maxChars = 12_000): string {
  const ascii = textDecoderUtf8.decode(bytes);
  const runs = ascii.match(/[\x20-\x7E\t\r\n]{4,}/g);
  if (!runs) return '';
  return runs.join(' ').slice(0, maxChars);
}

function isPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

export async function extractContainerChunks(rawBytes: Uint8Array): Promise<ContainerChunkRecord[]> {
  const bytes =
    rawBytes.byteLength > MAX_CONTAINER_BYTES
      ? rawBytes.subarray(0, MAX_CONTAINER_BYTES)
      : rawBytes;
  const records: ContainerChunkRecord[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // 1. PNG chunks: tEXt, zTXt, iTXt, caBX / c2pa / jumb
  if (isPngSignature(bytes)) {
    let offset = 8;
    while (offset + 12 <= bytes.length && records.length < MAX_CHUNKS_TO_READ) {
      const length = view.getUint32(offset, false);
      const chunkType = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd + 4 > bytes.length) break;

      if (chunkType === 'tEXt' && length > 0) {
        const chunkData = bytes.subarray(dataStart, dataEnd);
        const nul = chunkData.indexOf(0);
        if (nul > 0) {
          const keyword = textDecoderLatin1.decode(chunkData.subarray(0, nul));
          const value = textDecoderUtf8.decode(chunkData.subarray(nul + 1));
          records.push({ source: 'PNG:tEXt', keyword, value });
        }
      } else if (chunkType === 'zTXt' && length > 2) {
        const chunkData = bytes.subarray(dataStart, dataEnd);
        const nul = chunkData.indexOf(0);
        if (nul > 0 && nul + 2 <= chunkData.length && chunkData[nul + 1] === 0) {
          const keyword = textDecoderLatin1.decode(chunkData.subarray(0, nul));
          const inflated = await inflateStreamWithLimit(chunkData.subarray(nul + 2), 'deflate');
          if (inflated) {
            records.push({ source: 'PNG:zTXt', keyword, value: textDecoderUtf8.decode(inflated) });
          }
        }
      } else if (chunkType === 'iTXt' && length > 4) {
        const chunkData = bytes.subarray(dataStart, dataEnd);
        const nul1 = chunkData.indexOf(0);
        if (nul1 > 0 && nul1 + 3 <= chunkData.length) {
          const keyword = textDecoderLatin1.decode(chunkData.subarray(0, nul1));
          const compFlag = chunkData[nul1 + 1];
          const compMethod = chunkData[nul1 + 2];
          let pos = nul1 + 3;
          const nul2 = chunkData.indexOf(0, pos); // language tag
          if (nul2 !== -1) {
            pos = nul2 + 1;
            const nul3 = chunkData.indexOf(0, pos); // translated keyword
            if (nul3 !== -1) {
              const payload = chunkData.subarray(nul3 + 1);
              if (compFlag === 1 && compMethod === 0) {
                const inflated = await inflateStreamWithLimit(payload, 'deflate');
                if (inflated) {
                  records.push({ source: 'PNG:iTXt', keyword, value: textDecoderUtf8.decode(inflated) });
                }
              } else {
                records.push({ source: 'PNG:iTXt', keyword, value: textDecoderUtf8.decode(payload) });
              }
            }
          }
        }
      } else if ((chunkType === 'caBX' || chunkType === 'c2pa' || chunkType === 'jumb') && length > 0) {
        const readable = extractReadableStrings(bytes.subarray(dataStart, dataEnd));
        if (readable) {
          records.push({ source: `PNG:${chunkType}`, keyword: 'C2PA_JUMBF', value: readable });
        }
      } else if (chunkType === 'IEND') {
        break;
      }

      offset = dataEnd + 4;
    }
    return records;
  }

  // 2. JPEG segments: APP1 (XMP/EXIF), APP11 (JUMBF/C2PA), APP13 (IPTC), COM
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length && records.length < MAX_CHUNKS_TO_READ) {
      if (bytes[offset] !== 0xff) break;
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;
      const marker = bytes[offset];
      offset += 1;

      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // Standalone markers

      if (offset + 2 > bytes.length) break;
      const segLen = view.getUint16(offset, false);
      if (segLen < 2 || offset + segLen > bytes.length) break;
      const segData = bytes.subarray(offset + 2, offset + segLen);

      if (marker === 0xfe) {
        records.push({
          source: 'JPEG:COM',
          keyword: 'Comment',
          value: textDecoderUtf8.decode(segData).replace(/\0+$/g, '').trim(),
        });
      } else if (marker === 0xe1) {
        const headerStr = textDecoderLatin1.decode(segData.subarray(0, Math.min(36, segData.length)));
        if (headerStr.startsWith('http://ns.adobe.com/xap/1.0/\0')) {
          records.push({
            source: 'JPEG:APP1',
            keyword: 'XMP',
            value: textDecoderUtf8.decode(segData.subarray(29)),
          });
        } else if (headerStr.startsWith('Exif\0\0')) {
          const readable = extractReadableStrings(segData.subarray(6));
          if (readable) {
            records.push({ source: 'JPEG:APP1', keyword: 'EXIF_Strings', value: readable });
          }
        }
      } else if (marker === 0xeb) {
        const readable = extractReadableStrings(segData);
        if (readable) {
          records.push({ source: 'JPEG:APP11', keyword: 'C2PA_JUMBF', value: readable });
        }
      } else if (marker === 0xed) {
        const readable = extractReadableStrings(segData);
        if (readable) {
          records.push({ source: 'JPEG:APP13', keyword: 'IPTC', value: readable });
        }
      }

      offset += segLen;
    }
    return records;
  }

  // 3. WebP RIFF chunks: EXIF, XMP , C2PA, JUMB
  if (
    bytes.length >= 16 &&
    textDecoderLatin1.decode(bytes.subarray(0, 4)) === 'RIFF' &&
    textDecoderLatin1.decode(bytes.subarray(8, 12)) === 'WEBP'
  ) {
    let offset = 12;
    while (offset + 8 <= bytes.length && records.length < MAX_CHUNKS_TO_READ) {
      const fourcc = textDecoderLatin1.decode(bytes.subarray(offset, offset + 4));
      const chunkLen = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      const dataEnd = Math.min(bytes.length, dataStart + chunkLen);

      if (fourcc === 'XMP ' || fourcc === 'EXIF' || fourcc === 'C2PA' || fourcc === 'JUMB') {
        const readable = extractReadableStrings(bytes.subarray(dataStart, dataEnd));
        if (readable) {
          records.push({
            source: `WEBP:${fourcc.trim()}`,
            keyword: fourcc.trim(),
            value: readable,
          });
        }
      }

      offset = dataStart + chunkLen + (chunkLen % 2);
    }
  }

  return records;
}

function parseA1111ParametersText(raw: string): Partial<ExtractedGenerationParams> {
  const lines = raw.split(/\r?\n/);
  const negIdx = lines.findIndex((l) => l.startsWith('Negative prompt:'));
  const stepsIdx = lines.findIndex((l) => /\bSteps:\s*\d+/.test(l));

  const promptEnd =
    negIdx !== -1 ? negIdx : stepsIdx !== -1 ? stepsIdx : lines.length;
  const prompt = lines.slice(0, promptEnd).join('\n').trim();

  let negativePrompt = '';
  if (negIdx !== -1) {
    const negEnd = stepsIdx !== -1 && stepsIdx > negIdx ? stepsIdx : lines.length;
    negativePrompt = lines
      .slice(negIdx, negEnd)
      .join('\n')
      .replace(/^Negative prompt:\s*/i, '')
      .trim();
  }

  const kvLine = stepsIdx !== -1 ? lines.slice(stepsIdx).join(' ') : raw;
  const pickField = (label: string): string | undefined => {
    const m = kvLine.match(new RegExp(`(?:^|,\\s*)${label}:\\s*([^,]+)`, 'i'));
    return m ? m[1].trim() : undefined;
  };

  return {
    ...(prompt ? { prompt } : {}),
    ...(negativePrompt ? { negativePrompt } : {}),
    steps: pickField('Steps'),
    sampler: pickField('Sampler'),
    cfgScale: pickField('CFG scale'),
    seed: pickField('Seed'),
    model: pickField('Model'),
    modelHash: pickField('Model hash'),
    rawParameters: raw,
  };
}

function tryExtractComfyPrompt(jsonText: string): string | undefined {
  try {
    const obj = JSON.parse(jsonText) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return undefined;
    const prompts: string[] = [];
    for (const node of Object.values(obj)) {
      if (!node || typeof node !== 'object') continue;
      const rec = node as Record<string, unknown>;
      const classType = String(rec.class_type || '');
      const inputs = rec.inputs as Record<string, unknown> | undefined;
      if (/CLIPTextEncode/i.test(classType) && inputs && typeof inputs.text === 'string' && inputs.text.trim()) {
        prompts.push(inputs.text.trim());
      }
    }
    return prompts.length > 0 ? prompts[0] : undefined;
  } catch {
    return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/* Pixel-Level ("Pixalated") Steganographic & LSB AI Tag Extractor            */
/* -------------------------------------------------------------------------- */

function readColumnMajorBitsByte(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mode: 'alpha' | 'rgb',
  bitOffset: number,
  byteCount: number
): Uint8Array | null {
  const totalBitsNeeded = bitOffset + byteCount * 8;
  const capacityBits = mode === 'alpha' ? width * height : width * height * 3;
  if (totalBitsNeeded > capacityBits) return null;

  const out = new Uint8Array(byteCount);
  if (mode === 'alpha') {
    for (let byteIdx = 0; byteIdx < byteCount; byteIdx++) {
      let b = 0;
      for (let bit = 0; bit < 8; bit++) {
        const gBit = bitOffset + byteIdx * 8 + bit;
        const x = Math.floor(gBit / height);
        const y = gBit % height;
        const pIdx = (y * width + x) * 4 + 3;
        b = (b << 1) | (data[pIdx] & 1);
      }
      out[byteIdx] = b;
    }
    return out;
  }

  for (let byteIdx = 0; byteIdx < byteCount; byteIdx++) {
    let b = 0;
    for (let bit = 0; bit < 8; bit++) {
      const gBit = bitOffset + byteIdx * 8 + bit;
      const pixLinear = Math.floor(gBit / 3);
      const ch = gBit % 3;
      const x = Math.floor(pixLinear / height);
      const y = pixLinear % height;
      const pIdx = (y * width + x) * 4 + ch;
      b = (b << 1) | (data[pIdx] & 1);
    }
    out[byteIdx] = b;
  }
  return out;
}

function readRowMajorRgbLsbBytes(
  data: Uint8ClampedArray,
  maxBytes: number,
  includeAlpha = false
): Uint8Array {
  const channelsPerPixel = includeAlpha ? 4 : 3;
  const totalPixels = Math.floor(data.length / 4);
  const availBytes = Math.min(maxBytes, Math.floor((totalPixels * channelsPerPixel) / 8));
  const out = new Uint8Array(availBytes);

  let bitPos = 0;
  for (let byteIdx = 0; byteIdx < availBytes; byteIdx++) {
    let val = 0;
    for (let bit = 0; bit < 8; bit++) {
      const pixIdx = Math.floor(bitPos / channelsPerPixel);
      const ch = bitPos % channelsPerPixel;
      val = (val << 1) | (data[pixIdx * 4 + ch] & 1);
      bitPos += 1;
    }
    out[byteIdx] = val;
  }
  return out;
}

export async function extractPixelAiTagsFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Promise<PixelStegoExtraction> {
  const totalPixels = width * height;
  if (totalPixels === 0 || data.length < totalPixels * 4) {
    return {
      detected: false,
      alphaLsbAnomalyRatio: 0,
      rgbLsbTransitionRate: 0,
      scannedPixels: 0,
    };
  }

  // Compute fast pixel bit-plane metrics (bounded sampling for ultra-fast UI response)
  const stride = Math.max(1, Math.floor(totalPixels / 150_000));
  let sampled = 0;
  let alphaLsb254Count = 0;
  let rgbTransitions = 0;
  let prevRBit = data[0] & 1;

  for (let p = 0; p < totalPixels; p += stride) {
    const idx = p * 4;
    if (data[idx + 3] === 254) alphaLsb254Count += 1;
    const rBit = data[idx] & 1;
    if (rBit !== prevRBit) rgbTransitions += 1;
    prevRBit = rBit;
    sampled += 1;
  }

  const alphaLsbAnomalyRatio = sampled > 0 ? Number((alphaLsb254Count / sampled).toFixed(4)) : 0;
  const rgbLsbTransitionRate = sampled > 1 ? Number((rgbTransitions / (sampled - 1)).toFixed(4)) : 0;

  // 1. Check Stealth PNGInfo standard headers (Alpha & RGB column-major)
  const stealthChecks: Array<{
    magic: string;
    mode: 'alpha' | 'rgb';
    resultMode: 'stealth_pnginfo' | 'stealth_pngcomp' | 'stealth_rgbinfo' | 'stealth_rgbcomp';
    compressed: boolean;
  }> = [
    { magic: 'stealth_pnginfo', mode: 'alpha', resultMode: 'stealth_pnginfo', compressed: false },
    { magic: 'stealth_pngcomp', mode: 'alpha', resultMode: 'stealth_pngcomp', compressed: true },
    { magic: 'stealth_rgbinfo', mode: 'rgb', resultMode: 'stealth_rgbinfo', compressed: false },
    { magic: 'stealth_rgbcomp', mode: 'rgb', resultMode: 'stealth_rgbcomp', compressed: true },
  ];

  for (const check of stealthChecks) {
    const magicBytes = readColumnMajorBitsByte(data, width, height, check.mode, 0, check.magic.length);
    if (!magicBytes) continue;
    const decodedMagic = textDecoderLatin1.decode(magicBytes);
    if (decodedMagic !== check.magic) continue;

    const lenBytes = readColumnMajorBitsByte(data, width, height, check.mode, check.magic.length * 8, 4);
    if (!lenBytes) continue;
    const bitLen = new DataView(lenBytes.buffer).getUint32(0, false);
    const payloadByteLen = Math.ceil(bitLen / 8);
    if (payloadByteLen <= 0 || payloadByteLen > MAX_INFLATED_BYTES) continue;

    const payloadBytes = readColumnMajorBitsByte(
      data,
      width,
      height,
      check.mode,
      (check.magic.length + 4) * 8,
      payloadByteLen
    );
    if (!payloadBytes) continue;

    let decodedPayload = '';
    if (check.compressed) {
      const gunzipped = await inflateStreamWithLimit(payloadBytes, 'gzip');
      if (gunzipped) decodedPayload = textDecoderUtf8.decode(gunzipped);
    } else {
      decodedPayload = textDecoderUtf8.decode(payloadBytes);
    }

    if (decodedPayload.trim()) {
      let parsedJson: Record<string, unknown> | undefined;
      try {
        const obj = JSON.parse(decodedPayload);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsedJson = obj as Record<string, unknown>;
        }
      } catch {
        // Plain text parameters format
      }

      return {
        detected: true,
        mode: check.resultMode,
        rawPayload: decodedPayload.trim(),
        parsedJson,
        alphaLsbAnomalyRatio,
        rgbLsbTransitionRate,
        scannedPixels: totalPixels,
      };
    }
  }

  // 2. Check Row-Major RGB & RGBA LSB headers ('CAIT' length-prefixed OR readable AI JSON/text)
  for (const includeAlpha of [false, true]) {
    const lsbBytes = readRowMajorRgbLsbBytes(data, 16_384, includeAlpha);
    if (lsbBytes.length < 12) continue;

    // 2a. Explicit length-prefixed Credentia AI Tag ('CAIT')
    if (
      lsbBytes[0] === 0x43 &&
      lsbBytes[1] === 0x41 &&
      lsbBytes[2] === 0x49 &&
      lsbBytes[3] === 0x54
    ) {
      const byteLen = new DataView(lsbBytes.buffer).getUint32(4, false);
      if (byteLen > 0 && byteLen <= 128_000) {
        const full = readRowMajorRgbLsbBytes(data, 8 + byteLen, includeAlpha);
        if (full.length >= 8 + byteLen) {
          const text = textDecoderUtf8.decode(full.subarray(8, 8 + byteLen)).trim();
          let parsedJson: Record<string, unknown> | undefined;
          try {
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              parsedJson = parsed as Record<string, unknown>;
            }
          } catch {
            // plain text
          }
          if (text) {
            return {
              detected: true,
              mode: 'credentia_rgb_lsb',
              rawPayload: text,
              parsedJson,
              alphaLsbAnomalyRatio,
              rgbLsbTransitionRate,
              scannedPixels: totalPixels,
            };
          }
        }
      }
    }

    // 2b. Leading UTF-8 JSON or continuous printable AI tag inside LSBs
    const candidateStr = textDecoderUtf8.decode(lsbBytes);
    const printableLead = candidateStr.match(/^[\x09\x0A\x0D\x20-\x7E]{12,}/)?.[0]?.trim();
    if (
      printableLead &&
      /(?:"prompt"|Negative prompt:|Steps:\s*\d+|Seed:\s*\d+|Midjourney|DALL-E|OpenAI|Stable Diffusion|ComfyUI|NovelAI|Firefly|Imagen|Gemini|trainedAlgorithmicMedia|ai_generated|c2pa)/i.test(
        printableLead
      )
    ) {
      let parsedJson: Record<string, unknown> | undefined;
      try {
        const parsed = JSON.parse(printableLead);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          parsedJson = parsed as Record<string, unknown>;
        }
      } catch {
        // plain text
      }
      return {
        detected: true,
        mode: 'rgba_lsb_text',
        rawPayload: printableLead,
        parsedJson,
        alphaLsbAnomalyRatio,
        rgbLsbTransitionRate,
        scannedPixels: totalPixels,
      };
    }
  }

  return {
    detected: false,
    alphaLsbAnomalyRatio,
    rgbLsbTransitionRate,
    scannedPixels: totalPixels,
  };
}

/**
 * Generates an amplified LSB bit-plane image buffer (bit 0 * 255) so users can visually
 * inspect pixelated watermark noise or LSB steganography patterns in browser Canvas.
 */
export function renderLsbBitPlanePreview(
  srcData: Uint8ClampedArray,
  destData: Uint8ClampedArray
): void {
  for (let i = 0; i < srcData.length; i += 4) {
    const rBit = (srcData[i] & 1) * 255;
    const gBit = (srcData[i + 1] & 1) * 255;
    const bBit = (srcData[i + 2] & 1) * 255;
    const aLsbFlag = (srcData[i + 3] & 1) === 0 && srcData[i + 3] >= 254 ? 255 : 0;
    destData[i] = aLsbFlag || rBit;
    destData[i + 1] = gBit;
    destData[i + 2] = bBit;
    destData[i + 3] = 255;
  }
}

/**
 * Strips pixelated LSB steganography noise (and stealth 254/255 alpha markers) from pixels
 * without altering perceptible color quality.
 */
export function scrubPixelLsbTags(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i] & 0xfe;
    data[i + 1] = data[i + 1] & 0xfe;
    data[i + 2] = data[i + 2] & 0xfe;
    if (data[i + 3] === 254) {
      data[i + 3] = 255;
    }
  }
}

/**
 * Embeds a clean stealth_rgbinfo LSB tag into ImageData RGB pixels so an AI-tagged export
 * also retains its pixelated AI tag even if downstream tools re-strip PNG text chunks.
 */
export function embedStealthRgbPayloadIntoImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  payloadText: string
): boolean {
  const magic = textEncoder.encode('stealth_rgbinfo');
  const body = textEncoder.encode(payloadText);
  const totalPayloadBytes = magic.length + 4 + body.length;
  const totalBits = totalPayloadBytes * 8;
  const capacityBits = width * height * 3;
  if (totalBits > capacityBits) return false;

  const fullPacket = new Uint8Array(totalPayloadBytes);
  fullPacket.set(magic, 0);
  new DataView(fullPacket.buffer).setUint32(magic.length, body.length * 8, false);
  fullPacket.set(body, magic.length + 4);

  let gBit = 0;
  for (let i = 0; i < fullPacket.length; i++) {
    const byte = fullPacket[i];
    for (let bit = 7; bit >= 0; bit--) {
      const bitVal = (byte >> bit) & 1;
      const pixLinear = Math.floor(gBit / 3);
      const ch = gBit % 3;
      const x = Math.floor(pixLinear / height);
      const y = pixLinear % height;
      const pIdx = (y * width + x) * 4 + ch;
      data[pIdx] = (data[pIdx] & 0xfe) | bitVal;
      gBit += 1;
    }
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* Unified AI Tag Detection Correlator                                        */
/* -------------------------------------------------------------------------- */

export async function analyzeAiImageTags(params: {
  fileBytes: Uint8Array;
  rawExifTags?: Record<string, unknown> | null;
  pixelData?: { data: Uint8ClampedArray; width: number; height: number } | null;
}): Promise<AiTagAnalysisReport> {
  const { fileBytes, rawExifTags, pixelData } = params;

  const [containerChunks, pixelExtraction] = await Promise.all([
    extractContainerChunks(fileBytes),
    pixelData
      ? extractPixelAiTagsFromImageData(pixelData.data, pixelData.width, pixelData.height)
      : Promise.resolve<PixelStegoExtraction>({
          detected: false,
          alphaLsbAnomalyRatio: 0,
          rgbLsbTransitionRate: 0,
          scannedPixels: 0,
        }),
  ]);

  const signals: AiTagSignal[] = [];
  const extractedParams: ExtractedGenerationParams = {};
  const seenIds = new Set<string>();

  const pushSignal = (sig: AiTagSignal) => {
    if (seenIds.has(sig.id)) return;
    seenIds.add(sig.id);
    signals.push(sig);
  };

  // Build searchable corpus from EXIF/XMP/IPTC + Binary Chunks + Pixel Payload
  const textSources: Array<{ sourceLabel: string; key: string; text: string }> = [];

  if (rawExifTags) {
    for (const [k, v] of Object.entries(rawExifTags)) {
      if (v === null || v === undefined) continue;
      const str = typeof v === 'string' ? v : JSON.stringify(v);
      if (str && !str.startsWith('[Binary data:')) {
        textSources.push({ sourceLabel: `EXIF:${k}`, key: k, text: str });
      }
    }
  }

  for (const ch of containerChunks) {
    textSources.push({ sourceLabel: `${ch.source}:${ch.keyword}`, key: ch.keyword, text: ch.value });
  }

  if (pixelExtraction.detected && pixelExtraction.rawPayload) {
    textSources.push({
      sourceLabel: `Pixel:${pixelExtraction.mode}`,
      key: 'pixel_stego',
      text: pixelExtraction.rawPayload,
    });
    pushSignal({
      id: `pixel-${pixelExtraction.mode}`,
      layer: pixelExtraction.mode?.startsWith('stealth_') ? 'pixel-stealth' : 'pixel-lsb',
      label: `Extracted Pixelated AI Tag (${pixelExtraction.mode})`,
      detail: `Recovered ${pixelExtraction.rawPayload.length} characters directly from image pixel LSB plane.`,
      extractedValue: pixelExtraction.rawPayload,
    });
  }

  for (const item of textSources) {
    const { sourceLabel, key, text } = item;

    // IPTC DigitalSourceType (gold-standard W3C/IPTC/C2PA AI marker)
    if (/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|algorithmicMedia/i.test(text)) {
      const m = text.match(/(?:http:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/)?(compositeWithTrainedAlgorithmicMedia|trainedAlgorithmicMedia|algorithmicMedia)/i);
      const val = m ? m[0] : 'trainedAlgorithmicMedia';
      extractedParams.digitalSourceType = val;
      pushSignal({
        id: 'iptc-digital-source-type',
        layer: 'c2pa',
        label: 'IPTC DigitalSourceType: AI-Generated Media',
        detail: `Declared in ${sourceLabel} (${val}).`,
        extractedValue: val,
      });
    }

    // C2PA Content Credentials markers
    if (/(?:c2pa\.actions|c2pa\.claim|claim_generator|C2PA_JUMBF|jumb\s*c2pa)/i.test(text) || key === 'C2PA_JUMBF') {
      pushSignal({
        id: `c2pa-${sourceLabel}`,
        layer: 'c2pa',
        label: 'C2PA Content Credentials Manifest Found',
        detail: `Embedded cryptographic provenance box detected in ${sourceLabel}.`,
        extractedValue: text.slice(0, 500),
      });
    }

    // Generator rules
    for (const rule of GENERATOR_RULES) {
      if (rule.pattern.test(text)) {
        if (!extractedParams.generator) extractedParams.generator = rule.generator;
        pushSignal({
          id: `gen-${rule.generator}-${rule.layer}`,
          layer: rule.layer,
          label: rule.label,
          generator: rule.generator,
          detail: `Matched ${rule.generator} indicator in ${sourceLabel}.`,
        });
      }
    }

    // Stable Diffusion A1111 / NovelAI / Pixel parameters extraction
    if (
      key.toLowerCase() === 'parameters' ||
      key.toLowerCase() === 'ai_pixel_tag' ||
      /\bSteps:\s*\d+.*\b(?:Sampler|Seed):/s.test(text)
    ) {
      const parsed = parseA1111ParametersText(text);
      Object.assign(extractedParams, {
        ...extractedParams,
        ...Object.fromEntries(Object.entries(parsed).filter(([, v]) => Boolean(v))),
      });
      pushSignal({
        id: `sd-params-${sourceLabel}`,
        layer: sourceLabel.startsWith('Pixel:') ? 'pixel-stealth' : 'prompt-workflow',
        label: 'Diffusion Prompt & Generation Parameters',
        generator: extractedParams.generator || 'Stable Diffusion / WebUI',
        detail: `Extracted prompt/sampler/seed metadata from ${sourceLabel}.`,
        extractedValue: text.slice(0, 1200),
      });
    }

    // ComfyUI JSON workflow prompt
    if (key.toLowerCase() === 'prompt' && text.trim().startsWith('{')) {
      const comfyPrompt = tryExtractComfyPrompt(text);
      if (comfyPrompt && !extractedParams.prompt) {
        extractedParams.prompt = comfyPrompt;
      }
      if (comfyPrompt || /"class_type"/i.test(text)) {
        extractedParams.generator = extractedParams.generator || 'ComfyUI';
        pushSignal({
          id: `comfy-${sourceLabel}`,
          layer: 'prompt-workflow',
          label: 'ComfyUI Execution Graph',
          generator: 'ComfyUI',
          detail: `Detected ComfyUI node workflow JSON in ${sourceLabel}.`,
          extractedValue: comfyPrompt || text.slice(0, 800),
        });
      }
    }

    // Credentia clean AI provenance JSON
    if (key === 'AI_Detection_Summary' || key === 'AI_Generator') {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (typeof parsed.generator === 'string' && !extractedParams.generator) {
          extractedParams.generator = parsed.generator;
        }
        if (typeof parsed.prompt === 'string' && !extractedParams.prompt) {
          extractedParams.prompt = parsed.prompt;
        }
        if (typeof parsed.model === 'string' && !extractedParams.model) {
          extractedParams.model = parsed.model;
        }
        if (typeof parsed.seed === 'string' && !extractedParams.seed) {
          extractedParams.seed = parsed.seed;
        }
      } catch {
        if (key === 'AI_Generator' && text.trim() && !extractedParams.generator) {
          extractedParams.generator = text.trim();
        }
      }
      pushSignal({
        id: `ai-prov-${key}`,
        layer: 'metadata',
        label: 'Embedded AI Provenance Tag',
        generator: extractedParams.generator,
        detail: `Recovered ${key} metadata tag.`,
        extractedValue: text.slice(0, 600),
      });
    }
  }

  // Merge JSON fields extracted directly from pixel stego payload
  if (pixelExtraction.parsedJson) {
    const pj = pixelExtraction.parsedJson;
    if (typeof pj.generator === 'string' && !extractedParams.generator) {
      extractedParams.generator = pj.generator;
    }
    if (typeof pj.prompt === 'string' && !extractedParams.prompt) {
      extractedParams.prompt = pj.prompt;
    }
    if (typeof pj.uc === 'string' && !extractedParams.negativePrompt) {
      extractedParams.negativePrompt = pj.uc;
    }
    if (typeof pj.negativePrompt === 'string' && !extractedParams.negativePrompt) {
      extractedParams.negativePrompt = pj.negativePrompt;
    }
    if (pj.steps !== undefined && !extractedParams.steps) {
      extractedParams.steps = String(pj.steps);
    }
    if (pj.seed !== undefined && !extractedParams.seed) {
      extractedParams.seed = String(pj.seed);
    }
    if (typeof pj.sampler === 'string' && !extractedParams.sampler) {
      extractedParams.sampler = pj.sampler;
    }
    if (typeof pj.model === 'string' && !extractedParams.model) {
      extractedParams.model = pj.model;
    }
  }

  const detected = signals.length > 0;
  const hasC2paOrPixel = signals.some(
    (s) => s.layer === 'c2pa' || s.layer === 'pixel-stealth' || s.layer === 'pixel-lsb'
  );
  const confidence: AiTagAnalysisReport['confidence'] = !detected
    ? 'none'
    : hasC2paOrPixel || signals.length >= 2
    ? 'confirmed'
    : signals[0].layer === 'prompt-workflow'
    ? 'high'
    : 'medium';

  const primaryGenerator =
    extractedParams.generator ||
    signals.find((s) => s.generator)?.generator ||
    (extractedParams.digitalSourceType ? 'AI Generator (IPTC / C2PA Declared)' : detected ? 'AI Provenance Tag Detected' : null);

  const verdictLabel = detected
    ? `AI-Generated Tag Found${primaryGenerator ? `: ${primaryGenerator}` : ''}`
    : 'No Embedded or Pixelated AI Tags Found';

  const summary = detected
    ? `Detected ${signals.length} AI provenance signal(s) across ${Array.from(new Set(signals.map((s) => s.layer))).join(', ')}.`
    : 'Scanned EXIF/XMP/IPTC metadata, PNG/JPEG/WebP binary boxes (C2PA/tEXt/zTXt/iTXt), and pixel LSB steganography layers with zero AI tags matched.';

  return {
    detected,
    confidence,
    primaryGenerator,
    verdictLabel,
    summary,
    signals,
    extractedParams,
    containerChunks,
    pixelExtraction,
  };
}

/* -------------------------------------------------------------------------- */
/* Clean PNG tEXt Provenance Injector (CRC-32 Validated)                      */
/* -------------------------------------------------------------------------- */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildPngTextChunk(keyword: string, value: string): Uint8Array {
  const keyBytes = textEncoder.encode(keyword.slice(0, 79));
  const valBytes = textEncoder.encode(value);
  const dataLen = keyBytes.length + 1 + valBytes.length;
  const chunk = new Uint8Array(12 + dataLen);
  const view = new DataView(chunk.buffer);

  view.setUint32(0, dataLen, false);
  chunk[4] = 0x74; // 't'
  chunk[5] = 0x45; // 'E'
  chunk[6] = 0x58; // 'X'
  chunk[7] = 0x74; // 't'
  chunk.set(keyBytes, 8);
  chunk[8 + keyBytes.length] = 0;
  chunk.set(valBytes, 8 + keyBytes.length + 1);

  const crc = crc32(chunk.subarray(4, 8 + dataLen));
  view.setUint32(8 + dataLen, crc, false);
  return chunk;
}

/**
 * Injects sanitized AI provenance PNG tEXt chunks right before IEND (strip-safe: excludes GPS,
 * camera Make/Model, and timestamps while preserving detected AI tags and prompts cleanly).
 */
export function injectAiTagsIntoCleanPng(
  cleanPngBytes: Uint8Array,
  report: AiTagAnalysisReport
): Uint8Array {
  if (!isPngSignature(cleanPngBytes) || !report.detected) {
    return cleanPngBytes;
  }

  // Locate IEND chunk at the end of clean PNG
  const iendSig = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
  let iendOffset = -1;
  for (let i = cleanPngBytes.length - iendSig.length; i >= 8; i--) {
    let matched = true;
    for (let j = 0; j < iendSig.length; j++) {
      if (cleanPngBytes[i + j] !== iendSig[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      iendOffset = i;
      break;
    }
  }
  if (iendOffset === -1) return cleanPngBytes;

  const chunksToInsert: Uint8Array[] = [];
  chunksToInsert.push(
    buildPngTextChunk(
      'DigitalSourceType',
      report.extractedParams.digitalSourceType ||
        'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'
    )
  );
  chunksToInsert.push(
    buildPngTextChunk('AI_Generator', report.primaryGenerator || 'AI-Generated Media')
  );
  chunksToInsert.push(
    buildPngTextChunk(
      'AI_Detection_Summary',
      JSON.stringify({
        detectedBy: 'Credentia AI Tag Finder',
        confidence: report.confidence,
        generator: report.primaryGenerator,
        prompt: report.extractedParams.prompt,
        model: report.extractedParams.model,
        seed: report.extractedParams.seed,
        layers: Array.from(new Set(report.signals.map((s) => s.layer))),
      })
    )
  );

  if (report.extractedParams.rawParameters) {
    chunksToInsert.push(buildPngTextChunk('parameters', report.extractedParams.rawParameters));
  } else if (report.pixelExtraction.rawPayload) {
    chunksToInsert.push(buildPngTextChunk('AI_Pixel_Tag', report.pixelExtraction.rawPayload));
  }

  const insertedBytes = chunksToInsert.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(cleanPngBytes.byteLength + insertedBytes);
  out.set(cleanPngBytes.subarray(0, iendOffset), 0);
  let pos = iendOffset;
  for (const chunk of chunksToInsert) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  out.set(cleanPngBytes.subarray(iendOffset), pos);
  return out;
}
