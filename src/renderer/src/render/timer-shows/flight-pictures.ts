import { art } from './art';
import { picture } from './kit';
import bankHigh from './pictures/flight/bank-high.webp';
import bankLow from './pictures/flight/bank-low.webp';
import ground from './pictures/flight/ground.webp';
import heapHigh from './pictures/flight/heap-high.webp';
import heapLow from './pictures/flight/heap-low.webp';
import one from './pictures/flight/one.webp';
import range from './pictures/flight/range.webp';
import three from './pictures/flight/three.webp';
import tornHigh from './pictures/flight/torn-high.webp';
import tornLow from './pictures/flight/torn-low.webp';
import two from './pictures/flight/two.webp';

/**
 * The flight's pictures (alpha.31), our own: the valley's floor from above, its river left open; the mountains at its
 * sides and the range at its end; and clouds in white light, from above and from below.
 */
export const ART = art('flight', {
  bankHigh,
  bankLow,
  ground,
  heapHigh,
  heapLow,
  one,
  range,
  three,
  tornHigh,
  tornLow,
  two,
});

/** The colours of a light: what it adds where all of it falls, and what is in the shade. */
export type Light = readonly [string, string];
/** What was drawn on a sheet in white light, now in this one. */
export function tinted(on: CanvasRenderingContext2D, from: CanvasImageSource, [lights, shades]: Light): void {
  const { width: w, height: h } = on.canvas;
  on.globalCompositeOperation = 'multiply';
  on.fillStyle = lights;
  on.fillRect(0, 0, w, h);
  on.globalCompositeOperation = 'lighter';
  on.fillStyle = shades;
  on.fillRect(0, 0, w, h);
  on.globalCompositeOperation = 'destination-in';
  on.drawImage(from, 0, 0, w, h);
  on.globalCompositeOperation = 'source-over';
}
/** A cloud in the light of an hour: made once. */
export const lit = (name: keyof typeof ART, light: Light): HTMLCanvasElement => {
  const from = ART[name];
  return picture(
    `flight ${name} ${light.join()} ${String(from.width)}`,
    from.width,
    from.height,
    (on, w, h) => {
      on.drawImage(from, 0, 0, w, h);
      tinted(on, from, light);
    },
  );
};
