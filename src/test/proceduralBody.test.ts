import { describe, expect, it } from 'vitest';
import {
  bodyPose,
  BodySway,
  Breathing,
  computeSitPose,
  resolveSeatPose,
  drift,
  EDGE_SEAT_POSES,
  EDGE_SIT_LEGS,
  FLOOR_SEAT_POSES,
  floorSitPose,
  legReach,
  walkBob,
  stockWalkGround,
  stockWalkFoot,
  stockWalkSupport,
  WALK_CYCLE_HZ,
  WALK_STRIDE,
  type BodyInput,
} from '../components/avatar/proceduralBody';
import { WALK_PACE } from '../components/companion/petPhysics';
import { WALK_TURN } from '../components/companion/petBehavior';
import { frameInterval } from '../components/avatar/avatarStage';

const input = (over: Partial<BodyInput> = {}): BodyInput => ({
  t: 3,
  leftArm: 1,
  rightArm: -1,
  walkPhase: null,
  sway: { x: 0, y: 0 },
  look: { x: 0, y: 0 },
  ...over,
});

describe('bodyPose', () => {
  it('keeps the drift within ±1 and changes over time', () => {
    const values = Array.from({ length: 200 }, (_, i) => drift(i * 0.37, 1.3));
    expect(Math.max(...values.map(Math.abs))).toBeLessThanOrEqual(1);
    expect(new Set(values.map((v) => v.toFixed(3))).size).toBeGreaterThan(150);
  });

  it('lowers both arms mirrored and moves them a little over time', () => {
    const now = bodyPose(input());
    const left = now.leftUpperArm!;
    const right = now.rightUpperArm!;
    // Lowered from the T-pose: about 70° around the front axis, opposite for the two sides.
    expect(left[2]).toBeLessThan(-1);
    expect(right[2]).toBeGreaterThan(1);
    const later = bodyPose(input({ t: 7 }));
    expect(later.leftUpperArm![2]).not.toBeCloseTo(left[2], 3);
  });

  it('curls the fingers towards the palm on both hands', () => {
    const pose = bodyPose(input());
    expect(pose.leftIndexIntermediate![2]).toBeLessThan(0);
    expect(pose.rightIndexIntermediate![2]).toBeGreaterThan(0);
    expect(Math.abs(pose.leftLittleProximal![2])).toBeGreaterThan(Math.abs(pose.leftIndexProximal![2]));
  });

  it('steps with alternating legs and swings each arm against its leg while walking', () => {
    const step = bodyPose(input({ walkPhase: Math.PI / 2 }));
    // Left thigh back, right thigh forward; left arm forward (against the left leg).
    expect(step.leftUpperLeg![0]).toBeGreaterThan(0);
    expect(step.rightUpperLeg![0]).toBeLessThan(0);
    expect(step.leftUpperArm![0]).toBeLessThan(step.rightUpperArm![0]);
    // The leg coming forward bends its knee.
    const swing = bodyPose(input({ walkPhase: Math.PI }));
    expect(swing.leftLowerLeg![0]).toBeGreaterThan(0.25);
    expect(swing.leftLowerLeg![0]).toBeLessThan(0.36);
    expect(swing.rightLowerLeg![0]).toBeLessThan(0.2);
  });

  it('keeps the knee swing bounded throughout the gait cycle on both rig facings', () => {
    for (const facing of [-1, 1]) {
      for (let frame = 0; frame < 60; frame += 1) {
        const pose = bodyPose(input({ leftArm: facing, rightArm: -facing, walkPhase: frame * Math.PI / 30 }));
        expect(Math.abs(pose.leftLowerLeg![0])).toBeLessThan(0.36);
        expect(Math.abs(pose.rightLowerLeg![0])).toBeLessThan(0.36);
        expect(Math.abs(pose.leftToes![0])).toBeLessThanOrEqual(0.16);
      }
    }
  });

  it('keeps knees and ankles on their own side while lengthening the step', () => {
    for (const facing of [-1, 1]) {
      for (let frame = 0; frame < 60; frame += 1) {
        const pose = bodyPose(input({ leftArm: facing, rightArm: -facing, walkPhase: frame * Math.PI / 30 }));
        expect(pose.leftUpperLeg![2] * facing).toBeGreaterThan(0.03);
        expect(pose.rightUpperLeg![2] * facing).toBeLessThan(-0.03);
        expect(pose.leftFoot![2] + pose.leftUpperLeg![2]).toBeCloseTo(0);
        expect(pose.rightFoot![2] + pose.rightUpperLeg![2]).toBeCloseTo(0);
      }
    }
    const contact = bodyPose(input({ walkPhase: Math.PI / 2 }));
    expect(contact.leftUpperLeg![0] - contact.rightUpperLeg![0]).toBeGreaterThan(0.45);
  });

  it('rolls from heel to toe, with a brief shared support and no missing contact', () => {
    const legs = { thigh: 0.34, shin: 0.31 };
    const ground = stockWalkGround(legs, 0.64, 1.5);
    let shared = 0;
    for (let frame = 0; frame < 60; frame += 1) {
      const phase = frame * Math.PI / 30;
      const a = stockWalkFoot(phase, ground);
      const b = stockWalkFoot(phase + Math.PI, ground);
      expect(a.planted || b.planted).toBe(true);
      if (a.planted && b.planted) shared++;
      const pose = bodyPose(input({ walkPhase: phase, stockGround: ground }));
      for (const [side, target] of [['left', a], ['right', b]] as const) {
        const hip = pose[`${side}UpperLeg`]![0];
        const knee = pose[`${side}LowerLeg`]![0];
        expect(-legs.thigh * Math.cos(hip) - legs.shin * Math.cos(hip + knee)).toBeCloseTo(-target.drop, 7);
        expect(-legs.thigh * Math.sin(hip) - legs.shin * Math.sin(hip + knee)).toBeCloseTo(target.reach, 7);
        const [foot] = pose[`${side}Foot`]!;
        expect(hip + knee + foot).toBeCloseTo(target.pitch, 7);
        if (target.planted) {
          const pivot = target.pitch < 0 ? -ground.heel : ground.toe;
          expect(-target.drop - pivot * Math.sin(target.pitch)).toBeCloseTo(-ground.drop, 7);
        }
      }
    }
    expect(shared).toBeGreaterThanOrEqual(10);
    expect(shared).toBeLessThanOrEqual(14);
    expect(stockWalkFoot(0, ground).pitch).toBeLessThan(-0.25);
    expect(stockWalkFoot(Math.PI * 0.12, ground).pitch).toBeLessThan(-0.1);
    expect(stockWalkFoot(Math.PI * 1.16, ground).pitch).toBeGreaterThan(0.35);
    expect(stockWalkFoot(1e-5, ground).reach).toBeCloseTo(stockWalkFoot(-1e-5, ground).reach, 5);
  });

  it('keeps the ankle velocity continuous through toe-off and heel strike', () => {
    const ground = stockWalkGround({ thigh: 0.34, shin: 0.31 }, 0.64, 1.5);
    const dt = 1e-5;
    for (const phase of [0, Math.PI * 1.2, Math.PI * 2]) {
      const sample = stockWalkFoot(phase, ground);
      const before = stockWalkFoot(phase - dt, ground);
      const after = stockWalkFoot(phase + dt, ground);
      for (const axis of ['reach', 'drop', 'pitch'] as const) {
        expect((sample[axis] - before[axis]) / dt).toBeCloseTo((after[axis] - sample[axis]) / dt, 3);
      }
    }
  });

  it('transfers support smoothly without overextending either leg', () => {
    const legs = { thigh: 0.34, shin: 0.31 };
    const base = stockWalkGround(legs, 0.64, 1.5);
    const frames = 1440;
    for (let frame = 0; frame < frames; frame++) {
      const phase = frame * Math.PI * 2 / frames;
      const dt = 1e-5;
      const here = stockWalkSupport(base, phase);
      const before = stockWalkSupport(base, phase - dt);
      const after = stockWalkSupport(base, phase + dt);
      expect(Math.abs(after.drop - 2 * here.drop + before.drop) / dt).toBeLessThan(0.001);
      for (const legPhase of [phase, phase + Math.PI]) {
        const { reach, drop } = stockWalkFoot(legPhase, here);
        expect(Math.hypot(reach, drop)).toBeLessThan(legs.thigh + legs.shin);
      }
    }
  });

  it('raises the pelvis in single support so the stance knee extends without changing foot contact', () => {
    const legs = { thigh: 0.34, shin: 0.31 };
    const base = stockWalkGround(legs, 0.64, 1.5);
    for (const phase of [Math.PI * 0.54, Math.PI * 1.54]) {
      const lifted = stockWalkSupport(base, phase);
      const side = phase < Math.PI ? 'left' : 'right';
      const original = bodyPose(input({ walkPhase: phase, stockGround: base }));
      const corrected = bodyPose(input({ walkPhase: phase, stockGround: lifted }));
      const knee = corrected[`${side}LowerLeg`]![0];
      expect(knee).toBeLessThan(0.18);
      expect(knee).toBeLessThan(original[`${side}LowerLeg`]![0]);
      const hip = corrected[`${side}UpperLeg`]![0];
      const contact = stockWalkFoot(phase + (side === 'right' ? Math.PI : 0), lifted);
      expect(-legs.thigh * Math.cos(hip) - legs.shin * Math.cos(hip + knee)).toBeCloseTo(-contact.drop, 7);
      expect(lifted.hipOffset - base.hipOffset).toBeGreaterThan(0.01);
    }
  });

  it('bends knees and steps forwards on VRM 0.x rigs too (they face the other way inside)', () => {
    const vrm1 = bodyPose(input({ walkPhase: Math.PI }));
    const vrm0 = bodyPose(input({ leftArm: -1, rightArm: 1, walkPhase: Math.PI }));
    expect(vrm0.leftLowerLeg![0]).toBeCloseTo(-vrm1.leftLowerLeg![0]);
    expect(vrm0.leftUpperLeg![0]).toBeCloseTo(-vrm1.leftUpperLeg![0]);
    // Turns about the vertical axis stay as they are.
    expect(vrm0.hips![1]).toBeCloseTo(vrm1.hips![1]);
    // Sitting: thighs forward on both, legs apart to each side.
    expect(floorSitPose(1).leftUpperLeg![0]).toBeLessThan(-1);
    expect(floorSitPose(-1).leftUpperLeg![0]).toBeGreaterThan(1);
    expect(floorSitPose(-1).leftUpperLeg![2]).toBeCloseTo(-floorSitPose(1).leftUpperLeg![2]);
    // Elbows (a turn about the vertical axis) bend the same way on both rigs, arms reach forward.
    expect(floorSitPose(-1).leftLowerArm![1]).toBeCloseTo(floorSitPose(1).leftLowerArm![1]);
    expect(floorSitPose(-1).leftUpperArm![0]).toBeCloseTo(-floorSitPose(1).leftUpperArm![0]);
    expect(bodyPose(input({ leftArm: -1, rightArm: 1 })).leftLowerArm![1]).toBeCloseTo(bodyPose(input()).leftLowerArm![1]);
  });

  it('reaches the ankle where the seat needs it, with the knee up', () => {
    const legs = { thigh: 0.4, shin: 0.38 };
    for (const [reach, drop] of [
      [0.42, 0.02],
      [0.3, -0.03],
      [0.5, 0.1],
    ] as const) {
      const { flex, bend } = legReach(legs, reach, drop);
      // Forward kinematics in the leg's plane: angles from hanging straight down.
      const kneeX = legs.thigh * Math.sin(flex);
      const kneeY = -legs.thigh * Math.cos(flex);
      const ankleX = kneeX + legs.shin * Math.sin(flex - bend);
      const ankleY = kneeY - legs.shin * Math.cos(flex - bend);
      expect(ankleX).toBeCloseTo(reach, 4);
      expect(ankleY).toBeCloseTo(-drop, 4);
      // The knee is above the hip line (drawn up), not below it.
      expect(kneeY).toBeGreaterThan(0);
    }
  });

  it('steps as fast as the pet moves, so the planted foot does not slide', () => {
    // The figure fills 0.8 / 1.02 of the window; seen turned by WALK_TURN, a stride covers less.
    const figureHeightsPerSecond = WALK_PACE / (0.8 / 1.02);
    const ground = WALK_CYCLE_HZ * WALK_STRIDE * Math.cos(WALK_TURN);
    expect(ground / figureHeightsPerSecond).toBeGreaterThan(0.9);
    expect(ground / figureHeightsPerSecond).toBeLessThan(1.1);
  });

  it('rolls the foot from heel to toes and lets the hips dip between steps', () => {
    // Left leg in front (heel down, toes up) and behind (pushing off, toes down).
    const front = bodyPose(input({ walkPhase: (3 * Math.PI) / 2 }));
    const back = bodyPose(input({ walkPhase: Math.PI / 2 }));
    expect(front.leftFoot![0]).toBeLessThan(back.leftFoot![0]);
    expect(walkBob(null)).toBe(0);
    expect(walkBob(0)).toBeCloseTo(0);
    expect(walkBob(Math.PI / 2)).toBeLessThan(0);
  });

  it('lifts the arms when the body trails upwards (window dropping)', () => {
    const still = bodyPose(input());
    const lifted = bodyPose(input({ sway: { x: 0, y: 0.8 } }));
    expect(Math.abs(lifted.leftUpperArm![2])).toBeLessThan(Math.abs(still.leftUpperArm![2]));
    expect(Math.abs(lifted.rightUpperArm![2])).toBeLessThan(Math.abs(still.rightUpperArm![2]));
  });

  it('adapts posture to mood and adds subtle speaking rhythm', () => {
    const neutral = bodyPose(input({ t: 1.2 }));
    const sad = bodyPose(input({ t: 1.2, mood: 'sad' }));
    const happy = bodyPose(input({ t: 1.2, mood: 'happy' }));
    const blush = bodyPose(input({ t: 1.2, mood: 'blush' }));
    expect(sad.neck![0]).toBeGreaterThan(neutral.neck![0]);
    expect(Math.abs(sad.leftShoulder![2])).toBeGreaterThan(Math.abs(neutral.leftShoulder![2]));
    expect(happy.chest![0]).toBeLessThan(neutral.chest![0]);
    expect(blush.neck![2]).not.toBeCloseTo(neutral.neck![2], 3);

    const quiet = bodyPose(input({ t: 1.0, speaking: false }));
    const talking = bodyPose(input({ t: 1.0, speaking: true }));
    expect(talking.neck![0]).not.toBeCloseTo(quiet.neck![0], 3);
    expect(talking.leftLowerArm![1]).not.toBeCloseTo(quiet.leftLowerArm![1], 3);
  });

  it('adds gentle breathing while sitting and keeps edge feet relaxed', () => {
    const stillSit = floorSitPose(1, undefined, false, 0);
    const breathSit = floorSitPose(1, undefined, false, 1);
    expect(breathSit.chest![0]).toBeGreaterThan(stillSit.chest![0]);
    const edgeSit = floorSitPose(1, EDGE_SIT_LEGS, true);
    expect(edgeSit.leftFoot![0]).toBeCloseTo(0.18, 4);
  });

  it('animates upperChest, toe push-off, finger micro-wave and standing ankle compensation', () => {
    const early = bodyPose(input({ t: 1.0 }));
    const later = bodyPose(input({ t: 4.5 }));
    expect(early.upperChest).toBeDefined();
    expect(early.leftToes).toBeDefined();
    expect(early.leftFoot![0]).toBeLessThan(0);
    expect(later.leftIndexIntermediate![2]).not.toBeCloseTo(early.leftIndexIntermediate![2], 4);

    // Abstoß-Phase hinten (`walkPhase = 3 * Math.PI / 2` -> rechtes Bein hinten mit `phase = 5*PI/2`): Zehen biegen sich ab.
    const walking = bodyPose(input({ walkPhase: Math.PI / 2 + 0.25 }));
    expect(walking.leftToes![0]).toBeGreaterThan(0.05);
  });

  it('produces distinct realistic sitting poses for floor and edge variants', () => {
    const legs = { thigh: 0.4, shin: 0.38 };
    const floorSignatures = new Set(
      FLOOR_SEAT_POSES.map((pose) => {
        const spec = computeSitPose(1, legs, 0.005, pose, 1.5);
        return [
          spec.pose.leftUpperLeg![0].toFixed(2),
          spec.pose.leftUpperLeg![1].toFixed(2),
          spec.pose.rightLowerLeg![0].toFixed(2),
          spec.rightHand.alongLeg.toFixed(2),
        ].join(':');
      }),
    );
    expect(floorSignatures.size).toBe(FLOOR_SEAT_POSES.length);

    const edgeSignatures = new Set(
      EDGE_SEAT_POSES.map((pose) => {
        const spec = computeSitPose(1, legs, 0.05, pose, 0.4);
        return [
          spec.pose.spine![0].toFixed(2),
          spec.pose.leftUpperLeg![1].toFixed(2),
          spec.leftHand.alongLeg.toFixed(2),
        ].join(':');
      }),
    );
    expect(edgeSignatures.size).toBe(EDGE_SEAT_POSES.length);

    // Dangling an der Fensterkante: Unterschenkel pendeln gegenphasig über der Zeit.
    const t0 = computeSitPose(1, legs, 0.05, 'dangle', 0);
    const tPeak = computeSitPose(1, legs, 0.05, 'dangle', Math.PI / 4.2);
    expect(tPeak.pose.leftLowerLeg![0]).toBeGreaterThan(t0.pose.leftLowerLeg![0]);
    expect(tPeak.pose.rightLowerLeg![0]).toBeLessThan(t0.pose.rightLowerLeg![0]);

    // VRM 0.x Spiegelung kehrt X- und Z-Winkel aller Sitzposen sauber um.
    const cross1 = computeSitPose(1, legs, 0.005, 'crissCross', 0.5).pose;
    const cross0 = computeSitPose(-1, legs, 0.005, 'crissCross', 0.5).pose;
    expect(cross0.leftUpperLeg![0]).toBeCloseTo(-cross1.leftUpperLeg![0], 4);
    expect(cross0.leftUpperLeg![2]).toBeCloseTo(-cross1.leftUpperLeg![2], 4);
  });

  it('opens the recovery pose without changing the user’s ordinary sitting poses', () => {
    const legs = { thigh: 0.4, shin: 0.38 };
    const recovery = computeSitPose(1, legs, 0.005, resolveSeatPose('floor', null, true)).pose;
    const floor = computeSitPose(1, legs, 0.005, resolveSeatPose('floor', null, false)).pose;
    expect(recovery.leftLowerLeg![0]).toBeLessThan(floor.leftLowerLeg![0]);
    expect(recovery.rightLowerLeg![0]).toBeLessThan(floor.rightLowerLeg![0]);
    expect(resolveSeatPose('edge', null, false)).toBe('dangle');
    expect(resolveSeatPose('floor', 'sideSit', false)).toBe('sideSit');
  });

  it.each(['hugKnees', 'relaxedLegs'] as const)('keeps %s legs facing forwards with flatter ankles', (name) => {
    for (const legs of [{ thigh: 0.4, shin: 0.38 }, { thigh: 0.30, shin: 0.40 }, { thigh: 0.44, shin: 0.32 }]) {
      for (const facing of [-1, 1]) {
        const { pose } = computeSitPose(facing, legs, 0.02, name);
        for (const side of ['left', 'right'] as const) {
          const [hip, hipYaw, hipRoll] = pose[`${side}UpperLeg`]!;
          const [knee, kneeYaw, kneeRoll] = pose[`${side}LowerLeg`]!;
          const [foot, footYaw, footRoll] = pose[`${side}Foot`]!;
          expect([hipYaw, hipRoll, kneeYaw, kneeRoll, footYaw, footRoll].every((v) => v === 0)).toBe(true);
          expect(Math.abs(knee)).toBeLessThan(1.82);
          expect(hip + knee + foot).toBeCloseTo(0, 5);
          expect(-legs.thigh * Math.cos(hip) - legs.shin * Math.cos(hip + knee)).toBeCloseTo(-0.02, 5);
        }
      }
    }
  });

  it('keeps knees lower with planted feet in the floor hug pose', () => {
    const legs = { thigh: 0.4, shin: 0.38 };
    const drop = 0.005;
    for (const facing of [1, -1]) {
      const { pose } = computeSitPose(facing, legs, drop, 'hugKnees');
      for (const side of ['left', 'right'] as const) {
        const hip = pose[`${side}UpperLeg`]![0];
        const knee = pose[`${side}LowerLeg`]![0];
        const foot = pose[`${side}Foot`]![0];
        // Sagittal knee height above the seated hip, ignoring the small outward tilt.
        expect(-Math.cos(hip)).toBeLessThan(0.75);
        expect(-legs.thigh * Math.cos(hip) - legs.shin * Math.cos(hip + knee)).toBeCloseTo(-drop, 5);
        expect(hip + knee + foot).toBeCloseTo(0, 5);
      }
    }
  });
});

