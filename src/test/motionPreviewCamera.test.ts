// @vitest-environment jsdom
import { PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { expect, it, vi } from 'vitest';
import { createMotionPreviewCamera } from '../components/avatar/motionPreviewCamera';
import { frameFullBody } from '../services/avatarViewState';

it('orbits both axes, pans, zooms and restores the original full body at any aspect ratio', () => {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  Object.defineProperties(canvas, {
    clientWidth: { value: 800 },
    clientHeight: { value: 600 },
    setPointerCapture: { value: vi.fn() },
    releasePointerCapture: { value: vi.fn() },
  });
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600));
  const camera = new PerspectiveCamera(32, 800 / 600, 0.1, 20);
  camera.position.set(0, 1, 3);
  const controls = new OrbitControls(camera, canvas);
  const changed = vi.fn();
  const preview = createMotionPreviewCamera(controls, changed);
  const baseline = frameFullBody(1.7, 32, 800 / 600);
  preview.frame(baseline);
  const initialPosition = camera.position.clone();
  const initialTarget = controls.target.clone();
  const initialDistance = controls.getDistance();

  const drag = (button: number, x: number, y: number, shiftKey = false) => {
    const event = (type: string, clientX: number, clientY: number) => {
      const e = new MouseEvent(type, { bubbles: true, button, clientX, clientY, shiftKey });
      Object.defineProperties(e, { pointerType: { value: 'mouse' }, pointerId: { value: 1 } });
      return e;
    };
    canvas.dispatchEvent(event('pointerdown', 200, 200));
    document.dispatchEvent(event('pointermove', x, y));
    document.dispatchEvent(event('pointerup', x, y));
  };
  drag(2, 300, 280);
  expect(controls.getAzimuthalAngle()).not.toBeCloseTo(-35 * Math.PI / 180);
  expect(controls.getPolarAngle()).not.toBeCloseTo(Math.PI / 2);
  const afterRotate = controls.target.clone();
  drag(0, 270, 250);
  expect(controls.target.distanceTo(afterRotate)).toBeGreaterThan(0.01);
  const afterPan = controls.target.clone();
  drag(2, 250, 280, true);
  expect(controls.target.distanceTo(afterPan)).toBeGreaterThan(0.01);
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, clientX: 400, clientY: 300, cancelable: true }));
  expect(controls.getDistance()).toBeLessThan(initialDistance);
  preview.setZoom(800);
  expect(controls.getDistance()).toBeCloseTo(initialDistance / 4);
  // Zooming preserves the independently chosen target.
  expect(controls.target.distanceTo(initialTarget)).toBeGreaterThan(0.01);
  expect(changed.mock.lastCall?.[0].zoom).toBe(400);
  preview.reset();
  expect(camera.position.distanceTo(initialPosition)).toBeLessThan(1e-6);
  expect(controls.target.distanceTo(initialTarget)).toBeLessThan(1e-6);
  expect(changed.mock.lastCall?.[0]).toEqual({ turn: 35, zoom: 100 });

  preview.setZoom(165);
  preview.setTurn(-120);
  preview.frame(frameFullBody(1.7, 32, 0.6), true);
  expect(changed.mock.lastCall?.[0]).toEqual({ turn: -120, zoom: 165 });
  preview.reset();
  expect(changed.mock.lastCall?.[0]).toEqual({ turn: 35, zoom: 100 });
  preview.dispose();
  controls.dispose();
  canvas.remove();
});
