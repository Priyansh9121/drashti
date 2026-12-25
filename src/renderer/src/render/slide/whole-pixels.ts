import type { Placement, Size } from '../../../../shared/screens/scaling';
import type { ScalingMode } from '../../../../shared/screens/screens';

/**
 * Leftover room this small, along one side of a fitted picture, is filled instead of shown (box pixels: 1% of that
 * side, at least 2): a stretch no one can see, where a black hairline, or a line half the picture's colour, showed.
 */
const FILL_WITHIN = 0.01;

/**
 * A screen's picture fitted to its window (alpha.27, ui-output12), on whole pixels. A 1920 x 1080 picture on a
 * 1366 x 768 screen is 1365.33 wide at 0.333 px in, and on a 1360 x 768 or 1680 x 1050 one starts half a pixel
 * down: the edge pixels came out half black, a thin line down the sides or along the top and bottom of a wallpaper,
 * a Black-out's picture or a white slide, and a 1–2 px black gap. Now a side within 1% of the window fills it exactly,
 * and any letterbox left is whole pixels on each side. Fill and Stretch are left as they are (Fill's edges are outside
 * the window; Stretch fills it).
 */
export function onWholePixels(p: Placement, content: Size, box: Size, mode: ScalingMode): Placement {
  if (mode !== 'fit' || p.scaleX <= 0 || p.scaleY <= 0) return p;
  const side = (length: number, scale: number, room: number): { scale: number; at: number } => {
    const drawn = length * scale;
    const left = room - drawn;
    if (Math.abs(left) <= Math.max(2, room * FILL_WITHIN)) return { scale: room / length, at: 0 };
    const whole = Math.round(drawn);
    return { scale: whole / length, at: Math.round((room - whole) / 2) };
  };
  const x = side(content.width, p.scaleX, box.width);
  const y = side(content.height, p.scaleY, box.height);
  return { scaleX: x.scale, scaleY: y.scale, x: x.at, y: y.at };
}
