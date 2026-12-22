import { invoke } from '@tauri-apps/api/core';
import type { Temperament } from '../components/companion/pet/petTemperament';
import type { LlmProviderType } from '../types';
import { GARMENT_SLOTS, resolveOutfitMix, type GarmentSlot, type OutfitMix, type WardrobeGarment } from './avatarOutfits';

export interface WardrobeTarget {
  endpoint_url: string;
  api_key: string | null;
  model: string | null;
  provider: LlmProviderType;
}
export type RecommendationSlots = Partial<Record<GarmentSlot, { id: string; label: string }[]>>;

export function localWardrobeEndpoint(target: WardrobeTarget): string | undefined {
  if (target.provider !== 'local_llama' && target.provider !== 'custom') return undefined;
  try {
    const url = new URL(target.endpoint_url);
    if (!['http:', 'https:'].includes(url.protocol) || !['127.0.0.1', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.search || url.hash || url.port === '0'
      || url.pathname !== '/v1/chat/completions') return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

/** A slot with missing meshes can't be selected safely; neither it nor its labels are sent. */
export function recommendationSlots(catalog: WardrobeGarment[], availableMeshes: string[]): RecommendationSlots {
  const slots: RecommendationSlots = {};
  for (const slot of GARMENT_SLOTS) {
    const items = catalog.filter((garment) => garment.slot === slot);
    if (items.length && items.every(({ meshes }) => meshes.every((mesh) => availableMeshes.includes(mesh)))) {
      slots[slot] = items.map(({ id, label }) => ({ id, label }));
    }
  }
  return slots;
}

export function checkedRecommendation(slots: RecommendationSlots, candidate: unknown): OutfitMix | undefined {
  const catalog = Object.entries(slots).flatMap(([slot, items]) =>
    items.map((item) => ({ ...item, slot: slot as GarmentSlot, meshes: [] })));
  const selection = resolveOutfitMix(catalog, candidate);
  if (!selection || Object.keys(selection).length !== Object.keys(slots).length) return undefined;
  return Object.fromEntries(Object.entries(selection).map(([slot, item]) => [slot, item.id]));
}

export async function recommendWardrobe(
  target: WardrobeTarget, slots: RecommendationSlots, temperament: Temperament,
): Promise<OutfitMix | undefined> {
  const endpointUrl = localWardrobeEndpoint(target);
  if (!endpointUrl || Object.keys(slots).length === 0) return undefined;
  const recommendation = await invoke<unknown>('recommend_wardrobe', {
    request: {
      endpointUrl,
      apiKey: target.api_key,
      model: target.model,
      provider: target.provider,
      slots,
      temperament,
    },
  });
  return checkedRecommendation(slots, recommendation);
}
