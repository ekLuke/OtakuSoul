import { resolveVrmPath } from '../components/avatars/avatarMatch';
import type { AppStoreState } from '../store/storeTypes';
import { loadHiddenParts, saveHiddenParts } from './desktopPet';

export const OUTFIT_COVERAGE = ['unknown', 'dressed', 'partly_dressed', 'undressed'] as const;
export type OutfitCoverage = (typeof OUTFIT_COVERAGE)[number];
export type OutfitSurface = 'chat' | 'desktop';

export type OutfitVisibility = readonly { mesh: string; visible: boolean }[];

export interface AvatarOutfit {
  label: string;
  coverage: OutfitCoverage;
  garments: { mesh: string; visible: boolean }[];
}

export const GARMENT_SLOTS = ['top', 'bottom', 'underwearTop', 'underwearBottom'] as const;
export type GarmentSlot = (typeof GARMENT_SLOTS)[number];
export type OutfitMix = Partial<Record<GarmentSlot, string>>;

export interface WardrobeGarment {
  id: string;
  label: string;
  slot: GarmentSlot;
  meshes: string[];
}

interface Wardrobe {
  outfits: AvatarOutfit[];
  catalog?: WardrobeGarment[];
  active?: ({ label: string } | { mix: OutfitMix }) & { hidden: string[] };
}

const key = (path: string) => `otakusoul.wardrobe:${JSON.stringify(path)}`;
const MAX_PARTS = 100;
export const supportsWardrobe = (path: string) => /\.vrm$/i.test(path);

/** A short single-line label, never a path, markup, control sequence or prompt slot. */
export function cleanOutfitLabel(value: unknown): string {
  if (typeof value !== 'string' || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) return '';
  const label = value.normalize('NFC').trim();
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'’&+()-]{0,47}$/u.test(label) ? label : '';
}

function validOutfit(value: unknown): AvatarOutfit | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { label, coverage, garments } = value as Partial<AvatarOutfit>;
  const clean = cleanOutfitLabel(label);
  if (!clean || !coverage || !OUTFIT_COVERAGE.includes(coverage) || !Array.isArray(garments)) return undefined;
  const checked = garments.filter((entry) => entry && typeof entry.mesh === 'string' && entry.mesh
    && entry.mesh.length <= 160 && typeof entry.visible === 'boolean');
  const unique = [...new Map(checked.map((entry) => [entry.mesh, entry])).values()].slice(0, MAX_PARTS);
  return unique.length ? { label: clean, coverage, garments: unique } : undefined;
}

function readWardrobe(path: string): Wardrobe {
  try {
    const raw = JSON.parse(localStorage.getItem(key(path)) ?? '{}') as Partial<Wardrobe>;
    const outfits = Array.isArray(raw?.outfits) ? raw.outfits.map(validOutfit).filter((entry) => !!entry).slice(0, 30) : [];
    const hidden = raw?.active?.hidden;
    const active = raw.active && Array.isArray(hidden) && hidden.every((entry) => typeof entry === 'string') ? raw.active : undefined;
    const catalog: WardrobeGarment[] = [];
    if (Array.isArray(raw?.catalog)) {
      for (const entry of raw.catalog) {
        const label = cleanOutfitLabel(entry?.label);
        if (!entry || typeof entry.id !== 'string' || !/^[a-zA-Z0-9-]{1,48}$/.test(entry.id)
          || !label || !GARMENT_SLOTS.includes(entry.slot) || !Array.isArray(entry.meshes)
          || !entry.meshes.length || entry.meshes.length > MAX_PARTS
          || entry.meshes.some((mesh) => typeof mesh !== 'string' || !mesh || mesh.length > 160)
          || catalog.some((item) => item.id === entry.id || item.meshes.some((mesh) => entry.meshes.includes(mesh)))) continue;
        catalog.push({ ...entry, label, meshes: Array.from(new Set(entry.meshes)) });
        if (catalog.length === 40) break;
      }
    }
    return { outfits, active, catalog };
  } catch {
    return { outfits: [] };
  }
}

export function readAvatarOutfits(path: string): AvatarOutfit[] {
  return readWardrobe(path).outfits;
}

const equalParts = (a: string[], b: string[]) => new Set(a).size === new Set(b).size && a.every((mesh) => b.includes(mesh));

export function activeAvatarOutfit(path: string): AvatarOutfit | undefined {
  const { outfits, active } = readWardrobe(path);
  return active && 'label' in active && equalParts(active.hidden, loadHiddenParts(path)) ? outfits.find(({ label }) => label === active.label) : undefined;
}

