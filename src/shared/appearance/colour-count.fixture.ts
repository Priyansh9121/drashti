/**
 * The colours the owner has: how many, and their groups in the window's order. Every test that counts them reads these, so
 * that a colour that goes missing is seen by all of them, and one that comes is told once. 55 in five until 25 Dec 2026.
 */
export const COLOUR_COUNT = 74;
export const COLOUR_GROUPS = [
  'Day and night',
  'Made for a purpose',
  'Ultra Pro Max',
  'Extreme master',
  'Master',
  'Shiny',
  'Simple',
] as const;
