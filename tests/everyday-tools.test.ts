import test from 'node:test';
import assert from 'node:assert/strict';

import { detectFileKind, detectPastedTextKind, formatBytes } from '../src/utils/fileDetect.ts';
import { formatJson } from '../src/utils/jsonTools.ts';
import { csvToJson, jsonToCsv, parseCsv } from '../src/utils/csvTools.ts';
import { inspectPdfBytes } from '../src/utils/pdfInspector.ts';
import { extractZipEntryBytes, inspectZipBytes } from '../src/utils/zipInspector.ts';
import { sanitizeSvg } from '../src/utils/svgSanitizer.ts';
import { analyzeText, computeTextDiff, convertCase } from '../src/utils/textTools.ts';
import { explainCron, formatRelativeTime, generateNanoId, generateUuidV4, generateUuidV7 } from '../src/utils/idAndTime.ts';

function buildMinimalStoreZip(entryName: string, content: string): Uint8Array {
  const enc = new TextEncoder();
  const nameBytes = enc.encode(entryName);
  const dataBytes = enc.encode(content);
  const totalLen = 30 + nameBytes.length + dataBytes.length + 46 + nameBytes.length + 22;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);

  // Local file header
  let o = 0;
  view.setUint32(o, 0x04034b50, true); o += 4;
  view.setUint16(o, 20, true); o += 2; // version needed
  view.setUint16(o, 0, true); o += 2; // flags
  view.setUint16(o, 0, true); o += 2; // method STORE
  view.setUint16(o, 0, true); o += 2; // time
  view.setUint16(o, 0, true); o += 2; // date
  view.setUint32(o, 0x12345678, true); o += 4; // crc placeholder
  view.setUint32(o, dataBytes.length, true); o += 4; // compressed size
  view.setUint32(o, dataBytes.length, true); o += 4; // uncompressed size
  view.setUint16(o, nameBytes.length, true); o += 2; // name len
  view.setUint16(o, 0, true); o += 2; // extra len
  buf.set(nameBytes, o); o += nameBytes.length;
  buf.set(dataBytes, o); o += dataBytes.length;

  // Central directory header
  const cdOffset = o;
  view.setUint32(o, 0x02014b50, true); o += 4;
  view.setUint16(o, 20, true); o += 2; // version made
  view.setUint16(o, 20, true); o += 2; // version needed
  view.setUint16(o, 0, true); o += 2; // flags
  view.setUint16(o, 0, true); o += 2; // method STORE
  view.setUint16(o, 0, true); o += 2; // time
  view.setUint16(o, 0, true); o += 2; // date
  view.setUint32(o, 0x12345678, true); o += 4; // crc
  view.setUint32(o, dataBytes.length, true); o += 4; // comp size
  view.setUint32(o, dataBytes.length, true); o += 4; // uncomp size
  view.setUint16(o, nameBytes.length, true); o += 2; // name len
  view.setUint16(o, 0, true); o += 2; // extra len
  view.setUint16(o, 0, true); o += 2; // comment len
  view.setUint16(o, 0, true); o += 2; // disk
  view.setUint16(o, 0, true); o += 2; // internal attr
  view.setUint32(o, 0, true); o += 4; // external attr
  view.setUint32(o, 0, true); o += 4; // local header offset
  buf.set(nameBytes, o); o += nameBytes.length;
  const cdSize = o - cdOffset;

  // EOCD record
  view.setUint32(o, 0x06054b50, true); o += 4;
  view.setUint16(o, 0, true); o += 2;
  view.setUint16(o, 0, true); o += 2;
  view.setUint16(o, 1, true); o += 2; // entries on disk
  view.setUint16(o, 1, true); o += 2; // total entries
  view.setUint32(o, cdSize, true); o += 4;
  view.setUint32(o, cdOffset, true); o += 4;
  view.setUint16(o, 0, true);

  return buf;
}

test('fileDetect: magic bytes, extensions, and pasted content', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(2048), '2.0 KB');

  const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  assert.equal(detectFileKind('renamed.bin', 'application/octet-stream', pdfHeader).kind, 'pdf');

  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  assert.equal(detectFileKind('photo.png', 'image/png', pngHeader).kind, 'image');

  assert.equal(detectFileKind('logo.svg', 'image/svg+xml').kind, 'svg');
  assert.equal(detectFileKind('track.mp3', 'audio/mpeg').kind, 'audio');
  assert.equal(detectFileKind('data.csv', 'text/csv').kind, 'csv');

  assert.equal(detectPastedTextKind('https://example.com/check').kind, 'url');
  assert.equal(detectPastedTextKind('{"ok":true,"n":1}').kind, 'json');
  assert.equal(
    detectPastedTextKind('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123').kind,
    'jwt'
  );
  assert.equal(detectPastedTextKind('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI user@host').kind, 'ssh-key');
  assert.equal(detectPastedTextKind('-----BEGIN CERTIFICATE-----\nMII\n-----END CERTIFICATE-----').kind, 'cert');
  assert.equal(detectPastedTextKind('<svg viewBox="0 0 10 10"></svg>').kind, 'svg');
  assert.equal(detectPastedTextKind('a,b\n1,2\n3,4').kind, 'csv');
});

