import { MOUSE, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { VrmViewState } from '../../services/avatarViewState';

export const PREVIEW_DEFAULT_TURN = 35;
export const PREVIEW_MIN_ZOOM = 60;
export const PREVIEW_MAX_ZOOM = 400;

export interface MotionPreviewView { turn: number; zoom: number }

/** A full-body camera for the animation lab only. No desktop or chat camera storage. */
export function createMotionPreviewCamera(controls: OrbitControls, onChange: (view: MotionPreviewView) => void) {
  const offset = new Vector3();
  const baseTarget = new Vector3();
  const previousTarget = new Vector3();
  const up = new Vector3(0, 1, 0);
  let baseDistance = 0;
  let previous: MotionPreviewView | undefined;
  controls.enabled = true;
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI;
  controls.screenSpacePanning = true;
  controls.mouseButtons.LEFT = MOUSE.PAN;
  controls.mouseButtons.RIGHT = MOUSE.ROTATE;
  controls.zoomToCursor = true;
  controls.cursorStyle = 'grab';

  const notify = () => {
    if (!baseDistance) return;
    const turn = Math.round(-controls.getAzimuthalAngle() * 180 / Math.PI);
    const zoom = Math.min(PREVIEW_MAX_ZOOM, Math.max(PREVIEW_MIN_ZOOM,
      Math.round(baseDistance / controls.getDistance() * 100)));
    if (previous?.turn !== turn || previous.zoom !== zoom) {
      previous = { turn, zoom };
      onChange(previous);
    }
  };

  const setZoom = (percent: number) => {
    if (!baseDistance || !Number.isFinite(percent)) return;
    const zoom = Math.min(PREVIEW_MAX_ZOOM, Math.max(PREVIEW_MIN_ZOOM, percent));
    offset.subVectors(controls.object.position, controls.target).setLength(baseDistance * 100 / zoom);
    controls.object.position.copy(controls.target).add(offset);
    controls.update();
    notify();
  };

  const setTurn = (degrees: number) => {
    if (!baseDistance || !Number.isFinite(degrees)) return;
    const yaw = controls.getAzimuthalAngle();
    const targetYaw = -degrees * Math.PI / 180;
    offset.subVectors(controls.object.position, controls.target).applyAxisAngle(up, targetYaw - yaw);
    controls.object.position.copy(controls.target).add(offset);
    controls.update();
    notify();
  };

  const reset = () => {
    if (!baseDistance) return;
    controls.target.copy(baseTarget);
    controls.object.position.copy(baseTarget).add(offset.set(0, 0, baseDistance)
      .applyAxisAngle(up, -PREVIEW_DEFAULT_TURN * Math.PI / 180));
    controls.update();
    notify();
  };

  const frame = (view: VrmViewState, keepView = false) => {
    const nextTarget = new Vector3().fromArray(view.target);
    const nextDistance = new Vector3().fromArray(view.camera).distanceTo(nextTarget);
    const hadView = baseDistance > 0;
    previousTarget.copy(baseTarget);
    offset.subVectors(controls.object.position, controls.target);
    const ratio = hadView ? nextDistance / baseDistance : 1;
    baseTarget.copy(nextTarget);
    baseDistance = nextDistance;
    controls.minDistance = baseDistance * 100 / PREVIEW_MAX_ZOOM;
    controls.maxDistance = baseDistance * 100 / PREVIEW_MIN_ZOOM;
    controls.cursor.copy(baseTarget);
    controls.maxTargetRadius = Math.max(0.5, baseTarget.y * 2);
    if (hadView && keepView) {
      controls.target.add(baseTarget).sub(previousTarget);
      controls.object.position.copy(controls.target).add(offset.multiplyScalar(ratio));
      controls.update();
      notify();
    } else reset();
  };
  controls.addEventListener('change', notify);
  return { frame, setZoom, setTurn, reset, dispose: () => controls.removeEventListener('change', notify) };
}
