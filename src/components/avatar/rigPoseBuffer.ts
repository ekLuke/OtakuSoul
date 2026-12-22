import type { Object3D } from 'three';

/** A mixer can skip writing constant tracks when its cached sample hasn't changed. Recover its
 * previous unmodified output before evaluating the next sample, rather than feeding it the
 * procedural overlay (grabs, recovery, breathing) from the last rendered frame. */
export class RigPoseBuffer {
  private readonly entries;
  constructor(root: Object3D, private readonly hips: Object3D | null) {
    const nodes: Object3D[] = [];
    for (const child of root.children) child.traverse((node) => nodes.push(node));
    this.entries = nodes.map((node) => ({
      node, position: node.position.clone(), rotation: node.quaternion.clone(), scale: node.scale.clone(),
      restPosition: node.position.clone(), restScale: node.scale.clone(),
    }));
  }
  restoreMixerPose() {
    for (const { node, position, rotation, scale } of this.entries) {
      node.position.copy(position); node.quaternion.copy(rotation); node.scale.copy(scale);
    }
  }
  captureMixerPose() {
    for (const { node, position, rotation, scale } of this.entries) {
      position.copy(node.position); rotation.copy(node.quaternion); scale.copy(node.scale);
    }
  }
  /** A grip may rotate bones and move the figure as a whole; it must not stretch joint offsets
   * or scale a limb. Hips may still translate for the landing and seated recovery. */
  preserveLimbLengths() {
    for (const { node, restPosition, restScale } of this.entries) {
      if (node !== this.hips) node.position.copy(restPosition);
      node.scale.copy(restScale);
    }
  }
}
