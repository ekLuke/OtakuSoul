/** Data-only parameters for the built-in VRM gait. Never evaluated as code. */
export const DEFAULT_MOTION_TUNING = Object.freeze({
  cycleHz: 0.85,
  strideFront: 0.095,
  clearance: 0.014,
  heelPitch: -0.30,
  toePitch: 0.45,
  hipRoll: 0.044,
  torsoRoll: 0.036,
  armSwing: 1.2,
  elbowSwing: 0.10,
});
export type MotionTuning = { [K in keyof typeof DEFAULT_MOTION_TUNING]: number };
const limits: Record<keyof MotionTuning, [number, number]> = {
  cycleHz: [0.55, 1.4], strideFront: [0.065, 0.15], clearance: [0.006, 0.04],
  heelPitch: [-0.5, -0.1], toePitch: [0.1, 0.65], hipRoll: [0, 0.09],
  torsoRoll: [0, 0.09], armSwing: [0.3, 1.8], elbowSwing: [0, 0.22],
};
export function parseMotionTuning(value: unknown): MotionTuning | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(limits) as Array<keyof MotionTuning>;
  if (Object.keys(obj).length !== keys.length) return null;
  if (!keys.every((key) => {
    const n = obj[key];
    const [min, max] = limits[key];
    return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
  })) return null;
  return Object.fromEntries(keys.map((k) => [k, obj[k]])) as MotionTuning;
}