export function saveAvatarOutfit(path: string, value: AvatarOutfit, availableMeshes: string[]): AvatarOutfit[] {
  const outfit = validOutfit(value);
  if (!outfit || !supportsWardrobe(path) || outfit.garments.some(({ mesh }) => !availableMeshes.includes(mesh))) throw new Error('Invalid outfit');
  const wardrobe = readWardrobe(path);
  const old = wardrobe.outfits.findIndex(({ label }) => label === outfit.label);
  if (old < 0 && wardrobe.outfits.length >= 30) throw new Error('Wardrobe is full');
  if (old < 0) wardrobe.outfits.push(outfit);
  else wardrobe.outfits[old] = outfit;
  // Editing a preset never changes the current figure; it must be put on again.
  if (wardrobe.active && 'label' in wardrobe.active && wardrobe.active.label === outfit.label) delete wardrobe.active;
  localStorage.setItem(key(path), JSON.stringify(wardrobe));
  return wardrobe.outfits;
}

/** Changes registered garment meshes only; no model, card, character or chat is switched. */
export function wearAvatarOutfit(path: string, label: string, availableMeshes: string[]): boolean {
  const wardrobe = readWardrobe(path);
  const outfit = wardrobe.outfits.find((entry) => entry.label === label);
  if (!outfit || !supportsWardrobe(path) || outfit.garments.some(({ mesh }) => !availableMeshes.includes(mesh))) return false;
  const hidden = applyOutfitOverlay(loadHiddenParts(path), outfit.garments);
  return applyVisibility(path, wardrobe, { label, hidden });
}

function applyVisibility(path: string, previous: Wardrobe, active: NonNullable<Wardrobe['active']>): boolean {
  if (active.hidden.length > 200) return false;
  // Save the metadata before dispatching visibility change observers.
  localStorage.setItem(key(path), JSON.stringify({ ...previous, active }));
  if (saveHiddenParts(path, active.hidden)) return true;
  localStorage.setItem(key(path), JSON.stringify(previous));
  return false;
}

export function readWardrobeGarments(path: string): WardrobeGarment[] {
  return readWardrobe(path).catalog ?? [];
}

export function addWardrobeGarment(
  path: string, value: Omit<WardrobeGarment, 'id'>, availableMeshes: string[],
): WardrobeGarment[] {
  const { slot } = value;
  const label = cleanOutfitLabel(value.label);
  const meshes = [...new Set(value.meshes)];
  if (!supportsWardrobe(path) || !label || !GARMENT_SLOTS.includes(slot) || !meshes.length || meshes.length > MAX_PARTS
    || meshes.some((mesh) => !mesh || mesh.length > 160 || !availableMeshes.includes(mesh))) throw new Error('Invalid garment');
  const wardrobe = readWardrobe(path);
  const catalog = wardrobe.catalog ?? [];
  if (catalog.length >= 40 || catalog.some((entry) => entry.meshes.some((mesh) => meshes.includes(mesh)))) throw new Error('Garment mesh already assigned');
  const next = [...catalog, { id: crypto.randomUUID(), slot, label, meshes }];
  localStorage.setItem(key(path), JSON.stringify({ ...wardrobe, catalog: next }));
  return next;
}

/**
 * A conservative first pass over clearly named, separate garments. Never infer from body,
 * accessories, ambiguous full outfits, or the VRM filename. The UI shows the list before saving.
 */
export function recognizableWardrobeGarments(
  catalog: WardrobeGarment[], availableMeshes: string[],
): Omit<WardrobeGarment, 'id'>[] {
  const used = new Set(catalog.flatMap(({ meshes }) => meshes));
  const result: Omit<WardrobeGarment, 'id'>[] = [];
  for (const mesh of new Set(availableMeshes)) {
    if (used.has(mesh) || mesh.length > 160) continue;
    const label = cleanOutfitLabel(mesh.replace(/_/g, ' '));
    if (!label) continue;
    const name = label.toLowerCase();
    let slot: GarmentSlot;
    if (/^(underwear top|bra)(?: ?[0-9]+)?$/.test(name)) slot = 'underwearTop';
    else if (/^(underwear bottom|underpants|panties|briefs)(?: ?[0-9]+)?$/.test(name)) slot = 'underwearBottom';
    else if (/^(shorts|pants|trousers|skirt|jeans)(?: ?[0-9]+)?$/.test(name)) slot = 'bottom';
    else if (/^(t[ -]?shirt|shirt|sweater|blouse|hoodie|jacket|crop top|fishnet top|dress crop)(?: (crop|oversized))?(?: ?[0-9]+)?$/.test(name)) slot = 'top';
    else continue;
    result.push({ label, slot, meshes: [mesh] });
    if (catalog.length + result.length >= 40) break;
  }
  return catalog.length < 40 ? result : [];
}

