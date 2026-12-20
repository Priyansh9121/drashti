import { APPROVED_APPEARANCES_30 } from '../../src/shared/appearance/approved-appearance30';
import { APPROVED_COLOURS_30 } from '../../src/shared/appearance/approved-look30';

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
