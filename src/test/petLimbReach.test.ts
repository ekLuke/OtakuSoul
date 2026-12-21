import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { reachLimb } from '../components/avatar/boneTurns';

function chain() {
  const upper = new THREE.Object3D();
  const lower = new THREE.Object3D();
  const end = new THREE.Object3D();
  upper.add(lower);
  lower.add(end);
  lower.position.y = -0.5;
  end.position.y = -0.45;
  lower.rotation.x = -0.8;
  return { upper, lower, end };
}

describe('desktop pet limb reach', () => {
  it.each([-1, 1])('bends towards pole %s instead of trusting the input pose', (sign) => {
    const { upper, lower, end } = chain();
    const target = new THREE.Vector3(0, -0.72, 0);
    reachLimb(upper, lower, end, target, 1, new THREE.Vector3(0, 0, sign), 2.25);
    expect(lower.getWorldPosition(new THREE.Vector3()).z * sign).toBeGreaterThan(0.15);
    expect(end.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-5);
  });

  it('limits flexion even if the requested target is too close to the joint', () => {
    const { upper, lower, end } = chain();
    reachLimb(upper, lower, end, new THREE.Vector3(0, -0.01, 0), 1, new THREE.Vector3(0, 0, 1), 2.25);
    const mid = lower.getWorldPosition(new THREE.Vector3());
    const tip = end.getWorldPosition(new THREE.Vector3());
    expect(mid.angleTo(tip.clone().sub(mid))).toBeCloseTo(2.25, 5);
  });
});
