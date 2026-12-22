import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_FILE = 64 * 1024 * 1024;
const MAX_TOTAL = 512 * 1024 * 1024;
const MAX_FILES = 8192;
const MAX_MANIFEST = 4 * 1024 * 1024;
const VERSION = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-beta\.(?:0|[1-9]\d*))?$/;
const SHA = /^[a-f0-9]{40}$/;
const segment = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/;
const reserved = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const validPath = (path) => path.length < 240 && path.split('/').every(part => segment.test(part) && !part.endsWith('.') && !reserved.test(part));

export function makeManifest(root, version, commit) {
  if (!VERSION.test(version) || !SHA.test(commit)) throw new Error('Invalid build identity');
  if (!lstatSync(root).isDirectory()) throw new Error('Expected real artifact directory');
  const files = [];
  const seen = new Set();
  let total = 0;
  let entries = 0;
  function walk(dir, base = '') {
    for (const name of readdirSync(dir)) {
      if (++entries > MAX_FILES) throw new Error('Too many artifact entries');
      const path = base + name;
      if (!validPath(path) || seen.has(path.toLowerCase())) throw new Error('Nonportable or conflicting artifact name');
      seen.add(path.toLowerCase());
      const file = join(dir, name);
      const stat = lstatSync(file);
      if (stat.isDirectory()) walk(file, path + '/');
      else {
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE) throw new Error('Expected bounded regular artifact file');
        total += stat.size;
        if (total > MAX_TOTAL) throw new Error('Artifact too large');
        const bytes = readFileSync(file);
        if (bytes.length !== stat.size) throw new Error('Artifact changed while reading');
        files.push({ path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
      }
    }
  }
  walk(root);
  files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  for (const path of ['index.html', 'overlay/overlay3d.js']) {
    if (!files.some(f => f.path === path && f.size > 0)) throw new Error('Missing required artifact entry point: ' + path);
  }
  return { schema: 1, kind: 'frontend-ci-preview', version, commit, files };
}

export function verifyManifest(root, manifest, version, commit) {
  const actual = makeManifest(root, version, commit);
  // Comparison includes exact identity, file list, sizes, digests and schema.
  if (JSON.stringify(manifest) !== JSON.stringify(actual)) throw new Error('Artifact inventory mismatch');
  return actual;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, root, filename] = process.argv.slice(2);
  if (!['create', 'verify'].includes(mode) || !root || !filename) throw new Error('Usage: create|verify DIST MANIFEST');
  const rel = relative(resolve(root), resolve(filename));
  if (!rel || !(rel === '..' || rel.startsWith('..' + sep))) throw new Error('Manifest must be outside artifact directory');
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const commit = process.env.GITHUB_SHA;
  if (mode === 'create') {
    writeFileSync(filename, JSON.stringify(makeManifest(root, version, commit), null, 2) + '\n', { flag: 'wx' });
  } else {
    const stat = lstatSync(filename);
    if (!stat.isFile() || stat.size > MAX_MANIFEST) throw new Error('Invalid inventory file');
    verifyManifest(root, JSON.parse(readFileSync(filename, 'utf8')), version, commit);
  }
  console.log('Frontend CI preview inventory ' + mode + ' complete (not a signed runtime update)');
}
