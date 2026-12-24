/*
 * The switches (alpha.31, the owner's 25 Dec film of toggles: "i want to flex all in drashti which i can"): how every
 * ordinary on/off switch in Drashti's own windows is drawn. Chosen in the Appearance window, kept with the appearance
 * on this computer, and said on <html data-switches> (draw.ts). It is paint alone: the switch itself, its words, its
 * keys and what it does are ui/Toggle.tsx's in every one. The show's controls, Black-out, LIVE and Pro / Simple are not
 * switches of this kind, and never change with it.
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

/** The playful ones, last in the list and named so there. */
export const CHILDREN_SWITCHES: readonly SwitchStyle[] = ['paper-crane', 'sleepy-ball'];

export const isSwitchStyle = (value: unknown): value is SwitchStyle =>
  (SWITCH_STYLES as readonly unknown[]).includes(value);

/** What is kept or said, read: one this Drashti does not know is Plain. */
export const switchStyleOf = (value: unknown): SwitchStyle => (isSwitchStyle(value) ? value : 'plain');

/** The colours made of glass and paper, whose switches are glass until another is chosen. */
export const GLASS_FAMILY = 'Day and night';

/** The switches of a colour while none is chosen: nothing changes for anybody unasked. */
export const switchesFor = (appearance: { readonly family?: string }): SwitchStyle =>
  appearance.family === GLASS_FAMILY ? 'glass' : 'plain';
