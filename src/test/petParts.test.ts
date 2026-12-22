import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { meshNames } from '../components/avatar/avatarStage';
import { toggledPart } from '../services/desktopPet';

describe('pet parts', () => {
  it('lists each named mesh once, in scene order', () => {
    const root = new THREE.Group();
    const make = (name: string) => Object.assign(new THREE.Mesh(), { name });
    const hat = make('Hat');
    const body = make('Body');
    root.add(body, make('Hair'), make('Body'), make(''));
    body.add(hat);
    expect(meshNames(root)).toEqual(['Body', 'Hat', 'Hair']);
  });

  it('offers the wardrobe only meshes the model itself can display', () => {
    const root = new THREE.Group();
    const hidden = Object.assign(new THREE.Group(), { visible: false });
    hidden.add(Object.assign(new THREE.Mesh(), { name: 'Hidden with parent' }));
    root.add(hidden, Object.assign(new THREE.Mesh(), { name: 'Available garment' }));
    root.add(Object.assign(new THREE.Mesh(), { name: 'Hidden at source', visible: false }));
    expect(meshNames(root, true)).toEqual(['Available garment']);
    expect(meshNames(root)).toEqual(['Hidden with parent', 'Available garment', 'Hidden at source']);
  });

  it('toggles a name in the hidden list', () => {
    expect(toggledPart([], 'Hat')).toEqual(['Hat']);
    expect(toggledPart(['Hat', 'Bag'], 'Hat')).toEqual(['Bag']);
  });
});
