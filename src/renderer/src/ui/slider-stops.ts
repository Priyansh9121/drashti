/** The places along a slider that have a name, by their value. */
export type Stops = Readonly<Record<number, string>>;

const PARTS: Stops = { 25: 'A quarter', 50: 'Half', 75: 'Three quarters' };
const MIDDLE: Stops = { 0: 'As it was' };
const NONE: Stops = {};

/** What a slider of nothing to all has, and one that goes to either side of nothing. */
export const usualStops = (min: number, max: number): Stops =>
  min < 0 && max > 0 ? MIDDLE : min <= 1 && max === 100 ? PARTS : NONE;

/** How near the hand comes to a stop before it is drawn there: this share of the whole range. */
const NEAR = 0.015;

/** The stop a hand at `value` is drawn to, or the value as it is. */
export function pulled(value: number, stops: Stops, min: number, max: number): number {
  const near = Object.keys(stops)
    .map(Number)
    .find((stop) => Math.abs(stop - value) <= (max - min) * NEAR);
  return near ?? value;
}
