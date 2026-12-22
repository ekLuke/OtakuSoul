import type { Object3D, SkinnedMesh } from 'three';

interface TailNode { name: string; parent: TailNode | null }

/** Explicit tail chains only: do not damp ponytails, hair, cloth or wings. */
export function isWalkTail(bone: TailNode): boolean {
  for (let node: TailNode | null = bone; node; node = node.parent) {
    if (/(?:^|[_. :-])tail(?:[_. :-]?(?:bone|root|base|tip|end|\d+))?(?:$|[_. :-])/i.test(node.name)) return true;
  }
  return false;
}

/**
 * Some models use generic bone names. Recover the actual tail joints from a clearly named
 * tail mesh's skin weights rather than assuming a skeleton name or dampening all springs.
 */
export function tailSkinBones(scene: Object3D): Set<Object3D> {
  const bones = new Set<Object3D>();
  scene.traverse((object) => {
    const mesh = object as SkinnedMesh;
    const name = mesh.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!mesh.isSkinnedMesh || !/^(?:devil|demon|cat|fox)?tail(?:base|mesh|tip|[0-9]+)?$/.test(name)) return;
    const indices = mesh.geometry.getAttribute('skinIndex');
    const weights = mesh.geometry.getAttribute('skinWeight');
    if (!indices || !weights || indices.count !== weights.count) return;
    const slots = Math.min(4, indices.itemSize, weights.itemSize);
    for (let vertex = 0; vertex < indices.count; vertex += 1) {
      for (let slot = 0; slot < slots; slot += 1) {
        if (weights.getComponent(vertex, slot) < 0.1) continue;
        const bone = mesh.skeleton?.bones[indices.getComponent(vertex, slot)];
        if (bone) bones.add(bone);
      }
    }
  });
  return bones;
}

/** Scoped to desktop walking and its stopping blend. The native values return at rest. */
export function walkTailSpring(originalDrag: number, share: number): { drag: number; wind: number; down: number } {
  const ratio = Math.max(0, Math.min(1, share));
  return {
    drag: originalDrag + Math.max(0, 0.72 - originalDrag) * ratio,
    wind: 1 - 0.86 * ratio,
    down: 0.28 * ratio,
  };
}
