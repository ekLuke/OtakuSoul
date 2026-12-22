import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FULL = { core: true, web: true, motion: true };
const DATA = new Set(['presets/patches/motion-v1-stable.json', 'presets/patches/motion-v1-beta.json']);
const WEB = /^(?:src\/(?:components|hooks|styles|assets|utils|games|i18n|overlay3d|test)\/|public\/|index\.html$)/;
const DOC = /^(?:README(?:\.[a-z]+)?\.md$|CHANGELOG\.md$|docs\/[\w./-]+\.md$)/;
export function classify(paths, { tag = false, uncertain = false } = {}) {
  if (tag || uncertain || !paths?.length) return { ...FULL };
  const result = { core: false, web: false, motion: false };
  for (const path of paths) {
    if (DATA.has(path)) result.motion = true;
    else if (DOC.test(path)) continue;
    else if (WEB.test(path)) result.web = true;
    else return { ...FULL };
  }
  return result;
}

const sha = /^[0-9a-f]{40}$/;
export function detect({ base, head, tag, forced }) {
  if (tag || forced || !sha.test(base ?? '') || !sha.test(head ?? '') || /^0+$/.test(base)) return classify(null, { uncertain: true });
  const result = spawnSync('git', ['diff', '--name-only', '-z', '--no-renames', base, head], { encoding: 'utf8' });
  if (result.error || result.status !== 0) return classify(null, { uncertain: true });
  return classify(result.stdout.split('\0').filter(Boolean));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = detect({
    base: process.env.BEFORE,
    head: process.env.GITHUB_SHA,
    tag: process.env.GITHUB_REF_TYPE === 'tag',
    forced: process.env.FORCED === 'true',
  });
  const output = Object.entries(result).map(([key, value]) => `${key}=${value}\n`).join('');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}
