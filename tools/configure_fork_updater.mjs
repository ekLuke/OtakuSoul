import { readFileSync, writeFileSync } from 'node:fs';

/**
 * Ordinary builds can check the fork and open its Releases page. A release
 * build opts into in-app installs only with a dedicated fork signing key.
 */
export function configureForkUpdater(config, publicKey, hasPrivateKey) {
  const key = publicKey.trim();
  if (key && !hasPrivateKey) {
    throw new Error('Fork updater public key is set but TAURI_SIGNING_PRIVATE_KEY is missing.');
  }

  return {
    ...config,
    bundle: { ...config.bundle, createUpdaterArtifacts: Boolean(key) },
    plugins: {
      ...config.plugins,
      updater: {
        ...config.plugins.updater,
        pubkey: key,
        endpoints: key
          ? ['https://github.com/ekLuke/OtakuSoul/releases/latest/download/latest.json']
          : [],
      },
    },
  };
}

if (process.argv[2] === '--apply') {
  const file = new URL('../src-tauri/tauri.conf.json', import.meta.url);
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const next = configureForkUpdater(
    config,
    process.env.OTAKUSOUL_UPDATER_PUBLIC_KEY ?? '',
    process.env.OTAKUSOUL_HAS_SIGNING_KEY === 'true',
  );
  writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
}
