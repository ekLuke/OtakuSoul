import { Bone, BufferGeometry, Float32BufferAttribute, Object3D, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { isWalkTail, tailSkinBones, walkTailSpring } from '../components/avatar/walkTailSpring';

describe('walking tail springs', () => {
  it('names explicit tail chains, not ponytails, hair, cloth or wings', () => {
    expect(isWalkTail({ name: 'Tail_01.L', parent: null })).toBe(true);
    expect(isWalkTail({ name: 'hidden segment', parent: { name: 'TailBase', parent: null } })).toBe(true);
    for (const name of ['PonyTail', 'Ponytail_01', 'Tailcoat', 'Wing1', 'Bangs_01']) {
      expect(isWalkTail({ name, parent: null })).toBe(false);
    }
  });

  it('eases the wind and downward pull back to the authored values at rest', () => {
    expect(walkTailSpring(0.32, 0)).toEqual({ drag: 0.32, wind: 1, down: 0 });
    expect(walkTailSpring(0.32, 1).drag).toBeCloseTo(0.72);
    expect(walkTailSpring(0.32, 1).wind).toBeLessThan(0.2);
    expect(walkTailSpring(0.32, 0.5).down).toBeCloseTo(0.14);
    expect(walkTailSpring(0.9, 1).drag).toBe(0.9);
  });
});

it('recognizes generically named joints through the tail mesh, without touching hair or weak weights', () => {
  const scene = new Object3D();
  const tail = new Bone(); tail.name = 'Bone.001';
  const hair = new Bone(); hair.name = 'Strand.001';
  const root = new Bone(); root.name = 'hips';
  const createSkin = (name: string, influence: number) => {
    const geo = new BufferGeometry();
    geo.setAttribute('skinIndex', new Uint16BufferAttribute([influence, 2, 1, 0], 4));
    geo.setAttribute('skinWeight', new Float32BufferAttribute([0.96, 0.04, 0, 0], 4));
    const mesh = new SkinnedMesh(geo);
    mesh.name = name;
    mesh.bind(new Skeleton([tail, hair, root]));
    scene.add(mesh);
  };
  createSkin('Tail base', 0);
  createSkin('Hair Tails', 1);
  expect(isWalkTail(tail)).toBe(false);
  expect([...tailSkinBones(scene)]).toEqual([tail]);
});
