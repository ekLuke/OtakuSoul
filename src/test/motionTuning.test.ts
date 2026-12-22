import { describe, expect, it } from 'vitest';
import { DEFAULT_MOTION_TUNING, parseMotionTuning } from '../components/avatar/motionTuning';
import { stockWalkFoot, stockWalkGround } from '../components/avatar/proceduralBody';
import beta from '../../presets/patches/motion-v1-beta.json';
import stable from '../../presets/patches/motion-v1-stable.json';
import fixture from '../../src-tauri/tests/fixtures/motion-patch/motion.json';

describe('data-only motion settings', () => {
  it('matches the baseline fixture and allows valid newer channel snapshots', () => {
    expect(parseMotionTuning(fixture.tuning)).toEqual(DEFAULT_MOTION_TUNING);
    expect(parseMotionTuning(beta.tuning)).not.toBeNull();
    expect(parseMotionTuning(stable.tuning)).not.toBeNull();
  });
  it('rejects unknown, missing, unbounded and nonnumeric data', () => {
    expect(parseMotionTuning({ ...fixture.tuning, source: 'script' })).toBeNull();
    expect(parseMotionTuning({ ...fixture.tuning, heelPitch: 12 })).toBeNull();
    expect(parseMotionTuning({ ...fixture.tuning, cycleHz: '1' })).toBeNull();
    expect(parseMotionTuning({ ...fixture.tuning, toePitch: NaN })).toBeNull();
    expect(parseMotionTuning({})).toBeNull();
  });
  it('changes the actual grounded foot trajectory without editing a VRM', () => {
    const legs = { thigh: .24, shin: .23 };
    const base = stockWalkGround(legs, .46, 1);
    const changed = stockWalkGround(legs, .46, 1, undefined, { ...DEFAULT_MOTION_TUNING, strideFront: .11, heelPitch: -.4 });
    expect(changed.front).toBeGreaterThan(base.front);
    expect(stockWalkFoot(0, changed).pitch).toBeCloseTo(-.4);
    expect(stockWalkFoot(0, base).pitch).toBeCloseTo(-.3);
  });
});