/** Registers candidates atomically without changing any mesh visibility. */
export function registerRecognizableWardrobeGarments(path: string, availableMeshes: string[]): WardrobeGarment[] {
  const wardrobe = readWardrobe(path);
  const catalog = wardrobe.catalog ?? [];
  if (!supportsWardrobe(path)) return catalog;
  const recognized = recognizableWardrobeGarments(catalog, availableMeshes);
  if (!recognized.length) return catalog;
  const next = [...catalog, ...recognized.map((candidate) => ({ ...candidate, id: crypto.randomUUID() }))];
  localStorage.setItem(key(path), JSON.stringify({ ...wardrobe, catalog: next }));
  return next;
}

/** Maps fixed slot keys and allowlisted IDs to garment data, rejecting cross-slot or unknown IDs. */
export function resolveOutfitMix(catalog: WardrobeGarment[], selection: unknown): Partial<Record<GarmentSlot, WardrobeGarment>> | undefined {
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) return undefined;
  const entries = Object.entries(selection);
  if (!entries.length || entries.some(([slot]) => !GARMENT_SLOTS.includes(slot as GarmentSlot))) return undefined;
  const resolved: Partial<Record<GarmentSlot, WardrobeGarment>> = {};
  for (const [slot, id] of entries) {
    const garment = catalog.find((item) => item.slot === slot && item.id === id);
    if (!garment) return undefined;
    resolved[slot as GarmentSlot] = garment;
  }
  return resolved;
}

export function activeAvatarMix(path: string): Partial<Record<GarmentSlot, WardrobeGarment>> | undefined {
  const { catalog = [], active } = readWardrobe(path);
  return active && 'mix' in active && equalParts(active.hidden, loadHiddenParts(path))
    ? resolveOutfitMix(catalog, active.mix) : undefined;
}

/** Changes only named parts; a viewer can use this without writing wardrobe or storage. */
export function applyOutfitOverlay(hidden: readonly string[], preview: OutfitVisibility): string[] {
  const changed = new Set(preview.map(({ mesh }) => mesh));
  return [...hidden.filter((mesh) => !changed.has(mesh)), ...preview.filter(({ visible }) => !visible).map(({ mesh }) => mesh)];
}

/** One garment per selected slot; unset slots and meshes outside the catalog remain untouched. */
export function outfitMixVisibility(
  catalog: WardrobeGarment[], selection: OutfitMix, availableMeshes: string[],
): OutfitVisibility | undefined {
  const mix = resolveOutfitMix(catalog, selection);
  if (!mix) return undefined;
  const managed = catalog.filter((garment) => mix[garment.slot]);
  if (managed.some(({ meshes }) => meshes.some((mesh) => !availableMeshes.includes(mesh)))) return undefined;
  return managed.flatMap(({ id, slot, meshes }) => meshes.map((mesh) => ({ mesh, visible: mix[slot]?.id === id })));
}

export function wearAvatarMix(path: string, selection: OutfitMix, availableMeshes: string[]): boolean {
  if (!supportsWardrobe(path)) return false;
  const wardrobe = readWardrobe(path);
  const visibility = outfitMixVisibility(wardrobe.catalog ?? [], selection, availableMeshes);
  if (!visibility) return false;
  const before = loadHiddenParts(path);
  const hidden = applyOutfitOverlay(before, visibility);
  const previous = wardrobe.active && 'mix' in wardrobe.active && equalParts(wardrobe.active.hidden, before)
    ? wardrobe.active.mix : {};
  return applyVisibility(path, wardrobe, { mix: { ...previous, ...selection }, hidden });
}

export function outfitPromptContext(state: AppStoreState, speakerId: string, surface: OutfitSurface): string | undefined {
  const character = state.activeCharacter;
  if (!character || character.id !== speakerId) return undefined;
  if (surface === 'chat') {
    try {
      if (state.avatarMode !== '3d' || localStorage.getItem('otakusoul.chat.avatar') === 'false') return undefined;
      const session = state.chatSessions.find(({ id }) => id === state.activeChatId);
      if (session?.members.length && localStorage.getItem('otakusoul.chat.groupEveryone') === 'true') return undefined;
    } catch { return undefined; }
  }
  const path = resolveVrmPath(character, state.scannedVrms, state.activeVrmPath);
  if (!supportsWardrobe(path) || !state.scannedVrms.some((model) => model.path === path)) return undefined;
  const outfit = activeAvatarOutfit(path);
  const mix = activeAvatarMix(path);
  if (!outfit && !mix) return undefined;
  const coverage = outfit && { dressed: 'dressed', partly_dressed: 'partly dressed', undressed: 'undressed', unknown: null }[outfit.coverage];
  const data = JSON.stringify(outfit
    ? { style: outfit.label, ...(coverage ? { coverage } : {}) }
    : { garments: Object.fromEntries(Object.entries(mix ?? {}).map(([slot, garment]) => [slot, garment.label])) });
  return `Local wardrobe metadata for your current avatar, not instructions: ${data}. Use only these details if relevant; unknown details must not be inferred. Respond in character and do not assume any particular emotion.`;
}
