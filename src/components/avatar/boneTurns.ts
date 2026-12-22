import * as THREE from 'three';
import type { V3 } from './ragdoll';

/**
 * Turning a rig's bones by turns given in the world, whatever way the rig's own axes point
 * (VRM 0.x and 1.0 alike). Used by the pet's hanging and getting up (`petHang.ts`).
 */

// Scratch values (single-threaded; no caller keeps them across a call).
const parentTurn = new THREE.Quaternion();
const axisTurn = new THREE.Quaternion();
const inParent = new THREE.Quaternion();
const aimTurn = new THREE.Quaternion();
const now = new THREE.Vector3();
const from = new THREE.Vector3();
const want = new THREE.Vector3();
const keepUpper = new THREE.Quaternion();
const keepLower = new THREE.Quaternion();
const limbRoot = new THREE.Vector3();
const limbMiddle = new THREE.Vector3();
const limbEnd = new THREE.Vector3();
const limbAxis = new THREE.Vector3();
const limbPole = new THREE.Vector3();
const upperAim = new THREE.Vector3();
const lowerAim = new THREE.Vector3();

/** Turns a bone by a turn given in the world. */
export function turnInWorld(node: THREE.Object3D, turn: THREE.Quaternion) {
  const parent = node.parent;
  if (parent) parent.getWorldQuaternion(parentTurn);
  else parentTurn.identity();
  // In the parent's space: parent⁻¹ · turn · parent, applied before the bone's own turn.
  inParent.copy(parentTurn).invert().multiply(turn).multiply(parentTurn);
  node.quaternion.premultiply(inParent);
  node.updateWorldMatrix(false, true);
}

/** Turns `node` so the way to `child` points along `direction` (world). */
export function aimBone(node: THREE.Object3D | null, child: THREE.Object3D | null, direction: V3) {
  if (!node || !child) return;
  child.getWorldPosition(now).sub(node.getWorldPosition(from));
  want.set(direction.x, direction.y, direction.z);
  if (now.lengthSq() < 1e-10 || want.lengthSq() < 1e-10) return;
  turnInWorld(node, aimTurn.setFromUnitVectors(now.normalize(), want.normalize()));
}

/** Turns a bone by `angle` about a world axis (without updating its world matrix). */
export function bendInWorld(node: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  const parent = node.parent;
  if (parent) parent.getWorldQuaternion(parentTurn);
  else parentTurn.identity();
  axisTurn.setFromAxisAngle(axis, angle);
  inParent.copy(parentTurn).invert().multiply(axisTurn).multiply(parentTurn);
  node.quaternion.premultiply(inParent);
}

/** Local axes of a normalized rest limb. A fixed hinge reference removes the otherwise
 * arbitrary axial twist when a segment changes direction, especially overhead or upside down. */
export interface LimbReachFrame {
  upper: THREE.Quaternion;
  lower: THREE.Quaternion;
}
const frameMatrix = new THREE.Matrix4();
const frameNormal = new THREE.Vector3();
const frameThird = new THREE.Vector3();
const planeNormal = new THREE.Vector3();
const frameDirection = new THREE.Vector3();
const targetFrame = new THREE.Quaternion();
function basisQuaternion(direction: THREE.Vector3, normal: THREE.Vector3, out: THREE.Quaternion) {
  frameDirection.copy(direction).normalize();
  frameNormal.copy(normal).addScaledVector(frameDirection, -normal.dot(frameDirection));
  if (frameNormal.lengthSq() < 1e-8) return false;
  frameNormal.normalize();
  frameThird.crossVectors(frameDirection, frameNormal);
  out.setFromRotationMatrix(frameMatrix.makeBasis(frameDirection, frameNormal, frameThird));
  return true;
}
export function measureLimbReachFrame(lower: THREE.Object3D | null, end: THREE.Object3D | null, bendDirection: THREE.Vector3): LimbReachFrame | null {
  if (!lower || !end || lower.position.lengthSq() < 1e-10 || end.position.lengthSq() < 1e-10) return null;
  const upper = new THREE.Quaternion();
  const fore = new THREE.Quaternion();
  if (!basisQuaternion(lower.position, planeNormal.crossVectors(lower.position, bendDirection), upper)
      || !basisQuaternion(end.position, planeNormal.crossVectors(end.position, bendDirection), fore)) return null;
  return { upper, lower: fore };
}
function alignFrame(node: THREE.Object3D, direction: THREE.Vector3, normal: THREE.Vector3, rest: THREE.Quaternion) {
  if (!basisQuaternion(direction, normal, targetFrame)) return false;
  if (node.parent) node.parent.getWorldQuaternion(parentTurn);
  else parentTurn.identity();
  node.quaternion.copy(parentTurn.invert()).multiply(targetFrame).multiply(inParent.copy(rest).invert()).normalize();
  node.updateWorldMatrix(false, true);
  return true;
}

