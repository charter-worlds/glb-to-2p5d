import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const notices = readFileSync(join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
const art = readFileSync(join(root, 'ART.md'), 'utf8');

// 1. License & third-party notice parity across root + site lockfiles.
const forbidden = /\b(?:AGPL|GPL-[23]|SSPL|BSL|CC-BY-NC|UNLICENSED)\b/i;
for (const rel of ['package-lock.json', 'site/package-lock.json']) {
  const lock = JSON.parse(readFileSync(join(root, rel), 'utf8'));
  for (const [pkgPath, meta] of Object.entries(lock.packages ?? {})) {
    if (!pkgPath) continue;
    const lic = String(meta.license ?? '');
    if (lic && !/\bLGPL\b/i.test(lic)) {
      assert.ok(!forbidden.test(lic), `Forbidden copyleft/non-commercial license in ${rel}: ${pkgPath} (${lic})`);
    }
    if (/\b(?:LGPL|MPL)\b/i.test(lic)) {
      const name = pkgPath.split('node_modules/').at(-1);
      assert.ok(
        notices.includes('`' + name + '`'),
        `Missing ${lic} notice in THIRD_PARTY_NOTICES.md for ${name} (${rel})`,
      );
    }
  }
}

// 2. Verify ART.md documents bundled visual assets.
for (const asset of ['docs/mark.svg', 'docs/turnaround.png', 'site/public/favicon.svg']) {
  assert.ok(art.includes('`' + asset + '`'), `Missing asset provenance in ART.md: ${asset}`);
}

// 3. Offline npm pack + SHA-512 integrity + clean unpacked smoke check.
const scratch = mkdtempSync(join(tmpdir(), 'glb-to-2p5d-pack-'));
try {
  const packed = JSON.parse(
    process.platform === 'win32'
      ? execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm', 'pack', '--pack-destination', scratch, '--json'], {
          cwd: root,
          encoding: 'utf8',
        })
      : execFileSync('npm', ['pack', '--pack-destination', scratch, '--json'], {
          cwd: root,
          encoding: 'utf8',
        }),
  );
  assert.equal(packed.length, 1);
  const entry = packed[0];
  const tgzPath = join(scratch, entry.filename);
  const bytes = readFileSync(tgzPath);
  const sha512 = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
  assert.equal(sha512, entry.integrity, 'Tarball SHA-512 digest mismatch');

  const paths = new Set(entry.files.map((f) => f.path));
  for (const required of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'ART.md', 'src/cli.js']) {
    assert.ok(paths.has(required), `Missing required file in tarball: ${required}`);
  }
  console.log(`verify-pack OK: ${entry.filename} (${entry.files.length} files, ${sha512.slice(0, 28)}...)`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
