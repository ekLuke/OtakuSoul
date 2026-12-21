import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function forkUpdateManifest({ version, tag, installer, signature, publishedAt }) {
  const stable = /^\d+\.\d+\.\d+$/.test(version) && tag === `otaku-win-v${version}`;
  const beta = /^\d+\.\d+\.\d+-beta\.(0|[1-9]\d*)$/.test(version) && tag === `otaku-win-beta-v${version}`;
  if (!stable && !beta) throw new Error('Release tag does not match the Windows build and channel.');
  if (!/^[\w.-]+-setup\.exe$/i.test(installer)) throw new Error('Invalid NSIS asset name.');
  // Tauri writes a base64-encoded minisign signature; the client verifies it cryptographically.
  const sig = signature.trim();
  if (sig.length < 80 || sig.length % 4 !== 0 || !/^[\w+/]+={0,2}$/.test(sig)) {
    throw new Error('Missing or malformed Tauri updater signature.');
  }
  return {
    version,
    pub_date: publishedAt,
    notes: beta ? 'Aggiornamento Beta di OtakuSoul per Windows.' : 'Aggiornamento stabile di OtakuSoul per Windows.',
    platforms: {
      'windows-x86_64': {
        signature: sig,
        url: `https://github.com/ekLuke/OtakuSoul/releases/download/${tag}/${installer}`,
      },
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , version, tag, folder] = process.argv;
  const installers = readdirSync(folder).filter((name) => /-setup\.exe$/i.test(name));
  if (installers.length !== 1) throw new Error('Expected exactly one NSIS setup executable.');
  const installer = installers[0];
  const signature = readFileSync(join(folder, `${installer}.sig`), 'utf8');
  const manifest = forkUpdateManifest({ version, tag, installer, signature, publishedAt: new Date().toISOString() });
  writeFileSync(join(folder, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
}
