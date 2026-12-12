/*
 * The colour combos' one detail each, for their small pictures in the Appearance window (alpha.28 UI pass, P6;
 * reports/ui29/audit/tools.md AP1: the 16 cards drew only the top bar's and Next's colours, so they looked alike).
 * The window draws each detail with styles/looks-combos.css; the picture draws the same thing small, from these
 * values, and src/renderer/src/appearance/combo-details.test.ts holds the two equal (the line's colour, the rule's
 * kind, and the detail).
 */

/** What makes a combo itself, beyond its colours (shared/appearance/combos.ts, "Its one detail"). */
export type ComboTouch =
  | 'double-rule'
  | 'dotted-rule'
  | 'pill-next'
  | 'round-corners'
  | 'square-corners'
  | 'chosen-frame'
  | 'chosen-underline'
  | 'bold-icons';

export interface ComboDetail {
  /** The line under the top bar (looks-combos.css's --k-line). */
  line: string;
  touch: ComboTouch;
}

/** White's eight, then Black's eight, twin for twin. */
export const COMBO_DETAILS: Readonly<Record<string, ComboDetail>> = {
  sinhasan: { line: '#c9a227', touch: 'double-rule' },
  mayur: { line: '#e07b1f', touch: 'pill-next' },
  galgota: { line: '#2c2f7a', touch: 'dotted-rule' },
  parijat: { line: '#e07a5f', touch: 'round-corners' },
  diya: { line: '#e8890c', touch: 'square-corners' },
  gulab: { line: '#d9799a', touch: 'chosen-frame' },
  jambu: { line: '#7fcfb0', touch: 'chosen-underline' },
  sindoor: { line: '#0b6e69', touch: 'bold-icons' },
  darbar: { line: '#e8d9a8', touch: 'double-rule' },
  neelkanth: { line: '#e07b1f', touch: 'pill-next' },
  genda: { line: '#9a9cf0', touch: 'dotted-rule' },
  'raat-rani': { line: '#e07a5f', touch: 'round-corners' },
  jyot: { line: '#e8890c', touch: 'square-corners' },
  gulkand: { line: '#d9799a', touch: 'chosen-frame' },
  jamun: { line: '#7fcfb0', touch: 'chosen-underline' },
  kumkum: { line: '#5fc0b8', touch: 'bold-icons' },
};
