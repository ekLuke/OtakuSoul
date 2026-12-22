import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeManifest, verifyManifest } from './frontend_artifact_manifest.mjs';
const version = '0.8.6-beta.8', commit = 'a'.repeat(40);
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'frontend-inventory-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'overlay'));
  writeFileSync(join(dir, 'index.html'), 'html');
  writeFileSync(join(dir, 'overlay/overlay3d.js'), 'js');
  return dir;
}
test('deterministic inventory includes both entry points', t => {
  const dir = fixture(t);
  const manifest = makeManifest(dir, version, commit);
  assert.deepEqual(manifest.files.map(f => f.path), ['index.html', 'overlay/overlay3d.js']);
  assert.equal(manifest.kind, 'frontend-ci-preview');
  assert.deepEqual(verifyManifest(dir, JSON.parse(JSON.stringify(manifest)), version, commit), manifest);
});
test('reject modified file, extra file, missing entry point', t => {
  const dir = fixture(t);
  const manifest = makeManifest(dir, version, commit);
  writeFileSync(join(dir, 'index.html'), 'different');
  assert.throws(() => verifyManifest(dir, manifest, version, commit), /mismatch/);
  writeFileSync(join(dir, 'index.html'), 'html');
  writeFileSync(join(dir, 'extra.js'), 'extra');
  assert.throws(() => verifyManifest(dir, manifest, version, commit), /mismatch/);
  rmSync(join(dir, 'overlay/overlay3d.js'));
  assert.throws(() => makeManifest(dir, version, commit), /Missing/);
});
test('reject wrong identity, schema or extra metadata', t => {
  const dir = fixture(t);
  const manifest = makeManifest(dir, version, commit);
  assert.throws(() => verifyManifest(dir, manifest, '0.8.6', commit), /mismatch/);
  assert.throws(() => verifyManifest(dir, manifest, version, 'b'.repeat(40)), /mismatch/);
  assert.throws(() => verifyManifest(dir, { ...manifest, schema: 2 }, version, commit), /mismatch/);
  assert.throws(() => verifyManifest(dir, { ...manifest, unexpected: true }, version, commit), /mismatch/);
});
test('reject nonportable Windows names, case conflicts and symlinks', t => {
  const dir = fixture(t);
  writeFileSync(join(dir, 'CON.txt'), '');
  assert.throws(() => makeManifest(dir, version, commit), /Nonportable/);
  rmSync(join(dir, 'CON.txt'));
  if (process.platform !== 'win32') {
    writeFileSync(join(dir, 'INDEX.HTML'), '');
    assert.throws(() => makeManifest(dir, version, commit), /conflicting/);
    rmSync(join(dir, 'INDEX.HTML'));
    symlinkSync(join(dir, 'index.html'), join(dir, 'alias.html'));
    assert.throws(() => makeManifest(dir, version, commit), /regular/);
  }
});
