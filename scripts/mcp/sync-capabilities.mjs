#!/usr/bin/env node
/**
 * Syncs mcp/compatibility-manifest.json and reports added, modified, deprecated, or removed tools.
 * Pass --check to fail with exit code 1 if the manifest is out of date.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MANIFEST_PATH,
  buildCompatibilityManifest,
  diffManifests,
  loadManifest,
  saveManifest,
} from '../../mcp/capabilitySync.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_MANIFEST_PATH = path.resolve(__dirname, '../../src/data/mcpManifest.generated.json');

const checkMode = process.argv.includes('--check');
const previous = loadManifest(DEFAULT_MANIFEST_PATH);
const current = buildCompatibilityManifest();
const diff = diffManifests(previous, current);

if (checkMode) {
  if (diff.catalogChanged) {
    console.error('[mcp:sync] Compatibility manifest is out of date.');
    console.error(JSON.stringify(diff, null, 2));
    process.exit(1);
  }
  console.log(
    `[mcp:sync] OK — ${current.totalMcpTools} MCP tools match manifest hash ${current.catalogHash}.`
  );
  if (current.coverage.unmappedWebTools.length > 0) {
    console.log(
      `[mcp:sync] Unmapped web tools (${current.coverage.unmappedWebTools.length}): ${current.coverage.unmappedWebTools.join(', ')}`
    );
  }
  process.exit(0);
}

saveManifest(current, DEFAULT_MANIFEST_PATH);
fs.writeFileSync(FRONTEND_MANIFEST_PATH, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
console.log(`[mcp:sync] Wrote ${DEFAULT_MANIFEST_PATH} and ${FRONTEND_MANIFEST_PATH}`);
console.log(
  `[mcp:sync] ${current.totalMcpTools} MCP tools | ${current.browserOnlyCount} browser-only | hash ${current.catalogHash}`
);
console.log(
  `[mcp:sync] Changes: +${diff.added.length} added, ~${diff.modified.length} modified, !${diff.deprecated.length} deprecated, -${diff.removed.length} removed`
);
if (current.coverage.unmappedWebTools.length > 0) {
  console.log(
    `[mcp:sync] Unmapped web tools: ${current.coverage.unmappedWebTools.join(', ')}`
  );
}