test('jsonTools: format, sort keys, minify, and report invalid JSON', () => {
  const formatted = formatJson('{"b":2,"a":1}', { indent: 2, sortKeys: true });
  assert.equal(formatted.stats.valid, true);
  assert.equal(formatted.stats.keyCount, 2);
  assert.equal(formatted.output, '{\n  "a": 1,\n  "b": 2\n}');

  const minified = formatJson('{\n "x" : [1, 2] \n}', { indent: 'minify', sortKeys: false });
  assert.equal(minified.output, '{"x":[1,2]}');

  const broken = formatJson('{"a": }', { indent: 2, sortKeys: false });
  assert.equal(broken.stats.valid, false);
  assert.ok(broken.stats.error);
});

test('csvTools: RFC 4180 parsing and formula-safe JSON->CSV conversion', () => {
  const parsed = parseCsv('name,note\n"Alice","Hello, ""world"""\nBob,Simple');
  assert.equal(parsed.columnCount, 2);
  assert.equal(parsed.totalRows, 2);
  assert.equal(parsed.rows[0][1], 'Hello, "world"');

  const jsonRows = csvToJson(parsed);
  assert.equal(jsonRows[1].name, 'Bob');

  const exported = jsonToCsv(JSON.stringify([{ name: 'Eve', formula: '=SUM(A1:A2)' }]), ',', true);
  assert.ok(exported.csv);
  assert.ok(exported.csv.includes("'=SUM(A1:A2)"));
});

test('pdfInspector: detects version, pages, metadata, and safety flags', () => {
  const samplePdf = new TextEncoder().encode(
    '%PDF-1.7\n1 0 obj << /Title (Report Draft) /Author (Credentia) /CreationDate (D:20261219080000) >> endobj\n2 0 obj << /Type /Page >> endobj\n3 0 obj << /Type /Page /JavaScript (alert) /URI (https://example.com) >> endobj'
  );
  const res = inspectPdfBytes(samplePdf);
  assert.equal(res.validPdf, true);
  assert.equal(res.version, '1.7');
  assert.equal(res.pageCount, 2);
  assert.equal(res.metadata.Title, 'Report Draft');
  assert.equal(res.metadata.Author, 'Credentia');
  assert.ok(res.safetyFlags.some((f) => f.id === 'js' && f.severity === 'danger'));
  assert.ok(res.safetyFlags.some((f) => f.id === 'uri'));

  const notPdf = inspectPdfBytes(new TextEncoder().encode('hello world'));
  assert.equal(notPdf.validPdf, false);
});

test('zipInspector: reads central directory, detects zip-slip, and extracts STORE entry', async () => {
  const safeZip = buildMinimalStoreZip('notes/hello.txt', 'hello local zip');
  const res = inspectZipBytes(safeZip);
  assert.equal(res.validZip, true);
  assert.equal(res.entries.length, 1);
  assert.equal(res.unsafePathCount, 0);
  const extracted = await extractZipEntryBytes(safeZip, res.entries[0]);
  assert.equal(new TextDecoder().decode(extracted), 'hello local zip');

  const slipZip = buildMinimalStoreZip('../evil.sh', 'echo test');
  const slipRes = inspectZipBytes(slipZip);
  assert.equal(slipRes.unsafePathCount, 1);
  assert.equal(slipRes.entries[0].isUnsafePath, true);
});

test('svgSanitizer: removes script, foreignObject, handlers, and javascript URIs', () => {
  const dirty = `<svg width="64" height="64" onload="alert(1)"><script>evil()</script><foreignObject><div>x</div></foreignObject><a href="javascript:alert(2)"><circle cx="32" cy="32" r="20"/></a></svg>`;
  const res = sanitizeSvg(dirty);
  assert.equal(res.validSvg, true);
  assert.equal(res.dimensions, '64 × 64');
  assert.ok(!res.sanitized.includes('<script'));
  assert.ok(!res.sanitized.includes('onload='));
  assert.ok(!res.sanitized.includes('foreignObject'));
  assert.ok(!res.sanitized.includes('javascript:'));
  assert.ok(res.removedItems.length >= 4);
});

test('textTools: word stats, case conversions, and LCS diff', () => {
  const stats = analyzeText('Hello security world.\n\nHello again world!');
  assert.equal(stats.words, 6);
  assert.equal(stats.paragraphs, 2);
  assert.equal(stats.sentences, 2);
  assert.equal(stats.topKeywords[0].word, 'hello');
  assert.equal(stats.topKeywords[0].count, 2);

  assert.equal(convertCase('Hello World Test', 'snake'), 'hello_world_test');
  assert.equal(convertCase('hello_world_test', 'camel'), 'helloWorldTest');
  assert.equal(convertCase('Café Security Guide!', 'slug'), 'cafe-security-guide');

  const diff = computeTextDiff('a\nb\nc', 'a\nB\nd', { ignoreCase: true });
  assert.equal(diff.unchanged, 2);
  assert.equal(diff.added, 1);
  assert.equal(diff.removed, 1);
});

test('idAndTime: UUID v4/v7, NanoID, relative time, and cron explainer', () => {
  const v4 = generateUuidV4();
  assert.match(v4, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const v7 = generateUuidV7(1766160000000);
  assert.match(v7, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  const nano = generateNanoId(16);
  assert.equal(nano.length, 16);

  assert.equal(formatRelativeTime(10000, 10000), 'just now');
  assert.equal(formatRelativeTime(10000 + 120000, 10000), '2m from now');
  assert.equal(formatRelativeTime(10000 - 3600000, 10000), '1h ago');

  const cron = explainCron('*/15 * * * *', new Date('2026-12-19T08:00:00Z'));
  assert.equal(cron.valid, true);
  assert.equal(cron.nextRuns.length, 5);
  assert.equal(explainCron('bad cron').valid, false);
});
