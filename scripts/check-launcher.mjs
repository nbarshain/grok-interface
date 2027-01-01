// Run: node scripts/check-launcher.mjs
// Builds the launcher with --dest into a temp folder and runs it against stub npm/pgrep/open commands.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const tmp = mkdtempSync(path.join(tmpdir(), 'launcher-'));
const bin = path.join(tmp, 'bin');
const log = path.join(tmp, 'calls.log');
const app = path.join(tmp, 'Apps', 'Grok Interface.app');
mkdirSync(bin);
const stub = (name, body) => {
  writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`);
  chmodSync(path.join(bin, name), 0o755);
};
stub('npm', `echo "npm $* in $PWD" >> ${JSON.stringify(log)}`);
stub('pgrep', '[ -n "$FAKE_RUNNING" ]');
stub('open', `echo "open $*" >> ${JSON.stringify(log)}`);

// An old-style install (background-only) plus something outside Contents that must survive the upgrade.
mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true });
writeFileSync(path.join(app, 'Contents', 'Info.plist'), '<plist><dict><key>LSUIElement</key><true/></dict></plist>');
writeFileSync(path.join(app, 'Contents', 'MacOS', 'stale'), '');
writeFileSync(path.join(app, 'keep'), '');

const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
execFileSync('bash', [path.join(repo, 'scripts', 'install-launcher.sh'), '--dest', path.dirname(app)], { env, stdio: 'ignore' });
const plist = readFileSync(path.join(app, 'Contents', 'Info.plist'), 'utf8');
const exe = path.join(app, 'Contents', 'MacOS', 'grok-interface');
const script = readFileSync(exe, 'utf8');

const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);
const run = async (extra) => {
  rmSync(log, { force: true });
  const started = Date.now();
  execFileSync(exe, { env: { ...process.env, HOME: tmp, ...extra }, stdio: 'ignore', timeout: 5000 });
  const took = Date.now() - started;
  for (let i = 0; i < 50 && !calls().length; i++) await new Promise((r) => setTimeout(r, 20));
  return { took, calls: calls() };
};
const cold = await run({});
const warm = await run({ FAKE_RUNNING: '1' });
const electronApp = path.join(repo, 'electron/node_modules/electron/dist/Electron.app');

const cases = [
  ['is a regular app (no LSUIElement)', plist.includes('LSUIElement'), false],
  ['has an icon entry', plist.includes('<key>CFBundleIconFile</key>'), true],
  ['keeps the bundle id', plist.includes('<string>local.grok-interface.launcher</string>'), true],
  ['launcher script is valid bash', (() => { try { execFileSync('bash', ['-n', exe]); return true; } catch { return false; } })(), true],
  ['does not exec npm in the foreground', /^exec npm/m.test(script), false],
  ['upgrade keeps the bundle folder', existsSync(path.join(app, 'keep')), true],
  ['upgrade drops old contents', existsSync(path.join(app, 'Contents', 'MacOS', 'stale')), false],
  ['not running: starts npm run dev in the repo', cold.calls, [`npm run dev in ${repo}`]],
  ['not running: launcher exits right away', cold.took < 2000, true],
  ['running: only brings Electron forward', warm.calls, [`open -a ${electronApp}`]],
  ['writes the dev log under HOME', existsSync(path.join(tmp, 'Library', 'Logs', 'Grok Interface', 'dev.log')), true],
];

rmSync(tmp, { recursive: true, force: true });
let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(44)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
