#!/usr/bin/env node
/**
 * Builds a self-contained Credentia Local Engine binary using Node.js 22 SEA
 * (Single Executable Application) so end users need ZERO Node.js, Python,
 * Docker, or WSL installed locally.
 *
 * Usage (on target OS runner, e.g., inside .github/workflows/release-engine.yml):
 *   node scripts/build-engine-sea.mjs --platform windows-x64 --out dist-engine
 *
 * Prerequisites on the BUILD machine only:
 *   - Node.js 22+
 *   - esbuild (installed transiently via npx esbuild)
 *   - postject (installed transiently via npx postject)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const platformKey = getArg('--platform', `${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`);
const outDir = path.resolve(getArg('--out', 'dist-engine'));
const version = JSON.parse(fs.readFileSync('public/engine-manifest.json', 'utf8')).version || '1.1.0';

const filenames = {
  'windows-x64': 'credentia-engine-windows-x64.exe',
  'windows-arm64': 'credentia-engine-windows-arm64.exe',
  'linux-x64': 'credentia-engine-linux-x64',
  'darwin-arm64': 'credentia-engine-darwin-arm64',
  'darwin-x64': 'credentia-engine-darwin-x64',
};

const outName = filenames[platformKey];
if (!outName) {
  console.error(`Unsupported --platform "${platformKey}". Expected one of: ${Object.keys(filenames).join(', ')}`);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const bundlePath = path.join(outDir, 'engine.cjs');
const blobPath = path.join(outDir, 'sea-prep.blob');
const seaConfigPath = path.join(outDir, 'sea-config.json');
const finalBin = path.join(outDir, outName);

// 1. Bundle engine/server.ts into single CJS script (required by Node 22 SEA)
execFileSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  [
    '--yes',
    'esbuild',
    'engine/server.ts',
    '--bundle',
    '--platform=node',
    '--format=cjs',
    '--target=node22',
    `--outfile=${bundlePath}`,
  ],
  { stdio: 'inherit' }
);

// 2. Write SEA config & generate injection blob
fs.writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: bundlePath,
      output: blobPath,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: true,
    },
    null,
    2
  )
);
execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], { stdio: 'inherit' });

// 3. Copy Node binary and inject blob with postject
fs.copyFileSync(process.execPath, finalBin);
if (process.platform === 'darwin') {
  execFileSync('codesign', ['--remove-signature', finalBin], { stdio: 'inherit' });
}
const postjectArgs = [
  '--yes',
  'postject',
  finalBin,
  'NODE_SEA_BLOB',
  blobPath,
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
];
if (process.platform === 'darwin') {
  postjectArgs.push('--macho-segment-name', 'NODE_SEA');
}
execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', postjectArgs, { stdio: 'inherit' });

if (process.platform === 'darwin') {
  execFileSync('codesign', ['--sign', '-', finalBin], { stdio: 'inherit' });
}

// 4. Compute SHA-256 checksum & write metadata
const bytes = fs.readFileSync(finalBin);
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
fs.writeFileSync(path.join(outDir, `${outName}.sha256`), `${sha256}  ${outName}\n`);

console.log(JSON.stringify({ ok: true, version, platformKey, outName, sizeBytes: bytes.length, sha256 }, null, 2));
