import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bodyPose, walkRelaxationShare } from '../components/avatar/proceduralBody';
import { AvatarMotionPlayer } from '../components/avatar/vrmMotions';
import type { MotionRole } from '../utils/avatarGestures';

const clip = (name: MotionRole, duration = 1) => new THREE.AnimationClip(name, duration, [
  new THREE.NumberKeyframeTrack('.position[x]', [0, duration], [0, 0.1]),
]);

function makePlayer(roles: MotionRole[], vrm = true) {
  const player = new AvatarMotionPlayer(new THREE.Object3D(), undefined, vrm);
  player.setClips(new Map(roles.map((role) => [role, [clip(role)]])));
  player.update(0.1);
  return player;
}

describe('VRM walk relaxation', () => {
  it('only mixes relaxed limbs as the actual walk clip comes in, not for standing or sitting', () => {
    const player = makePlayer(['idle', 'walk', 'sit']);
    expect(player.locomotionWeight).toBe(0);
    expect(player.setLoopState('walk')).toBe(true);
    player.update(0.175);
    expect(player.locomotionWeight).toBeCloseTo(0.5);
    expect(walkRelaxationShare('leftIndexProximal', player.locomotionWeight)).toBeCloseTo(0.5);
    expect(walkRelaxationShare('rightThumbMetacarpal', player.locomotionWeight)).toBeCloseTo(0.5);
    expect(walkRelaxationShare('leftUpperArm', player.locomotionWeight)).toBeCloseTo(0.125);
    expect(walkRelaxationShare('rightFoot', player.locomotionWeight)).toBe(0);
    player.setLoopState('sit');
    player.update(0.4);
    expect(player.locomotionWeight).toBe(0);
    expect(player.bodyWeight).toBeCloseTo(1);
  });

  it('gives a gesture priority and fades the walk back in afterwards', () => {
    const player = makePlayer(['idle', 'walk', 'jump']);
    player.setLoopState('walk');
    player.update(0.4);
    expect(player.locomotionWeight).toBeCloseTo(1);
    expect(player.play('jump')).toBe(true);
    player.update(0.4);
    expect(player.isPlayingGesture).toBe(true);
    expect(player.locomotionWeight).toBe(0);
    expect(player.bodyWeight).toBeCloseTo(1);
    player.update(0.7);
    player.update(0.4);
    expect(player.isPlayingGesture).toBe(false);
    expect(player.locomotionWeight).toBeCloseTo(1);
  });

  it('fades idle out for procedural VRM walking and back in when walking ends', () => {
    const player = makePlayer(['idle', 'jump']);
    expect(player.bodyWeight).toBeCloseTo(1);
    expect(player.setLoopState('walk')).toBe(false);
    player.update(0.4);
    expect(player.bodyWeight).toBeCloseTo(0);
    expect(player.locomotionWeight).toBe(0);
    expect(player.play('jump')).toBe(true);
    player.update(0.4);
    expect(player.bodyWeight).toBeCloseTo(1);
    player.update(0.75);
    player.update(0.4);
    expect(player.bodyWeight).toBeCloseTo(0);
    player.setLoopState(null);
    player.update(0.4);
    expect(player.bodyWeight).toBeCloseTo(1);
  });

  it('does not fade idle for viewers without a procedural walk', () => {
    const player = makePlayer(['idle'], false);
    player.setLoopState('walk');
    player.update(0.4);
    expect(player.bodyWeight).toBeCloseTo(1);
  });

  it('changes the relaxed finger curl with footfall phase', () => {
    const at = (walkPhase: number) => bodyPose({
      t: 0, leftArm: 1, rightArm: -1, walkPhase,
      sway: { x: 0, y: 0 }, look: { x: 0, y: 0 },
    });
    const first = at(0.65 + Math.PI / 2);
    const second = at(0.65 + Math.PI * 1.5);
    expect(first.leftIndexProximal![2]).toBeLessThan(second.leftIndexProximal![2]);
    expect(first.rightIndexProximal![2]).toBeLessThan(second.rightIndexProximal![2]);
  });
});
