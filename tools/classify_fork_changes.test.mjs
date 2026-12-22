import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, detect } from './classify_fork_changes.mjs';
const full = { core: true, web: true, motion: true };
test('UI-only work does not run NSIS branch build', () => assert.deepEqual(classify(['src/components/A.tsx', 'src/utils/pet.ts']), { core: false, web: true, motion: false }));
test('motion-only and mixed changes', () => {
  const patch = 'presets/patches/motion-v1-beta.json';
  assert.deepEqual(classify([patch]), { core: false, web: false, motion: true });
  assert.deepEqual(classify([patch, 'public/boot-splash.js']), { core: false, web: true, motion: true });
});
test('core wins for boundary, dependency, locale and unknown paths', () => {
  for (const path of ['Cargo.lock', 'src-tauri/src/lib.rs', 'src/types/Api.ts', 'src/services/api.ts', 'package-lock.json', 'presets/locales/ui/it.json', 'unknown', '.github/workflows/fork-windows-build.yml']) assert.deepEqual(classify(['src/components/Foo.tsx', path]), full);
});
test('all installer tags remain full builds', () => assert.deepEqual(classify(['src/components/Foo.tsx'], { tag: true }), full));
test('uncertain, empty, missing or forced git diff is full', () => {
  assert.deepEqual(classify([]), full);
  assert.deepEqual(classify(['README.md'], { uncertain: true }), full);
  assert.deepEqual(detect({ forced: true }), full);
  assert.deepEqual(detect({ base: 'bad', head:'bad' }), full);
});
test('docs-only is not an installer build', () => assert.deepEqual(classify(['README.md', 'docs/fork-component-updates.md']), { core: false, web: false, motion: false }));
