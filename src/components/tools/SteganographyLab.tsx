import React, { useState, useRef, useEffect } from 'react';
import { Upload, Download, Lock, Unlock } from 'lucide-react';
import { formatBytes } from '../../utils/download';
import { useFileDrop } from '../../context/FileDropContext';
import {
  ClearAction,
  CopyButton,
  DownloadButton,
  FieldLabel,
  InlineAlert,
  SegmentedControl,
  StatusBadge,
} from '../ui/WorkbenchUI';

const MAGIC_HEADER = [0x53, 0x54, 0x45, 0x47]; // 'STEG'
const MAX_PAYLOAD_BYTES = 500_000;

interface ImageMeta {
  width: number;
  height: number;
  availableBits: number;
  availableBytes: number;
}

export const SteganographyLab: React.FC = () => {
  const [mode, setMode] = useState<'embed' | 'extract'>('embed');
  const [secretText, setSecretText] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageMeta, setImageMeta] = useState<ImageMeta | null>(null);
  const [embeddedImageUrl, setEmbeddedImageUrl] = useState<string | null>(null);
  const [extractedMessage, setExtractedMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'safe' | 'danger' | 'info' | 'warn' } | null>(null);
  const { consumeForTool } = useFileDrop();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dropped = consumeForTool('steganography-lab');
    const file = dropped?.file;
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setStatusMsg({ text: 'Select a valid PNG, JPEG, or WebP carrier image.', tone: 'danger' });
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    loadImage(nextUrl)
      .then((img) => {
        const availableBits = img.width * img.height * 3;
        const availableBytes = Math.max(0, Math.floor(availableBits / 8) - 8);
        setImageFile(file);
        setPreviewUrl(nextUrl);
        setImageMeta({ width: img.width, height: img.height, availableBits, availableBytes });
        setEmbeddedImageUrl(null);
        setExtractedMessage(null);
        setStatusMsg(null);
      })
      .catch(() => {
        URL.revokeObjectURL(nextUrl);
        setStatusMsg({ text: 'Unable to read image dimensions.', tone: 'danger' });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeForTool]);

  // Revoke object URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode the selected image file.'));
      img.src = src;
    });

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl(null);
    setImageMeta(null);
    setEmbeddedImageUrl(null);
    setExtractedMessage(null);
    setSecretText('');
    setStatusMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setStatusMsg({ text: 'Select a valid PNG, JPEG, or WebP carrier image.', tone: 'danger' });
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    try {
      const img = await loadImage(nextUrl);
      const availableBits = img.width * img.height * 3; // 1 bit per R/G/B channel
      const availableBytes = Math.max(0, Math.floor(availableBits / 8) - 8); // subtract 8-byte header

      setImageFile(file);
      setPreviewUrl(nextUrl);
      setImageMeta({
        width: img.width,
        height: img.height,
        availableBits,
        availableBytes,
      });
      setEmbeddedImageUrl(null);
      setExtractedMessage(null);
      setStatusMsg(
        file.type === 'image/jpeg' && mode === 'extract'
          ? {
              text: 'JPEG uses lossy compression, which destroys least-significant-bit (LSB) payloads. Use a lossless PNG file when extracting.',
              tone: 'warn',
            }
          : null
      );
    } catch (err) {
      URL.revokeObjectURL(nextUrl);
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Unable to read image dimensions.',
        tone: 'danger',
      });
    }
  };

  const secretByteLength = new TextEncoder().encode(secretText).length;
  const capacityRatio =
    imageMeta && imageMeta.availableBytes > 0
      ? Math.min(100, Math.round((secretByteLength / imageMeta.availableBytes) * 100))
      : 0;
  const overCapacity = Boolean(imageMeta && secretByteLength > imageMeta.availableBytes);

  const handleEmbed = async () => {
    if (!previewUrl || !imageFile || !secretText.trim()) {
      setStatusMsg({ text: 'Select a carrier image and enter a message to conceal.', tone: 'danger' });
      return;
    }

    setIsProcessing(true);
    setStatusMsg(null);
    setEmbeddedImageUrl(null);

    try {
      const img = await loadImage(previewUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');

      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = imgData.data;

      const textBytes = new TextEncoder().encode(secretText);
      const totalBytes = MAGIC_HEADER.length + 4 + textBytes.length;
      const availableBits = (pixels.length / 4) * 3;
      const requiredBits = totalBytes * 8;

      if (textBytes.length > MAX_PAYLOAD_BYTES) {
        throw new Error(`Payload exceeds the ${formatBytes(MAX_PAYLOAD_BYTES)} safety limit.`);
      }
      if (requiredBits > availableBits) {
        throw new Error(
          `Image too small. Required ${requiredBits.toLocaleString()} bits, available ${availableBits.toLocaleString()} bits.`
        );
      }

      const payload = new Uint8Array(totalBytes);
      payload.set(MAGIC_HEADER, 0);
      const len = textBytes.length >>> 0;
      payload[4] = (len >>> 24) & 0xff;
      payload[5] = (len >>> 16) & 0xff;
      payload[6] = (len >>> 8) & 0xff;
      payload[7] = len & 0xff;
      payload.set(textBytes, 8);

      let bitIndex = 0;
      const totalBits = totalBytes * 8;
      for (let i = 0; i < pixels.length && bitIndex < totalBits; i++) {
        if ((i + 1) % 4 === 0) continue; // skip alpha channel
        const byteIdx = bitIndex >>> 3;
        const bitOffset = 7 - (bitIndex & 7);
        const bit = (payload[byteIdx] >>> bitOffset) & 1;
        pixels[i] = (pixels[i] & 0xfe) | bit;
        bitIndex++;
      }

      ctx.putImageData(imgData, 0, 0);
      const dataUrl = canvas.toDataURL('image/png');
      setEmbeddedImageUrl(dataUrl);
      setStatusMsg({
        text: `Embedded ${textBytes.length.toLocaleString()} UTF-8 bytes into ${img.width}×${img.height} pixels. Download as lossless PNG so messaging apps or JPEG conversion do not erase the bits.`,
        tone: 'safe',
      });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Failed to embed message into image.',
        tone: 'danger',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExtract = async () => {
    if (!previewUrl || !imageFile) {
      setStatusMsg({ text: 'Upload a PNG image to inspect for a hidden payload.', tone: 'danger' });
      return;
    }

    setIsProcessing(true);
    setStatusMsg(null);
    setExtractedMessage(null);

    try {
      const img = await loadImage(previewUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');

      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = imgData.data;

      const headerBytes = new Uint8Array(8);
      let bitIndex = 0;
      for (let i = 0; i < pixels.length && bitIndex < 64; i++) {
        if ((i + 1) % 4 === 0) continue;
        const byteIdx = bitIndex >>> 3;
        headerBytes[byteIdx] = (headerBytes[byteIdx] << 1) | (pixels[i] & 1);
        bitIndex++;
      }

      const isMagic = MAGIC_HEADER.every((b, idx) => headerBytes[idx] === b);
      if (!isMagic) {
        setStatusMsg({
          text: 'No Credentia STEG signature header was found in the least significant bits of this image.',
          tone: 'info',
        });
        return;
      }

      // Unsigned 32-bit length decoding
      const msgLen =
        (((headerBytes[4] << 24) |
          (headerBytes[5] << 16) |
          (headerBytes[6] << 8) |
          headerBytes[7]) >>> 0);

      const maxAvailableBytes = Math.max(0, Math.floor(((pixels.length / 4) * 3) / 8) - 8);
      if (msgLen === 0 || msgLen > MAX_PAYLOAD_BYTES || msgLen > maxAvailableBytes) {
        throw new Error(`Invalid or corrupted payload length header (${msgLen} bytes).`);
      }

      const totalBitsToRead = (8 + msgLen) * 8;
      const fullPayload = new Uint8Array(8 + msgLen);
      bitIndex = 0;
      for (let i = 0; i < pixels.length && bitIndex < totalBitsToRead; i++) {
        if ((i + 1) % 4 === 0) continue;
        const byteIdx = bitIndex >>> 3;
        fullPayload[byteIdx] = (fullPayload[byteIdx] << 1) | (pixels[i] & 1);
        bitIndex++;
      }

      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(fullPayload.slice(8, 8 + msgLen));
      setExtractedMessage(decoded);
      setStatusMsg({
        text: `Recovered ${msgLen.toLocaleString()} bytes (${decoded.length.toLocaleString()} characters) from image pixels.`,
        tone: 'safe',
      });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Extraction failed.',
        tone: 'danger',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Steganography mode"
          value={mode}
          onChange={(next) => {
            setMode(next);
            setStatusMsg(null);
          }}
          options={[
            { value: 'embed', label: 'Embed Message', icon: <Lock className="w-3.5 h-3.5" /> },
            { value: 'extract', label: 'Extract Message', icon: <Unlock className="w-3.5 h-3.5" /> },
          ]}
        />
        {(imageFile || secretText) && (
          <ClearAction
            label="Reset"
            title="Clear steganography workspace?"
            description="Removes the loaded image, message text, and any generated output from browser memory."
            onConfirmClear={reset}
          />
        )}
      </div>

      <InlineAlert tone="info" title="Encoding vs. Encryption">
        LSB steganography conceals plaintext inside pixel bits — it does not encrypt it. For confidentiality, encrypt your payload first (e.g., in AES-GCM Vault) before embedding.
      </InlineAlert>

      {/* Carrier image input */}
      <div className="space-y-2">
        <FieldLabel htmlFor="steg-file-input">Carrier Image (PNG recommended for lossless fidelity)</FieldLabel>
        <div
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className="rounded-md border border-dashed border-strong hover:border-accent-border bg-surface-inset p-5 cursor-pointer transition-colors"
        >
          <input
            id="steg-file-input"
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
          />
          {imageFile && previewUrl && imageMeta ? (
            <div className="flex flex-wrap items-center gap-4">
              <img
                src={previewUrl}
                alt={imageFile.name}
                className="w-14 h-14 object-cover rounded border border-hairline shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-medium text-ink truncate">{imageFile.name}</p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-ink-muted">
                  <span>{imageMeta.width}×{imageMeta.height}</span>
                  <span>·</span>
                  <span>{formatBytes(imageFile.size)}</span>
                  <span>·</span>
                  <span>Capacity: {formatBytes(Math.min(imageMeta.availableBytes, MAX_PAYLOAD_BYTES))}</span>
                </div>
              </div>
              <StatusBadge tone={imageFile.type === 'image/png' ? 'safe' : 'warn'}>
                {imageFile.type.split('/')[1].toUpperCase()}
              </StatusBadge>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-3 text-center">
              <Upload className="w-5 h-5 text-ink-muted" />
              <span className="text-xs font-medium text-ink-2">Click to select carrier image</span>
              <span className="text-[11px] text-ink-muted">Output is always exported as lossless PNG</span>
            </div>
          )}
        </div>
      </div>

      {mode === 'embed' ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <FieldLabel
              htmlFor="steg-secret-input"
              right={
                <span className={`font-mono text-[11px] ${overCapacity ? 'text-danger' : 'text-ink-muted'}`}>
                  {secretByteLength.toLocaleString()} bytes
                  {imageMeta ? ` / ${Math.min(imageMeta.availableBytes, MAX_PAYLOAD_BYTES).toLocaleString()} B` : ''}
                </span>
              }
            >
              Plaintext Payload
            </FieldLabel>
            <textarea
              id="steg-secret-input"
              value={secretText}
              onChange={(e) => setSecretText(e.target.value)}
              placeholder="Enter text or AES-GCM ciphertext to conceal inside RGB pixel bits…"
              className="w-full h-28 rounded-md border border-hairline bg-surface-inset p-3.5 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none resize-y leading-relaxed"
            />

            {imageMeta && (
              <div className="space-y-1 pt-1">
                <div className="h-1.5 w-full rounded bg-surface-raised overflow-hidden border border-hairline">
                  <div
                    className={`h-full transition-all ${
                      overCapacity
                        ? 'bg-danger'
                        : capacityRatio > 75
                        ? 'bg-warn'
                        : 'bg-accent'
                    }`}
                    style={{ width: `${Math.max(secretByteLength > 0 ? 2 : 0, capacityRatio)}%` }}
                  />
                </div>
                <p className="text-[11px] text-ink-muted">
                  Pixel capacity used: {capacityRatio}% (3 bits per pixel across R/G/B channels)
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleEmbed}
            disabled={!imageFile || !secretText.trim() || overCapacity || isProcessing}
            className="w-full rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[42px]"
          >
            {isProcessing ? 'Embedding payload…' : 'Embed Message into PNG'}
          </button>

          {embeddedImageUrl && (
            <div className="rounded-md border border-safe-border bg-surface-inset p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={embeddedImageUrl}
                  alt="Embedded output"
                  className="w-12 h-12 object-cover rounded border border-hairline"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-safe-ink">Lossless PNG ready</p>
                  <p className="text-[11px] text-ink-muted">Save without re-compressing to JPEG.</p>
                </div>
              </div>
              <a
                href={embeddedImageUrl}
                download={`stego_${(imageFile?.name || 'image').replace(/\.[^.]+$/, '')}.png`}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs px-3.5 py-2 transition-colors min-h-[38px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </a>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleExtract}
            disabled={!imageFile || isProcessing}
            className="w-full rounded-md bg-accent hover:bg-accent-hover text-on-accent font-semibold text-xs py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[42px]"
          >
            {isProcessing ? 'Scanning pixel LSBs…' : 'Scan & Extract Hidden Payload'}
          </button>

          {extractedMessage !== null && (
            <div className="rounded-md border border-hairline bg-surface-inset p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-safe-ink">Extracted Payload</span>
                <div className="flex items-center gap-2">
                  <CopyButton text={extractedMessage} label="Copy" />
                  <DownloadButton
                    filename="extracted-payload.txt"
                    content={extractedMessage}
                    label="Save TXT"
                  />
                </div>
              </div>
              <pre className="p-3 rounded border border-hairline bg-surface font-mono text-xs text-ink whitespace-pre-wrap break-all select-all max-h-60 overflow-y-auto">
                {extractedMessage}
              </pre>
            </div>
          )}
        </div>
      )}

      {statusMsg && <InlineAlert tone={statusMsg.tone}>{statusMsg.text}</InlineAlert>}
    </div>
  );
};
