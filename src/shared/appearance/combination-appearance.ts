import { CORE_COMBINATIONS, CORE_DISPLAY_GROUP } from './combination-manifest';
import { EDITOR, type Appearance } from './appearances';
import type { DraftCombination } from './draft-combination-schema';
import { dangerWords, liveFill, nextWords } from './set-words';
import { ZONES, type ZoneColours, type Zones } from './zones';

const presented = new WeakMap<DraftCombination, Appearance>();

/**
 * Compatibility names use only the selected entry's supplied paints; curated role values are never fitted here, with
 * these exceptions (set-words.ts):
 * - Two words the set supplies only as fills: danger's (LIVE's red) and NEXT's tag (NEXT's orange). Each is taken toward
 *   black or white just far enough to read at 4.5:1 where it is drawn: danger's on the window's grounds (the left
 *   zone's, every dialog's and menu's), NEXT's tag on its row's wash. Danger's fill stays LIVE's red.
 * - LIVE's fill, which carries white words (a badge, a lit cover): deepened until they read at 4.5:1.
 */
/**
 * A catalogue's family in words, as the window's headings, its search and View › Appearance show it (D092). Most
 * catalogues name their families in words ("Deep night"); nine give some as slugs ("deep-night", "mono-accent"),
 * Night's for its ninety sets, which the window drew as they were. A slug's hyphens become spaces and its first letter
 * a capital, so it reads as the others do; a family already in words is kept as written. The catalogue's own bytes
 * (and their checker receipts) are unchanged.
 */
export const familyWords = (family: string): string =>
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(family)
    ? `${family.charAt(0).toUpperCase()}${family.slice(1).replaceAll('-', ' ')}`
    : family;

export function combinationAppearance(entry: DraftCombination): Appearance {
  const cached = presented.get(entry);
  if (cached) return cached;
  const role = (name: string): string => {
    const value = entry.tokens[name];
    if (typeof value !== 'string') throw new Error(`Missing supplied combination role ${name}.`);
    return value;
  };
  const zone = (name: string, key: string) => role(`--zone-${name}-${key}`);
  const surfaces = (name: string): ZoneColours =>
    Object.freeze({
      ink: zone(name, 'surface'),
      panel: zone(name, 'surface'),
      'panel-2': zone(name, 'surface'),
      'panel-3': zone(name, 'surface'),
      line: zone(name, 'line'),
      'line-strong': zone(name, 'edge'),
      field: zone(name, 'edge'),
    });
  const colours = Object.freeze({
    ...surfaces('left'),
    fg: zone('left', 'text'),
    muted: zone('left', 'muted'),
    faint: zone('left', 'muted'),
    accent: zone('left', 'selected-edge'),
    'primary-hi': zone('left', 'selected'),
    primary: zone('left', 'selected'),
    'primary-lo': zone('left', 'selected'),
    'on-primary': zone('left', 'text'),
    'primary-edge': zone('left', 'selected-edge'),
    live: liveFill(entry.tokens),
    'live-edge': zone('right', 'live-edge'),
    next: zone('right', 'next-text'),
    'next-fg': nextWords(entry.tokens),
    'next-wash': zone('left', 'surface'),
    warning: zone('desk', 'meter-hot'),
    'warning-bg': zone('left', 'surface'),
    'warning-fg': zone('left', 'text'),
    success: zone('desk', 'meter'),
    'success-bg': zone('left', 'surface'),
    'success-fg': zone('left', 'text'),
    danger: dangerWords(entry.tokens, entry.base, 'left'),
    'danger-strong': zone('right', 'live-label'),
    'danger-bg': zone('left', 'surface'),
    'danger-fg': zone('left', 'text'),
    onair: role('--tool-audio-list'),
    rec: zone('right', 'live-label'),
    ...EDITOR,
  });
  const decoration = Object.freeze({
    header: zone('top', 'surface'),
    'on-header': zone('top', 'text'),
    'on-header-muted': zone('top', 'muted'),
    'header-ring': zone('top', 'edge'),
    'header-field': zone('top', 'edge'),
    second: zone('left', 'selected-edge'),
    heading: zone('left', 'on-band'),
    'header-2': zone('top', 'surface'),
    strip: zone('left', 'band'),
    'strip-2': zone('left', 'band'),
    layer: zone('bar', 'surface'),
    'layer-edge': zone('bar', 'edge'),
    band: Object.freeze([]),
  });
  const appearance: Appearance = Object.freeze({
    id: entry.id,
    name: entry.name,
    base: entry.base,
    family: familyWords(entry.family),
    combination: Object.freeze({ arrangement: entry.arrangement, tokens: entry.tokens }),
    ...(CORE_COMBINATIONS.some((core) => core.id === entry.id) ? { displayGroup: CORE_DISPLAY_GROUP } : {}),
    colours,
    decoration,
    zones: Object.freeze(Object.fromEntries(ZONES.map((name) => [name, surfaces(name)]))) as Zones,
  });
  presented.set(entry, appearance);
  return appearance;
}
