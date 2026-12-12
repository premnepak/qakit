#!/usr/bin/env node
/**
 * Updates the top-level "version" field in package.json, src/manifest.json,
 * and src/manifest.firefox.json without touching historical changelog/doc text.
 *
 * Usage:
 *   node scripts/set-version.js 2.1.0
 *   node scripts/set-version.js --patch
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TARGETS = [
  path.join(ROOT, 'package.json'),
  path.join(ROOT, 'src', 'manifest.json'),
  path.join(ROOT, 'src', 'manifest.firefox.json'),
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function main() {
  const arg = process.argv[2];
  const manifestPath = path.join(ROOT, 'src', 'manifest.json');
  const current = readJson(manifestPath).version;

  let nextVersion;
  if (!arg || arg === '--patch') {
    const parts = String(current).split('.').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) {
      console.error(`Invalid current version in manifest.json: ${current}`);
      process.exit(1);
    }
    nextVersion = `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  } else {
    nextVersion = arg;
  }

  if (!/^\d+\.\d+\.\d+$/.test(nextVersion)) {
    console.error('ERROR: version must be in X.Y.Z format');
    process.exit(1);
  }

  for (const filePath of TARGETS) {
    const data = readJson(filePath);
    data.version = nextVersion;
    writeJson(filePath, data);
    console.log(`  updated ${path.relative(ROOT, filePath)} -> ${nextVersion}`);
  }
}

main();
