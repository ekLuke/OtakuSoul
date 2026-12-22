const KEY = 'otakusoul.avatarThighBulge.v1';
const EVENT = 'otakusoul-avatar-thigh-bulge';

/** Optional local adjustment; absence preserves the imported model's sculpt. */
export function loadThighBulge(path: string): number | undefined {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!all || typeof all !== 'object' || !Object.hasOwn(all, path)) return undefined;
    const value = (all as Record<string, unknown>)[path];
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
  } catch { return undefined; }
}

export function saveThighBulge(path: string, value: number | undefined): boolean {
  if (!path || (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1))) return false;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const all = Object.assign(Object.create(null), raw && typeof raw === 'object' ? raw : {});
    if (value === undefined) delete all[path];
    else all[path] = value;
    localStorage.setItem(KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent(EVENT, { detail: path }));
    return true;
  } catch { return false; }
}

export function onThighBulgeChange(listener: (path?: string) => void): () => void {
  const local = (event: Event) => listener((event as CustomEvent<string>).detail);
  const remote = (event: StorageEvent) => { if (event.key === KEY || event.key === null) listener(); };
  window.addEventListener(EVENT, local);
  window.addEventListener('storage', remote);
  return () => { window.removeEventListener(EVENT, local); window.removeEventListener('storage', remote); };
}
