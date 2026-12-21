import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { configureForkUpdater } from './configure_fork_updater.mjs';

const base = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));

test('default build cannot install updates from any native endpoint', () => {
  assert.deepEqual(base.plugins.updater, { pubkey: '', endpoints: [] });
  assert.equal(base.bundle.createUpdaterArtifacts, false);
  assert.deepEqual(configureForkUpdater(base, '', false), base);
});

test('rejects a partial signing configuration', () => {
  assert.throws(() => configureForkUpdater(base, 'fork-public-key', false), /TAURI_SIGNING_PRIVATE_KEY/);
});

test('signed release builds retain verification and use only the fork manifest', () => {
  const configured = configureForkUpdater(base, '  fork-public-key  ', true);
  assert.equal(configured.bundle.createUpdaterArtifacts, true);
  assert.deepEqual(configured.plugins.updater, {
    pubkey: 'fork-public-key',
    endpoints: ['https://github.com/ekLuke/OtakuSoul/releases/latest/download/latest.json'],
  });
  assert.deepEqual(base.plugins.updater.endpoints, []);
});
