// @vitest-environment jsdom
import { Group, Mesh } from 'three';
import { VRMExpressionManager, VRMExpression, VRMExpressionMorphTargetBind } from '@pixiv/three-vrm';
import { expect, it, vi } from 'vitest';
import { findThighBulgeMorph } from '../components/avatar/thighBulgeMorph';
import { loadThighBulge, saveThighBulge, onThighBulgeChange } from '../services/avatarThighBulge';

const mesh = (name: string) => {
  const part = new Mesh();
  part.name = name;
  part.morphTargetDictionary = { 'Thigh Bulge': 0, 'Other Shape': 1 };
  part.morphTargetInfluences = [1, 0.35];
  return part;
};

it('changes only the detected exact shape on BODY, restores authored defaults and keeps other morphs', () => {
  const root = new Group();
  const body = mesh('BODY'), other = mesh('SKIRT');
  const unrelated = mesh('BODY');
  unrelated.morphTargetDictionary = { 'Thigh bulge': 0 };
  root.add(body, other, unrelated);
  const morph = findThighBulgeMorph(root)!;
  expect(morph.authored).toBe(1);
  morph.apply(undefined);
  expect(body.morphTargetInfluences).toEqual([1, 0.35]);
  morph.apply(0);
  expect(body.morphTargetInfluences).toEqual([0, 0.35]);
  expect(other.morphTargetInfluences).toEqual([1, 0.35]);
  expect(unrelated.morphTargetInfluences).toEqual([1, 0.35]);
  morph.apply(undefined);
  expect(body.morphTargetInfluences).toEqual([1, 0.35]);
  morph.apply(0.5);
  morph.restore();
  expect(body.morphTargetInfluences).toEqual([1, 0.35]);
});

it('does not override a blendshape driven by a registered expression', () => {
  const root = new Group();
  const body = mesh('BODY');
  root.add(body);
  const manager = new VRMExpressionManager();
  const expr = new VRMExpression('animated');
  expr.addBind(new VRMExpressionMorphTargetBind({ primitives: [body], index: 0, weight: 1 }));
  manager.registerExpression(expr);
  expect(findThighBulgeMorph(root, manager)).toBeNull();
});

it('persists only the chosen avatar adjustment and resets back to absence', () => {
  localStorage.clear();
  const changed = vi.fn();
  const stop = onThighBulgeChange(changed);
  expect(loadThighBulge('/local/Ruru.vrm')).toBeUndefined();
  expect(saveThighBulge('/local/Ruru.vrm', 0)).toBe(true);
  expect(loadThighBulge('/local/Ruru.vrm')).toBe(0);
  expect(loadThighBulge('/local/Mel.vrm')).toBeUndefined();
  expect(saveThighBulge('/local/Ruru.vrm', 2)).toBe(false);
  expect(saveThighBulge('/local/Mel.vrm', 0.8)).toBe(true);
  expect(saveThighBulge('/local/Ruru.vrm', undefined)).toBe(true);
  expect(loadThighBulge('/local/Ruru.vrm')).toBeUndefined();
  expect(loadThighBulge('/local/Mel.vrm')).toBe(0.8);
  expect(changed).toHaveBeenLastCalledWith('/local/Ruru.vrm');
  stop();
});
