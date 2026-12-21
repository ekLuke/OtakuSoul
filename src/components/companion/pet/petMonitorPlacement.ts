import type { Rect } from '../petPhysics';

const SIDE_MARGIN = 24;

/** Place the window on the destination work area in physical pixels, converting its size
 * from the current monitor's DPI. Large windows have their top-left kept visible. */
export function primaryPetPosition(
  area: Rect,
  outerSize: { width: number; height: number },
  currentScale: number,
  primaryScale: number,
): { x: number; y: number } {
  const ratio = primaryScale / currentScale;
  const width = Math.ceil(outerSize.width * ratio);
  const height = Math.ceil(outerSize.height * ratio);
  return {
    x: Math.max(area.x, area.x + area.width - width - Math.round(SIDE_MARGIN * primaryScale)),
    y: Math.max(area.y, area.y + area.height - height),
  };
}