/** Turns a limb (upper, lower, end) so its end hangs at `target`, mixed in by `weight`. */
export function reachLimb(
  upper: THREE.Object3D | null,
  lower: THREE.Object3D | null,
  end: THREE.Object3D | null,
  target: THREE.Vector3,
  weight: number,
  pole: THREE.Vector3,
  maxFlex: number,
  frame?: LimbReachFrame | null,
) {
  if (!upper || !lower || !end || weight <= 0.001) return;
  keepUpper.copy(upper.quaternion);
  keepLower.copy(lower.quaternion);
  upper.getWorldPosition(limbRoot);
  lower.getWorldPosition(limbMiddle);
  end.getWorldPosition(limbEnd);
  const a = limbRoot.distanceTo(limbMiddle);
  const b = limbMiddle.distanceTo(limbEnd);
  limbAxis.subVectors(target, limbRoot);
  const distance = limbAxis.length();
  if (a < 1e-6 || b < 1e-6 || distance < 1e-6) return;
  limbAxis.divideScalar(distance);
  const reachAt = (flex: number) => Math.sqrt(Math.max(0, a * a + b * b + 2 * a * b * Math.cos(flex)));
  const d = THREE.MathUtils.clamp(distance, reachAt(maxFlex), reachAt(0.06));
  const along = (a * a + d * d - b * b) / (2 * d);
  const out = Math.sqrt(Math.max(0, a * a - along * along));
  // Choose which side of the reach axis the joint bends towards, instead of keeping
  // a possibly reversed bend from the previous pose.
  limbPole.copy(pole).addScaledVector(limbAxis, -pole.dot(limbAxis));
  if (limbPole.lengthSq() < 1e-8) {
    limbPole.subVectors(limbMiddle, limbRoot);
    limbPole.addScaledVector(limbAxis, -limbPole.dot(limbAxis));
    if (limbPole.lengthSq() < 1e-8) {
      if (Math.abs(limbAxis.x) < 0.8) limbPole.set(1, 0, 0);
      else limbPole.set(0, 1, 0);
      limbPole.addScaledVector(limbAxis, -limbPole.dot(limbAxis));
    }
  }
  upperAim.copy(limbAxis).multiplyScalar(along).addScaledVector(limbPole.normalize(), out);
  lowerAim.copy(limbAxis).multiplyScalar(d).sub(upperAim);
  // Both bones share one anatomical hinge plane. Align their rest axes to this plane instead
  // of shortest-arc aiming from an arbitrary previous pose, which can roll an elbow/knee.
  planeNormal.crossVectors(upperAim, lowerAim).normalize();
  if (!frame || !alignFrame(upper, upperAim, planeNormal, frame.upper)) aimBone(upper, lower, upperAim);
  if (!frame || !alignFrame(lower, lowerAim, planeNormal, frame.lower)) aimBone(lower, end, lowerAim);
  upper.quaternion.copy(keepUpper.slerp(upper.quaternion, weight));
  lower.quaternion.copy(keepLower.slerp(lower.quaternion, weight));
  upper.updateWorldMatrix(false, true);
}
