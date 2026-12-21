import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { HangRig } from '../components/avatar/petHang';
import type { Hang, Recover } from '../components/avatar/hangTimeline';

function makeRig() {
  const scene = new THREE.Group();
  const bones = new Map<VRMHumanBoneName, THREE.Object3D>();
  const add = (name: VRMHumanBoneName, parent: THREE.Object3D, y: number) => {
    const node = new THREE.Object3D();
    node.position.y = y;
    parent.add(node);
    bones.set(name, node);
    return node;
  };
  const hips = add('hips', scene, 0.8);
  const spine = add('spine', hips, 0.12);
  const chest = add('chest', spine, 0.15);
  const upperChest = add('upperChest', chest, 0.12);
  const neck = add('neck', upperChest, 0.12);
  const head = add('head', neck, 0.12);
  const foot = add('leftFoot', hips, -0.75);
  foot.position.x = -0.1;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 30);
  camera.position.set(0, 0.85, 3.2);
  camera.lookAt(0, 0.85, 0);
  camera.updateMatrixWorld(true);
  const reset = vi.fn();
  const vrm = { scene, humanoid: { getNormalizedBoneNode: (name: VRMHumanBoneName) => bones.get(name) }, springBoneManager: { reset } } as unknown as VRM;
  const rig = new HangRig(vrm, camera, 1.6, 1);
  let t = 0;
  const advance = (frames: number, hang: Hang | null, recover: Recover | null = null, seat = 0) => {
    for (let i = 0; i < frames; i++) {
      for (const bone of bones.values()) bone.quaternion.identity();
      t += 1 / 60;
      rig.sync(hang, recover, t);
      rig.apply(1 / 60, t, { x: 0, y: 0 });
      rig.resetSpringsWhenUpright(seat);
    }
  };
  return { head, advance, reset, rig };
}

const makeGrip = (grip: Hang['grip']): Hang => ({ grip, at: { x: 0, y: 0.6 }, anchor: { x: 0, y: 0.55 } });

describe('desktop pet deep folds', () => {
  it('keeps an upright silhouette and a visible forward lean during a hip grab', () => {
    const { advance, head, reset } = makeRig();
    advance(180, makeGrip('hip'));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    expect(up.z).toBeGreaterThan(0.3);
    expect(up.y).toBeGreaterThan(0.78);
    expect(reset).not.toHaveBeenCalled();
  });

  it('straightens the torso before settling into the seated recovery after a hip drop', () => {
    const { advance, rig } = makeRig();
    const scenePitch = () => new THREE.Euler().setFromQuaternion(rig.turn).x;
    advance(90, makeGrip('hip'));
    expect(scenePitch()).toBeGreaterThan(0.25);
    const landing = { id: 1, kind: 'back' } as const;
    advance(1, null, landing);
    expect(scenePitch()).toBeGreaterThan(0.25);
    advance(37, null, landing);
    expect(scenePitch()).toBeCloseTo(0, 3);
    expect(rig.seatShare((90 + 1 + 37) / 60)).toBeLessThan(0.5);
  });

  it.each(['hip', 'feet'] as const)('resets springs once after releasing a %s grab without a landing animation', (kind) => {
    const { advance, reset } = makeRig();
    advance(90, makeGrip(kind));
    advance(1, null);
    expect(reset).not.toHaveBeenCalled();
    advance(240, null, null, 1);
    expect(reset).not.toHaveBeenCalled();
    advance(10, null);
    expect(reset).toHaveBeenCalledTimes(1);
    advance(60, null);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('resets after a feet landing instead of relying on the old non-feet recovery branch', () => {
    const { advance, reset } = makeRig();
    const recovery = { id: 1, kind: 'feet' } as const;
    advance(90, makeGrip('hip'));
    advance(1, null, recovery);
    expect(reset).not.toHaveBeenCalled();
    advance(240, null, recovery);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('does not disturb a shoulder grab or normal idle', () => {
    const { advance, reset } = makeRig();
    advance(90, makeGrip('shoulder'));
    advance(240, null);
    expect(reset).not.toHaveBeenCalled();
  });
});
