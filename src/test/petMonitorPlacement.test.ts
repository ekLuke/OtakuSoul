import { describe, expect, it } from 'vitest';
import { PetBehavior } from '../components/companion/petBehavior';
import { primaryPetPosition } from '../components/companion/pet/petMonitorPlacement';
import { monitorPetWindowSize } from '../services/desktopPet';

describe('move the pet to the primary work area', () => {
  const size = { width: 300, height: 440 };

  it('ends above the taskbar, with room on the right', () => {
    const area = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(primaryPetPosition(area, size, 1, 1)).toEqual({ x: 1596, y: 600 });
  });

  it('converts source size into the destination scale, with a work area offset', () => {
    const area = { x: 80, y: 40, width: 2480, height: 1360 };
    expect(primaryPetPosition(area, size, 1, 1.5)).toEqual({ x: 2074, y: 740 });
    expect(primaryPetPosition(area, { width: 450, height: 660 }, 1.5, 1)).toEqual({ x: 2236, y: 960 });
  });

  it('uses the screen coordinates directly, not the former screen or cursor', () => {
    const area = { x: -1800, y: -1080, width: 1800, height: 1040 };
    expect(primaryPetPosition(area, size, 1, 1)).toEqual({ x: -324, y: -480 });
  });

  it('does not place the top-left outside a work area smaller than the figure', () => {
    const area = { x: 24, y: 72, width: 300, height: 440 };
    expect(primaryPetPosition(area, size, 1, 2)).toEqual({ x: 24, y: 72 });
  });

  it('cancels the old walk without raising a throw event or disabling later walks', () => {
    const pet = new PetBehavior(0, () => 0.5);
    expect(pet.come(100, 1)).toBe(true);
    expect(pet.coming).toBe(true);
    pet.relocated(600);
    expect(pet.coming).toBe(false);
    const { frame, cues } = pet.tick(700);
    expect(frame.mode).toBe('idle');
    expect(cues).not.toContainEqual({ kind: 'event', event: 'thrown' });
    expect(pet.come(800, -1)).toBe(true);
  });
});


it('scales against the work area without persisting an already scaled size', () => {
  expect(monitorPetWindowSize(440,{width:1920,height:1040},1,true)).toEqual({width:300,height:440});
  expect(monitorPetWindowSize(440,{width:3840,height:2080},2,true)).toEqual({width:300,height:440});
  expect(monitorPetWindowSize(440,{width:3840,height:2080},1,true)).toEqual({width:600,height:880});
  expect(monitorPetWindowSize(440,{width:3840,height:2080},1,false)).toEqual({width:300,height:440});
  expect(monitorPetWindowSize(900,{width:640,height:480},1,true).height).toBeLessThan(480);
});
