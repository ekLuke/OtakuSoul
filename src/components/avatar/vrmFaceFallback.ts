import type { Mesh, Object3D } from 'three';
import type { VRMExpressionManager } from '@pixiv/three-vrm';

export const FACE_ALIASES = {
  blush: ['blush', 'Blush', 'cheek', 'Cheek', 'fcl_all_blush', 'Fcl_ALL_Blush'],
  heartEyes: ['heartEyes', 'HeartEyes', 'hearteyes', 'heart_eyes'],
  smug: ['smug', 'Smug'],
} as const;

export interface FaceMorphBind {
  mesh: Mesh;
  index: number;
  kind: keyof typeof FACE_ALIASES;
}

function classify(name: string): { kind: FaceMorphBind['kind']; rank: number } | null {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key === 'blush' || key === 'fclallblush') return { kind: 'blush', rank: 0 };
  // Some models expose multiple intensities as raw targets. Use just the mildest numbered one.
  const variant = /^emoteblush([1-9])?$/.exec(key);
  if (variant) return { kind: 'blush', rank: Number(variant[1] ?? 1) };
  if (/^(emote)?heart(eyes?|form)$/.test(key)) return { kind: 'heartEyes', rank: 0 };
  if (key === 'smug' || key === 'emotesmug') return { kind: 'smug', rank: 0 };
  return null;
}

/** Raw mesh shapes are a fallback, not an extra layer on top of authored VRM expressions. */
export function findFaceFallbacks(scene: Object3D, manager?: Pick<VRMExpressionManager, 'getExpression'> | null): FaceMorphBind[] {
  const authored = new Set((Object.keys(FACE_ALIASES) as FaceMorphBind['kind'][]).filter(
    (kind) => FACE_ALIASES[kind].some((name) => manager?.getExpression(name)),
  ));
  const binds: FaceMorphBind[] = [];
  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
    const best = new Map<FaceMorphBind['kind'], { index: number; rank: number }>();
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary)) {
      const match = classify(name);
      if (!match || authored.has(match.kind)) continue;
      const previous = best.get(match.kind);
      if (!previous || match.rank < previous.rank) best.set(match.kind, { index, rank: match.rank });
    }
    for (const [kind, { index }] of best) binds.push({ mesh, index, kind });
  });
  return binds;
}
