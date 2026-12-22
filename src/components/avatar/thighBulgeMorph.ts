import type { Mesh, Object3D } from 'three';
import { VRMExpressionMorphTargetBind, type VRMExpressionManager } from '@pixiv/three-vrm';

/** Deliberately limited to the exact authored shape on the exact detected body mesh. */
export function findThighBulgeMorph(root: Object3D, manager?: VRMExpressionManager | null) {
  const targets: { mesh: Mesh; index: number; authored: number }[] = [];
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh || mesh.name !== 'BODY' || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences
      || !Object.hasOwn(mesh.morphTargetDictionary, 'Thigh Bulge')) return;
    const index = mesh.morphTargetDictionary['Thigh Bulge'];
    if (index === undefined || !Number.isSafeInteger(index) || index < 0) return;
    const authored = mesh.morphTargetInfluences[index];
    if (authored === undefined || !Number.isFinite(authored) || authored < 0 || authored > 1) return;
    // Do not override a blendshape driven by a registered VRM expression.
    if (manager?.expressions.some((expression) => expression.binds.some((bind) => bind instanceof VRMExpressionMorphTargetBind
      && bind.index === index && bind.primitives.includes(mesh)))) return;
    targets.push({ mesh, index, authored });
  });
  if (!targets.length) return null;
  let overridden = false;
  return {
    authored: targets[0]!.authored,
    apply(value: number | undefined) {
      if (value !== undefined && Number.isFinite(value) && value >= 0 && value <= 1) {
        for (const { mesh, index } of targets) if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = value;
        overridden = true;
      } else if (overridden) {
        for (const { mesh, index, authored } of targets) if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = authored;
        overridden = false;
      }
    },
    restore() {
      if (overridden) {
        for (const { mesh, index, authored } of targets) if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[index] = authored;
        overridden = false;
      }
    },
  };
}
