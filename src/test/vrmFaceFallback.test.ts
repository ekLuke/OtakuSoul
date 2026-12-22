import { Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { VRMExpression, VRMExpressionManager } from '@pixiv/three-vrm';
import { findFaceFallbacks } from '../components/avatar/vrmFaceFallback';

const face = (names: string[]) => {
  const root = new Object3D();
  const mesh = new Mesh();
  mesh.morphTargetInfluences = names.map(() => 0);
  mesh.morphTargetDictionary = Object.fromEntries(names.map((name, index) => [name, index]));
  root.add(mesh);
  return { root, mesh };
};

describe('VRM facial emote fallbacks', () => {
  const targets = [
    'Mouth - Cheek Puff', 'Face - Cheeks Wider', 'Face - Cheeks Narrow',
    'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
    'Emote - Blush 3', 'Emote - Blush 1', 'Emote - Blush 2', 'Emote - Blush Solid',
    'Emote - Heart Eye', 'aa', 'Wink',
  ];
  it('leaves mouths and cheeks alone and uses only one raw blush if needed', () => {
    const { root, mesh } = face(targets);
    expect(findFaceFallbacks(root)).toEqual([
      { mesh, index: targets.indexOf('Emote - Blush 1'), kind: 'blush' },
      { mesh, index: targets.indexOf('Emote - Heart Eye'), kind: 'heartEyes' },
    ]);
  });
  it('lets authored expressions drive the face instead of stacking raw morphs on top', () => {
    const { root, mesh } = face([...targets, 'Smug']);
    const manager = new VRMExpressionManager();
    manager.registerExpression(new VRMExpression('Blush'));
    manager.registerExpression(new VRMExpression('HeartEyes'));
    manager.registerExpression(new VRMExpression('Smug'));
    expect(findFaceFallbacks(root, manager)).toEqual([]);
    expect(mesh.morphTargetInfluences).toEqual(Array(targets.length + 1).fill(0));
  });
});
