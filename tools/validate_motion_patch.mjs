import { readFileSync } from 'node:fs';
const channel = process.argv[2];
if (!['stable', 'beta'].includes(channel)) throw new Error('Invalid channel');
const bytes = readFileSync(`presets/patches/motion-v1-${channel}.json`);
if (bytes.length > 16 * 1024) throw new Error('Patch too large');
const patch = JSON.parse(bytes.toString('utf8'));
const limits = {
  cycleHz: [0.55, 1.4], strideFront: [0.065, 0.15], clearance: [0.006, 0.04],
  heelPitch: [-0.5, -0.1], toePitch: [0.1, 0.65], hipRoll: [0, 0.09],
  torsoRoll: [0, 0.09], armSwing: [0.3, 1.8], elbowSwing: [0, 0.22],
};
if (Object.keys(patch).sort().join(',') !== 'channel,revision,schema,tuning' || patch.schema !== 1 || patch.channel !== channel || !Number.isInteger(patch.revision) || patch.revision < 1 || patch.revision > 0xffffffff) throw new Error('Invalid patch metadata');
if (!patch.tuning || Object.keys(patch.tuning).length !== Object.keys(limits).length || !Object.entries(limits).every(([key, [min, max]]) => Number.isFinite(patch.tuning[key]) && patch.tuning[key] >= min && patch.tuning[key] <= max)) throw new Error('Invalid tuning');
console.log(`Validated ${channel} motion patch ${patch.revision}: ${bytes.length} bytes`);
