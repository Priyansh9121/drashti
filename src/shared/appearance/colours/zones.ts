/*
 * The window's zones (Session 44): the left column, the middle, the right column and the layer bar, each with surfaces,
 * dividers and controls' edges it may set over the window's own. rules.ts measures every zone with every rule. Every
 * appearance there is now draws its own surfaces in each (plainZones).
 */

export const ZONES = ['left', 'middle', 'right', 'bar'] as const;
export type Zone = (typeof ZONES)[number];

/** The zones, as people call them. */
export const ZONE_NAMES: Readonly<Record<Zone, string>> = {
  left: 'the left column',
  middle: 'the middle',
  right: 'the right column',
  bar: 'the layer bar',
};

/** What a zone sets over the window's own: its surfaces, its dividers and its controls' edges. */
export const ZONE_TOKENS = ['ink', 'panel', 'panel-2', 'panel-3', 'line', 'line-strong', 'field'] as const;
export type ZoneToken = (typeof ZONE_TOKENS)[number];
export type ZoneColours = Readonly<Record<ZoneToken, string>>;
export type Zones = Readonly<Record<Zone, ZoneColours>>;

/** Every zone the appearance's own surfaces (Black and White, and one a person makes). */
export function plainZones(colours: ZoneColours): Zones {
  const own: ZoneColours = Object.fromEntries(ZONE_TOKENS.map((t) => [t, colours[t]])) as ZoneColours;
  return { left: own, middle: own, right: own, bar: own };
}
