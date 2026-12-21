import test from 'node:test';
import assert from 'node:assert/strict';
import { forkUpdateManifest } from './create_fork_update_manifest.mjs';

const build = {
  version: '0.8.5',
  tag: 'otaku-win-v0.8.5',
  installer: 'OtakuSoul_0.8.5_x64-setup.exe',
  signature: Buffer.from('synthetic signature used only to test the manifest contract').toString('base64'),
  publishedAt: '2026-12-21T14:00:00.000Z',
};

test('uses only the Windows x64 artifact of the exact signed fork tag', () => {
  const manifest = forkUpdateManifest(build);
  assert.equal(manifest.version, build.version);
  assert.equal(manifest.pub_date, build.publishedAt);
  assert.deepEqual(Object.keys(manifest.platforms), ['windows-x86_64']);
  assert.deepEqual(manifest.platforms['windows-x86_64'], {
    signature: build.signature,
    url: 'https://github.com/ekLuke/OtakuSoul/releases/download/otaku-win-v0.8.5/OtakuSoul_0.8.5_x64-setup.exe',
  });
});

test('rejects mismatched tags, injected paths, and an absent or malformed signature', () => {
  for (const bad of [{ tag: 'otaku-win-v0.8.4' }, { installer: '../../other-setup.exe' }, { signature: '' }, { signature: 'invalid@signature!' }]) {
    assert.throws(() => forkUpdateManifest({ ...build, ...bad }));
  }
});

test('keeps numbered Beta manifests on their exact prerelease tag', () => {
  const version = '0.8.7-beta.2';
  const tag = 'otaku-win-beta-v0.8.7-beta.2';
  const beta = forkUpdateManifest({ ...build, version, tag });
  assert.equal(beta.version, version);
  assert.match(beta.platforms['windows-x86_64'].url, /\/otaku-win-beta-v0\.8\.7-beta\.2\//);
  assert.throws(() => forkUpdateManifest({ ...build, version, tag: 'otaku-win-v0.8.7-beta.2' }));
});
