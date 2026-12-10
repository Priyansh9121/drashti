import type { ChoreographyId, LowerThirdTier } from './lower-third-choreographies';
import type { LowerThirdTemplate } from './lower-third-templates';
import type { LowerThirdLook } from './lower-thirds';

/** An alpha.28 template: a look of its own with a choreography of its tier (lower-third-choreographies.ts). */
export interface Alpha28Design {
  id: string;
  name: string;
  tier: LowerThirdTier;
  feel: LowerThirdTemplate['feel'];
  /** For the gallery's words: the side it comes from, and its kind of move. */
  direction: LowerThirdTemplate['direction'];
  kind: LowerThirdTemplate['kind'];
  animation: ChoreographyId;
  /** Its lines, placeholder words only; left out: a name and a role. */
  lines?: readonly [string, string, string];
  look: Partial<LowerThirdLook> & Required<Pick<LowerThirdLook, 'style' | 'band' | 'accent'>>;
}

/**
 * alpha.28's templates (the owner, 10 Dec 2026), after the 86 before them, in three tiers: Standard (animated, light on
 * any computer), Pro and Max. Original designs, placeholder words only. Each is offered only while it stays smooth on a
 * two-core computer without a graphics chip while streaming (Max: with one); the Performance check's lower-thirds-more
 * scenario plays each one's in and out (main/lower-thirds/perf-lower-thirds.ts), and one that is not smooth there is
 * left out by deleting it here (its choreography stays, so a lower third saved from it still draws as it was saved).
 */
export const ALPHA28_DESIGNS: readonly Alpha28Design[] = [
  // ---- Standard ----
  {
    id: 'hairline',
    name: 'Hairline',
    tier: 'standard',
    feel: 'elegant',
    direction: 'up',
    kind: 'reveal',
    animation: 'lt28-hairline',
    look: {
      style: 'words',
      band: '#0f172a',
      accent: '#f4c46b',
      text: '#ffffff',
      font: 'Montserrat',
      size: 5.5,
    },
  },
  {
    id: 'kicker-tab',
    name: 'Kicker tab',
    tier: 'standard',
    feel: 'bold',
    direction: 'left',
    kind: 'wipe',
    animation: 'lt28-kicker-tab',
    look: {
      style: 'accent',
      band: '#111827',
      bandOpacity: 0.92,
      accent: '#ef4444',
      text: '#ffffff',
      font: 'Oswald',
    },
  },
  {
    id: 'letterbox',
    name: 'Letterbox',
    tier: 'standard',
    feel: 'bold',
    direction: 'centre',
    kind: 'reveal',
    animation: 'lt28-letterbox',
    look: {
      style: 'box',
      band: '#0b1d33',
      bandOpacity: 0.92,
      accent: '#38bdf8',
      text: '#f8fafc',
      align: 'centre',
      font: 'Montserrat',
    },
  },
  {
    id: 'cross-bars',
    name: 'Cross bars',
    tier: 'standard',
    feel: 'quick',
    direction: 'left',
    kind: 'wipe',
    animation: 'lt28-cross-bars',
    look: {
      style: 'stacked',
      band: '#14213d',
      bandOpacity: 0.94,
      accent: '#fca311',
      text: '#ffffff',
      font: 'Oswald',
      size: 5.5,
    },
  },
  {
    id: 'side-rule',
    name: 'Side rule',
    tier: 'standard',
    feel: 'calm',
    direction: 'left',
    kind: 'slide',
    animation: 'lt28-side-rule',
    look: {
      style: 'accent',
      band: '#1f2937',
      bandOpacity: 0.9,
      accent: '#2dd4bf',
      text: '#f9fafb',
      font: 'Noto Sans',
      weight: 500,
    },
  },
  {
    id: 'soft-card',
    name: 'Soft card',
    tier: 'standard',
    feel: 'calm',
    direction: 'up',
    kind: 'slide',
    animation: 'lt28-soft-card',
    look: {
      style: 'glass',
      band: '#1e293b',
      bandOpacity: 0.85,
      accent: '#a5b4fc',
      text: '#ffffff',
      font: 'Mukta',
      motion: 'shine',
    },
  },
  {
    id: 'name-lands',
    name: 'Name lands',
    tier: 'standard',
    feel: 'quick',
    direction: 'centre',
    kind: 'pop',
    animation: 'lt28-name-lands',
    look: {
      style: 'underline',
      band: '#18181b',
      bandOpacity: 0.9,
      accent: '#facc15',
      text: '#ffffff',
      font: 'Montserrat',
      size: 6,
    },
  },
  {
    id: 'diya-calm',
    name: 'Diya calm',
    tier: 'standard',
    feel: 'calm',
    direction: 'up',
    kind: 'reveal',
    animation: 'lt28-diya-calm',
    lines: ['નમૂના નામ', 'નમૂના ભૂમિકા', ''],
    look: {
      style: 'box',
      band: '#5a1e05',
      bandOpacity: 0.92,
      accent: '#c2410c',
      text: '#fff7ed',
      font: 'Mukta',
      motion: 'glow',
    },
  },
];
