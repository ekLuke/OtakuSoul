import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bodyPose, groundWalkLegShare, stockWalkTorsoShare, walkArmDrop, walkBob, walkRelaxationShare } from '../components/avatar/proceduralBody';
import { WalkPoseBlend } from '../components/avatar/gait';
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
  it('lets the starter walk use a coordinated torso without remapping a custom clip', () => {
    for (const bone of ['spine', 'chest', 'upperChest']) {
      expect(stockWalkTorsoShare(bone, 'ual_walk.vrma', 0.75)).toBe(0.75);
      expect(stockWalkTorsoShare(bone, 'custom.vrma', 0.75)).toBe(0);
    }
    expect(stockWalkTorsoShare('neck', 'ual_walk.vrma', 0.75)).toBe(0);
    expect(stockWalkTorsoShare('chest', 'ual_walk.vrma', 0)).toBe(0);
  });

  it('only mixes relaxed limbs as the actual walk clip comes in, not for standing or sitting', () => {
    const player = makePlayer(['idle', 'walk', 'sit']);
    expect(player.locomotionWeight).toBe(0);
    expect(player.setLoopState('walk')).toBe(true);
    player.update(0.175);
    expect(player.locomotionWeight).toBeCloseTo(0.5);
    expect(walkRelaxationShare('leftIndexProximal', player.locomotionWeight)).toBeCloseTo(0.5);
    expect(walkRelaxationShare('rightThumbMetacarpal', player.locomotionWeight)).toBeCloseTo(0.5);
    expect(walkRelaxationShare('leftUpperArm', player.locomotionWeight)).toBeCloseTo(0.45);
    expect(walkRelaxationShare('leftHand', player.locomotionWeight)).toBeCloseTo(0.4);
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

  it('keeps upper arms near the sides of T- and A-pose rigs, even under lateral sway', () => {
    for (const facing of [-1, 1]) {
      for (const restDown of [0, 0.6, 1.1]) {
        const elbow = { x: Math.cos(restDown), y: -Math.sin(restDown) };
        const down = walkArmDrop(elbow);
        const sideArm = new THREE.Vector3(facing * elbow.x, elbow.y, 0);
        for (const phase of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
          const pose = bodyPose({
            t: 0.6, leftArm: facing, rightArm: -facing, walkPhase: phase,
            walkArmDrops: { left: down, right: down }, sway: { x: 1, y: 1 }, look: { x: 0, y: 0 },
          });
          const [x, y, z] = pose.leftUpperArm!;
          const elbowDirection = sideArm.clone().applyEuler(new THREE.Euler(x, y, z));
          expect(elbowDirection.y).toBeLessThan(-0.86);
          expect(Math.abs(elbowDirection.x)).toBeLessThan(0.4);
        }
      }
    }
  });

  it('allows a mostly lowered shoulder and natural wrist while a wide-arm clip drives the legs', () => {
    for (const bone of ['leftShoulder', 'leftUpperArm', 'rightLowerArm', 'rightHand']) {
      const share = walkRelaxationShare(bone, 1);
      expect(share).toBeGreaterThanOrEqual(0.8);
      expect(walkRelaxationShare(bone, 0)).toBe(0);
    }
    expect(walkRelaxationShare('leftUpperLeg', 1)).toBe(0);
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

describe('starter walk contact pose', () => {
  it('replaces only the starter clip legs and pelvis, in proportion to its blend', () => {
    for (const bone of ['hips', 'leftUpperLeg', 'leftLowerLeg', 'rightFoot', 'rightToes']) {
      expect(groundWalkLegShare(bone, 'ual_walk.vrma', 0.6)).toBe(0.6);
      expect(groundWalkLegShare(bone, 'my_animation.vrma', 0.6)).toBe(0);
      expect(groundWalkLegShare(bone, null, 0)).toBe(0);
    }
    expect(groundWalkLegShare('spine', 'ual_walk.vrma', 1)).toBe(0);
    expect(groundWalkLegShare('leftHand', 'ual_walk.vrma', 1)).toBe(0);
  });
});

describe('VRM walk-to-rest transition', () => {
  it('keeps a frozen walk clip weighted until it fades to idle', () => {
    const player = makePlayer(['idle', 'walk']);
    player.setLoopState('walk');
    player.update(0.35);
    player.setLoopSpeed(0);
    player.update(0.016);
    expect(player.locomotionWeight).toBeCloseTo(1);
    expect(player.bodyWeight).toBeCloseTo(1);

    player.setLoopState(null);
    player.update(0.175);
    expect(player.locomotionWeight).toBe(0);
    expect(player.bodyWeight).toBeCloseTo(1);
    expect(player.standingWeight).toBeCloseTo(0.5);
    player.update(0.175);
    expect(player.standingWeight).toBeCloseTo(1);
  });

  it('settles the last step, elbow and hip height over several frames instead of snapping', () => {
    const input = {
      t: 1, leftArm: 1, rightArm: -1, walkPhase: 1.8,
      sway: { x: 0, y: 0 }, look: { x: 0, y: 0 },
    };
    const blend = new WalkPoseBlend();
    const walk = bodyPose(input);
    const rest = bodyPose({ ...input, walkPhase: null });
    expect(blend.update(true, false, 0.4)).toBe(1);
    const first = blend.update(false, true, 1 / 60);
    expect(first).toBeGreaterThan(0.98);
    const half = blend.update(false, true, 0.175 - 1 / 60);
    expect(half).toBeCloseTo(0.5);
    const settling = bodyPose({ ...input, walkShare: half });
    expect(settling.leftUpperLeg![0]).toBeCloseTo((walk.leftUpperLeg![0] + rest.leftUpperLeg![0]) / 2);
    expect(settling.leftLowerArm![1]).toBeCloseTo((walk.leftLowerArm![1] + rest.leftLowerArm![1]) / 2);
    expect(walkBob(input.walkPhase) * half).toBeCloseTo(walkBob(input.walkPhase) / 2);
    expect(bodyPose({ ...input, walkShare: blend.update(false, true, 0.2) })).toEqual(rest);
  });

  it('does not hold the walk pose during a grab, fall, or sit and resumes without jumping', () => {
    const blend = new WalkPoseBlend();
    blend.update(true, false, 0.4);
    expect(blend.update(false, true, 0.1)).toBeGreaterThan(0);
    expect(blend.update(false, false, 0.016)).toBe(0);
    expect(blend.update(false, true, 0.1)).toBe(0);
    expect(blend.update(true, false, 0.016)).toBeLessThan(0.02);
  });
});
