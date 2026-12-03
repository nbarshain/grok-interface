#!/usr/bin/env node
// Run: node scripts/rename-electron.js
// macOS only: names the dev Electron.app "Grok Interface", so the menu bar and Dock show that instead of "Electron".
// Safe to rerun; it changes nothing when the names are already set. Elsewhere it does nothing.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const NAME = 'Grok Interface';
const KEYS = ['CFBundleName', 'CFBundleDisplayName'];
const APP = path.join(__dirname, '..', 'electron', 'node_modules', 'electron', 'dist', 'Electron.app');
const PLIST = path.join(APP, 'Contents', 'Info.plist');
const PLIST_BUDDY = process.env.PLIST_BUDDY || '/usr/libexec/PlistBuddy';

if (process.platform !== 'darwin') {
  console.log('[rename-electron] not macOS, nothing to do');
  process.exit(0);
}
if (!fs.existsSync(PLIST)) {
  console.log(`[rename-electron] ${path.relative(process.cwd(), PLIST)} not found (run npm ci --prefix electron first); skipping`);
  process.exit(0);
}

const read = (key) => {
  try {
    return execFileSync(PLIST_BUDDY, ['-c', `Print :${key}`, PLIST], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};

const stale = KEYS.filter((key) => read(key) !== NAME);
if (!stale.length) {
  console.log(`[rename-electron] already "${NAME}"`);
  process.exit(0);
}
for (const key of stale) {
  console.log(`[rename-electron] ${key}: ${JSON.stringify(read(key))} -> "${NAME}"`);
  execFileSync('plutil', ['-replace', key, '-string', NAME, PLIST]);
}
// Editing Info.plist breaks the bundle's ad-hoc signature; re-sign so macOS keeps launching it.
try {
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', APP], { stdio: 'ignore' });
} catch (err) {
  console.log(`[rename-electron] re-signing failed (${err.message.split('\n')[0]}); Electron may refuse to start until it is re-signed`);
}
