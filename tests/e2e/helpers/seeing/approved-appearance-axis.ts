import { APPROVED_APPEARANCES_30 } from '../../../../src/shared/appearance/colours/approved-appearance';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';

/** The owner's final runtime axes. Legacy catalogue/provider proofs remain in unit tests. */
export const ACTIVE_APPEARANCES = APPROVED_APPEARANCES_30;
export const ACTIVE_ARRANGEMENTS = ['console'] as const;
export const ACTIVE_LAYOUTS = ['saral'] as const;
export const ACTIVE_PAINTS = APPROVED_COLOURS_30;
export function activeAppearance(id: string) {
  const entry = ACTIVE_APPEARANCES.find((appearance) => appearance.id === id);
  if (!entry) throw new Error(`Unknown approved appearance ${id}`);
  return entry;
}
export function activePaint(id: string) {
  const entry = ACTIVE_PAINTS.find((paint) => paint.id === id);
  if (!entry) throw new Error(`Unknown approved paint ${id}`);
  return entry.t;
}
function defaultFor(base: 'dark' | 'light') {
  const entry = ACTIVE_APPEARANCES.find((appearance) => appearance.base === base);
  if (!entry) throw new Error(`No approved ${base} appearance`);
  return entry;
}
export const DEFAULT_DARK = defaultFor('dark');
export const DEFAULT_LIGHT = defaultFor('light');

/** Semantic paints of the approved design, for retained probes formerly named by catalogue role. */
export function expectedRolePaint(id: string, role: string): string {
  const a = activeAppearance(id);
  const t = activePaint(id);
  const signal: Record<string, string> = {
    '--clear-slide-edge': a.colours.field,
    '--clear-background-edge': a.colours.field,
    '--wallpaper-toggle-fill': a.colours.live,
    '--wallpaper-on-toggle': '#ffffff',
  };
  if (signal[role]) return signal[role];
  const parsed = /^--zone-(left|middle|right|bar|top|desk|side)-(.+)$/u.exec(role);
  if (!parsed) throw new Error(`Unmapped approved paint ${role}`);
  const header = parsed[1] === 'top';
  const paints: Record<string, string> = {
    surface: header ? t.hd : a.colours.panel,
    text: header ? t.hdt : a.colours.fg,
    muted: header ? t.hdt : a.colours.muted,
    'on-band': header ? t.hdt : a.decoration.heading,
    band: a.decoration.strip,
    line: a.colours.line,
    edge: a.colours.field,
    'live-edge': a.colours['live-edge'],
    'live-label': a.colours.live,
    'on-live-label': '#ffffff',
  };
  const paint = paints[parsed[2] ?? ''];
  if (paint === undefined) throw new Error(`Unmapped approved paint ${role}`);
  return paint;
}
