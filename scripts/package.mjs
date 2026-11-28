// Builds dist/safeguard-<version>.zip, ready to upload to the Chrome Web Store,
// Microsoft Edge Add-ons and addons.mozilla.org (same zip for all three).
// No dependencies: uses the system's bsdtar (Windows 10+, macOS) or zip (Linux).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const ext = join(root, 'extension');
const { version } = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
const dist = join(root, 'dist');
const out = join(dist, `safeguard-${version}.zip`);

mkdirSync(dist, { recursive: true });
rmSync(out, { force: true });

const entries = readdirSync(ext);
const tar = process.platform === 'win32'
  ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : 'tar';

let r = spawnSync(tar, ['-a', '-c', '-f', out, '-C', ext, ...entries], { stdio: 'inherit' });
if (r.status !== 0 && process.platform !== 'win32') {
  r = spawnSync('zip', ['-r', '-X', '-q', out, ...entries], { cwd: ext, stdio: 'inherit' });
}
if (r.status !== 0) {
  console.error('Could not create the zip. Zip the contents of /extension manually (manifest.json must be at the root).');
  process.exit(1);
}
console.log(`Created ${out} (${(statSync(out).size / 1024).toFixed(1)} KB)`);
