import { Vector3 } from 'three';
import type { VRMHumanBoneName, VRMHumanoid } from '@pixiv/three-vrm';

const FINGERS = ['Index', 'Middle', 'Ring', 'Little'] as const;
const JOINTS = ['Proximal', 'Intermediate', 'Distal'] as const;
const FLEX = [0.49, 0.62, 0.29] as const;
const EPS = 1e-12;

export interface FingerHinge {
  axis: Vector3;
  flex: number;
  /** Keep neighboring digits from changing their curl in perfect lockstep. */
  phaseOffset: number;
}

/** Infer flexion from normalized rest offsets: three-vrm aligns the axes of the nodes, not
 * the hand or finger directions. No assumption about VRM0/1 facing or palm roll is needed. */
export function measureWalkFingers(humanoid: Pick<VRMHumanoid, 'getNormalizedBoneNode' | 'normalizedHumanBonesRoot'>) {
  const hinges = new Map<string, FingerHinge>();
  const root = humanoid.normalizedHumanBonesRoot;
  const point = (name: VRMHumanBoneName) => {
    const node = humanoid.getNormalizedBoneNode(name);
    if (!node) return null;
    // At rest every normalized bone has identity rotation and unit scale. Sum its offsets
    // without using the avatar's scene/world rotation (VRM0 is turned using that rotation).
    const v = new Vector3();
    let at = node as typeof node | null;
    for (; at && at !== root; at = at.parent) v.add(at.position);
    return at ? v : null;
  };

  for (const side of ['left', 'right'] as const) {
    const wrist = point(`${side}Hand`);
    const middle = point(`${side}MiddleProximal`);
    const index = point(`${side}IndexProximal`);
    const little = point(`${side}LittleProximal`);
    if (!wrist || !middle || !index || !little) continue;
    const longitudinal = middle.sub(wrist);
    const across = index.sub(little);
    if (longitudinal.lengthSq() < EPS || across.lengthSq() < EPS) continue;
    const normal = longitudinal.normalize().cross(across.normalize());
    if (normal.lengthSq() < EPS) continue;
    normal.normalize().multiplyScalar(side === 'left' ? 1 : -1);

    FINGERS.forEach((finger, f) => {
      const names = JOINTS.map((joint) => `${side}${finger}${joint}` as const);
      const points = names.map(point);
      names.forEach((name, segment) => {
        const joint = points[segment];
        // Last joint has no required fingertip bone; follow the previous segment's axis.
        const end = points[segment + 1] ?? joint;
        const start = points[segment + 1] ? joint : points[segment - 1];
        if (!start || !end || !joint) return;
        const direction = end.clone().sub(start);
        if (direction.lengthSq() < EPS) return;
        const axis = direction.normalize().cross(normal);
        if (axis.lengthSq() < EPS) return;
        hinges.set(name, { axis: axis.normalize(), flex: FLEX[segment]! * (0.85 + f * 0.07), phaseOffset: f * 0.14 + segment * 0.08 });
      });
    });
  }
  return hinges;
}
