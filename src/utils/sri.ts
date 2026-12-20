export type SriAlgorithm = 'sha256' | 'sha384' | 'sha512';

export interface ParsedSri {
  valid: boolean;
  tokens: Array<{ algorithm: string; digest: string; validLength: boolean }>;
  error?: string;
}

const EXPECTED_B64_LENGTH: Record<string, number> = {
  sha256: 44, // 32 bytes base64
  sha384: 64, // 48 bytes base64
  sha512: 88, // 64 bytes base64
};

export function parseSriIntegrity(raw: string): ParsedSri {
  const cleaned = raw.trim().replace(/^integrity\s*=\s*/i, '').replace(/^["']|["']$/g, '').trim();
  if (!cleaned) {
    return { valid: false, tokens: [], error: 'Enter an integrity attribute value (e.g. sha384-...).' };
  }

  const parts = cleaned.split(/\s+/).filter(Boolean);
  const tokens: ParsedSri['tokens'] = [];

  for (const part of parts) {
    const dashIdx = part.indexOf('-');
    if (dashIdx <= 0) {
      return { valid: false, tokens: [], error: `Malformed SRI token "${part}". Expected format alg-base64digest.` };
    }
    const algorithm = part.slice(0, dashIdx).toLowerCase();
    const digest = part.slice(dashIdx + 1);
    if (!Object.hasOwn(EXPECTED_B64_LENGTH, algorithm)) {
      return {
        valid: false,
        tokens: [],
        error: `Unsupported algorithm "${algorithm}". Use sha256, sha384, or sha512.`,
      };
    }
    const validBase64 = /^[A-Za-z0-9+/]+=*$/.test(digest);
    const validLength = validBase64 && digest.length === EXPECTED_B64_LENGTH[algorithm];
    tokens.push({ algorithm, digest, validLength });
  }

  return {
    valid: tokens.length > 0 && tokens.every((t) => t.validLength),
    tokens,
    error: tokens.every((t) => t.validLength)
      ? undefined
      : 'One or more digests do not match the expected Base64 byte length for their algorithm.',
  };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildSriHtmlTag(
  kind: 'script' | 'stylesheet',
  url: string,
  integrity: string,
  crossOrigin: 'anonymous' | 'use-credentials' = 'anonymous'
): string {
  const safeUrl = escapeHtmlAttr(url.trim() || 'https://cdn.example.com/asset.js');
  const safeIntegrity = escapeHtmlAttr(integrity.trim());
  if (kind === 'stylesheet') {
    return `<link rel="stylesheet" href="${safeUrl}" integrity="${safeIntegrity}" crossorigin="${crossOrigin}">`;
  }
  return `<script src="${safeUrl}" integrity="${safeIntegrity}" crossorigin="${crossOrigin}"></script>`;
}

export async function computeSriDigest(
  data: ArrayBuffer | Uint8Array,
  algorithm: SriAlgorithm
): Promise<string> {
  const subtleName =
    algorithm === 'sha512' ? 'SHA-512' : algorithm === 'sha384' ? 'SHA-384' : 'SHA-256';
  const inputBuffer = data instanceof Uint8Array ? data : new Uint8Array(data);
  const copy = new Uint8Array(inputBuffer.byteLength);
  copy.set(inputBuffer);
  const digest = await crypto.subtle.digest(subtleName, copy.buffer);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `${algorithm}-${btoa(binary)}`;
}
