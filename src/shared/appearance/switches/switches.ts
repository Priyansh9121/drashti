/*
 * The switches (alpha.31, the owner's 25 Dec film of toggles: "i want to flex all in drashti which i can"): how every
 * ordinary on/off switch in Drashti's own windows is drawn. Chosen in the Appearance window, kept with the appearance
 * on this computer, and said on <html data-switches> (draw.ts). It is paint alone: the switch itself, its words, its
 * keys and what it does are ui/buttons/Toggle.tsx's in every one. Pro / Simple is drawn so too (alpha.32, the owner). The
 * show's controls, Black-out and LIVE are not switches of this kind, and never change with it.
 */

export const SWITCH_STYLES = [
  'plain',
  'glass',
  'ink',
  'snow-globe',
  'mercury',
  'dot-lamps',
  'rolling-stone',
  'tide',
  'neon',
  'power-core',
  'daybreak',
  'paper-crane',
  'sleepy-ball',
] as const;
export type SwitchStyle = (typeof SWITCH_STYLES)[number];

/** Those with a picture of their own (renderer ui/switches/); Plain and Glass are styles alone. */
export type DrawnSwitch = Exclude<SwitchStyle, 'plain' | 'glass'>;

export const SWITCH_NAMES: Readonly<Record<SwitchStyle, string>> = {
  plain: 'Plain',
  glass: 'Glass',
  ink: 'Ink',
  'snow-globe': 'Snow globe',
  mercury: 'Mercury',
  'dot-lamps': 'Dot lamps',
  'rolling-stone': 'Rolling stone',
  tide: 'Tide',
  neon: 'Neon',
  'power-core': 'Power core',
  daybreak: 'Daybreak',
  'paper-crane': 'Paper crane',
  'sleepy-ball': 'Sleepy ball',
};

/**
 * None chosen: the switches are those of the colour shown, whichever it is. A word between the page and main alone: it is
 * never kept, and the setting leaves the file.
 */
export const AS_THE_COLOUR = 'colour';
export type ChosenSwitches = SwitchStyle | typeof AS_THE_COLOUR;

/** The playful ones, last in the list and named so there. */
export const CHILDREN_SWITCHES: readonly SwitchStyle[] = ['paper-crane', 'sleepy-ball'];

export const isSwitchStyle = (value: unknown): value is SwitchStyle =>
  (SWITCH_STYLES as readonly unknown[]).includes(value);

/** What is kept or said, read: one this Drashti does not know is Plain. */
export const switchStyleOf = (value: unknown): SwitchStyle => (isSwitchStyle(value) ? value : 'plain');

/**
 * The switches of a colour, by its paints (approved-colours30.json), while none is chosen: Glass where it is made of glass
 * (`mat`), and Plain in every other and in one's own. Nothing changes for anybody unasked.
 */
export const switchStyleFor = (paints: object | undefined): SwitchStyle =>
  paints !== undefined && 'mat' in paints && paints.mat === 'glass' ? 'glass' : 'plain';
