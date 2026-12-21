import { describe, expect, it } from 'vitest';
import { Object3D, Quaternion, Vector3 } from 'three';
import type { VRMHumanBoneName } from '@pixiv/three-vrm';
import { measureWalkFingers } from '../components/avatar/walkFingers';

function handRig(side: 'left' | 'right', turn: Quaternion) {
  const root = new Object3D();
  // This arbitrary scene yaw must not affect the rest-space hinge angle.
  root.rotation.y = 1.6;
  const nodes = new Map<string, Object3D>();
  const out = side === 'left' ? 1 : -1;
  const insert = (name: string, parent: Object3D, x: number, y: number, z: number) => {
    const node = new Object3D();
    node.position.set(x, y, z).applyQuaternion(turn);
    parent.add(node);
    nodes.set(side + name, node);
    return node;
  };
  const wrist = insert('Hand', root, out * 1.2, 0, 0);
  for (const [i, name] of ['Index', 'Middle', 'Ring', 'Little'].entries()) {
    const joint = insert(name + 'Proximal', wrist, out * 0.1, 0, 0.045 - 0.03 * i);
    const middle = insert(name + 'Intermediate', joint, out * 0.042, 0, 0);
    insert(name + 'Distal', middle, out * 0.029, 0, 0);
  }
  return {
    nodes,
    normalizedHumanBonesRoot: root,
    getNormalizedBoneNode: (name: VRMHumanBoneName) => nodes.get(name) ?? null,
  };
}

describe('anatomical VRM walking fingers', () => {
  for (const facing of [0, Math.PI]) {
    for (const side of ['left', 'right'] as const) {
      it(`flexes ${side} toward the palm and not along adjacent fingers, yaw ${facing}`, () => {
        const out = side === 'left' ? 1 : -1;
        const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), facing);
        // Rolled palm: a fixed Z rotation bends nearly sideways in this rest pose.
        yaw.multiply(new Quaternion().setFromAxisAngle(new Vector3(out, 0, 0), 1.4));
        const rig = handRig(side, yaw);
        const hinges = measureWalkFingers(rig);
        expect(hinges.size).toBe(12);
        const palm = new Vector3(0, -1, 0).applyQuaternion(yaw);
        const downFinger = new Vector3(out, 0, 0).applyQuaternion(yaw);
        const across = new Vector3(0, 0, 1).applyQuaternion(yaw);
        const segment = downFinger.clone();
        let flexTotal = 0;
        for (const joint of ['Proximal', 'Intermediate', 'Distal']) {
          const hinge = hinges.get(side + 'Middle' + joint)!;
          segment.applyAxisAngle(hinge.axis, hinge.flex);
          flexTotal += hinge.flex;
        }
        expect(segment.dot(palm)).toBeGreaterThan(0.9);
        expect(segment.dot(across)).toBeCloseTo(0);
        // Loose curl, not a fully curled fist: distal segment still points away from wrist.
        expect(segment.dot(downFinger)).toBeGreaterThan(0.2);
        expect(flexTotal).toBeLessThan(Math.PI / 2);
      });
    }
  }

  it('does not impose a guessed hinge on an incomplete or degenerate hand', () => {
    const rig = handRig('left', new Quaternion());
    rig.nodes.get('leftLittleProximal')!.position.copy(rig.nodes.get('leftIndexProximal')!.position);
    expect(measureWalkFingers(rig).size).toBe(0);
    rig.nodes.delete('leftLittleProximal');
    expect(measureWalkFingers(rig).size).toBe(0);
  });
});
