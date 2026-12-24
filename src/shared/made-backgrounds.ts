/*
 * The backgrounds Drashti paints itself (alpha.31, the owner's 22 textures; painted in renderer/src/backgrounds/): their
 * names, and the colours each comes in. A painted one is kept in the library as a picture like any other, under its name
 * and its colours' ("Felt, Deep blue"), which only this list gives: a window never names the file.
 */

export const COLOURS = {
  blue: 'Deep blue',
  evening: 'Evening',
  saffron: 'Saffron',
  red: 'Warm red',
  gold: 'Gold',
  charcoal: 'Charcoal',
  ivory: 'Ivory',
  /** The two that nature needs: grass, and the sky by day. */
  meadow: 'Meadow',
  day: 'Daylight',
} as const;
export type BackgroundColours = keyof typeof COLOURS;

export const BACKGROUNDS = {
  felt: 'Felt',
  fluted: 'Fluted glass',
  thermal: 'Warm and cool',
  water: 'Water ripples',
  graphite: 'Speckled graphite',
  hills: 'Misty hills',
  blueprint: 'Blueprint',
  halftone: 'Printed dots',
  grainy: 'Grainy light',
  grass: 'Grass',
  dithered: 'Fine squares',
  paper: 'Handmade paper',
  contour: 'Map lines',
  clouds: 'Clouds',
  mosaic: 'Mosaic',
  lens: 'Glass lens',
  stippled: 'Ink dots',
  squares: 'Square dots',
  blurred: 'Soft lights',
  silk: 'Shining silk',
  painting: 'Painting',
  letters: 'Letters',
} as const;
export type BackgroundKind = keyof typeof BACKGROUNDS;

export const BACKGROUND_KINDS = Object.keys(BACKGROUNDS) as [BackgroundKind, ...BackgroundKind[]];
export const COLOUR_KINDS = Object.keys(COLOURS) as [BackgroundColours, ...BackgroundColours[]];

/** The colours each is first shown in, so the window opens on 22 different pictures. */
const FIRST: Record<BackgroundKind, BackgroundColours> = {
  felt: 'red',
  fluted: 'charcoal',
  thermal: 'blue',
  water: 'blue',
  graphite: 'charcoal',
  hills: 'evening',
  blueprint: 'blue',
  halftone: 'saffron',
  grainy: 'red',
  grass: 'meadow',
  dithered: 'evening',
  paper: 'ivory',
  contour: 'ivory',
  clouds: 'day',
  mosaic: 'blue',
  lens: 'charcoal',
  stippled: 'evening',
  squares: 'gold',
  blurred: 'evening',
  silk: 'saffron',
  painting: 'day',
  letters: 'charcoal',
};

/** The colours a background comes in, the one it is first shown in at the front. */
export function coloursOf(kind: BackgroundKind): BackgroundColours[] {
  const first = FIRST[kind];
  const nature = kind === 'clouds' || kind === 'hills' ? (['day'] as const) : [];
  const all = [first, ...nature, 'blue', 'evening', 'saffron', 'red', 'gold', 'charcoal', 'ivory'] as const;
  return [...new Set<BackgroundColours>(all)];
}

/** Those that are made from a picture: one of their own, or one from the library. */
export const FROM_A_PICTURE: readonly BackgroundKind[] = [
  'halftone',
  'dithered',
  'mosaic',
  'blurred',
  'painting',
  'letters',
];

/** The largest one is painted, whatever the screen. */
export const MADE_MAX = { width: 3840, height: 2160 } as const;

/** What a window hands over to be kept: which it is (its name is made of these), and the painted picture, a JPEG. */
export interface MadeBackground {
  kind: BackgroundKind;
  colours: BackgroundColours;
  jpeg: Uint8Array;
}

export const madeBackgroundName = (kind: BackgroundKind, colours: BackgroundColours): string =>
  `${BACKGROUNDS[kind]}, ${COLOURS[colours]}`;