describe('BodySway', () => {
  const run = (sway: BodySway, frames: number, dx: number, dy: number) => {
    for (let i = 0; i < frames; i += 1) sway.update(dx, dy, 1 / 30);
  };

  it('trails behind a window moving sideways and settles when it stops', () => {
    const sway = new BodySway();
    run(sway, 10, 0.03, 0);
    expect(sway.offset.x).toBeLessThan(-0.05);
    run(sway, 90, 0, 0);
    expect(Math.abs(sway.offset.x)).toBeLessThan(0.02);
  });

  it('rises while the window falls, and stays within bounds when thrown hard', () => {
    const sway = new BodySway();
    run(sway, 8, 0, 0.05);
    expect(sway.offset.y).toBeGreaterThan(0.05);
    run(sway, 5, 2, -2);
    expect(Math.abs(sway.offset.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(sway.offset.y)).toBeLessThanOrEqual(1);
  });

  it('stays at rest without movement', () => {
    const sway = new BodySway();
    run(sway, 60, 0, 0);
    expect(sway.offset).toEqual({ x: 0, y: 0 });
  });
});

describe('frameInterval', () => {
  it('draws every frame at 60 and waits a little less than the period below', () => {
    expect(frameInterval(60)).toBe(0);
    expect(frameInterval(30)).toBeCloseTo(32.33, 1);
    expect(frameInterval(20)).toBe(49);
  });
});

describe('Breathing', () => {
  const calm = { walking: false, windowSpeed: 0, sleep: 0 };
  const advance = (b: Breathing, s: number, input: Parameters<Breathing['update']>[1]) => {
    let state = b.update(0, input);
    for (let i = 0; i < s * 10; i++) state = b.update(0.1, input);
    return state;
  };

  it('breathes faster and deeper after a walk, and calms down only slowly', () => {
    const rest = new Breathing();
    const ran = new Breathing();
    const still = advance(rest, 10, calm);
    const walked = advance(ran, 10, { ...calm, walking: true });
    expect(walked.depth).toBeGreaterThan(still.depth);
    expect(walked.phase).toBeGreaterThan(still.phase);
    expect(advance(ran, 5, calm).depth).toBeGreaterThan(1.1);
    expect(advance(ran, 120, calm).depth).toBeLessThan(1.02);
  });

  it('breathes slower and deeper asleep', () => {
    const awake = advance(new Breathing(), 10, calm);
    const asleep = advance(new Breathing(), 10, { ...calm, sleep: 1 });
    expect(asleep.phase).toBeLessThan(awake.phase);
    expect(asleep.depth).toBeGreaterThan(awake.depth);
  });

});
