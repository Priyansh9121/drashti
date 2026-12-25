import type { Appearance } from './appearances';
import { combinationManifest, type DraftArrangement } from '../combinations/combination-manifest';
import { contrastRatio } from '../../words/contrast';

/**
 * Existing user-made colours in native arrangement roles; no curated catalogue or core is changed. A tool, a group and a
 * clear have no colour of their own, as in the 55: their roles stay cleared (earlier-colours.ts resetVars).
 */
export function ownCombinationVars(
  appearance: Appearance,
  arrangement: DraftArrangement,
): Readonly<Record<string, string>> {
  const manifest = combinationManifest(arrangement);
  const c = appearance.colours;
  const d = appearance.decoration;
  const vars: Record<string, string> = {};
  const textOn = (fill: string) =>
    contrastRatio('#000000', fill) > contrastRatio('#ffffff', fill) ? '#000000' : '#ffffff';
  const setZone = (
    name: string,
    surface: string,
    band: string,
    text: string,
    muted: string,
    edge: string,
    line: string,
  ) => {
    for (const [key, value] of Object.entries({ surface, band, text, muted, 'on-band': text, edge, line }))
      vars[`--zone-${name}-${key}`] = value;
  };
  setZone(
    'top',
    d.header,
    d.header,
    d['on-header'],
    d['on-header-muted'],
    d['header-field'],
    d['header-field'],
  );
  for (const name of ['left', 'middle', 'right', 'bar', 'side', 'desk'] as const) {
    const zone = appearance.zones[name === 'side' || name === 'desk' ? 'right' : name];
    setZone(name, zone.panel, zone['panel-3'], c.fg, c.muted, zone.field, zone.line);
    vars[`--zone-${name}-on-band`] = d.heading;
  }
  Object.assign(vars, {
    '--zone-left-selected': appearance.zones.left['panel-3'],
    '--zone-left-selected-edge': d.second,
    '--zone-middle-card': appearance.zones.middle.panel,
    '--zone-middle-on-card': c.fg,
    '--zone-right-live-edge': c['live-edge'],
    '--zone-right-next-text': c['next-fg'],
    '--zone-right-live-label': c.live,
    '--zone-right-on-live-label': textOn(c.live),
    '--zone-right-next-edge': c['next-fg'],
    '--zone-right-on-next-label': appearance.zones.right.panel,
    // The original Black-out paint and its black/white words remain semantic constants.
    '--zone-bar-blackout': '#000000',
    '--zone-bar-on-blackout': '#ffffff',
    '--zone-desk-meter': c.success,
    '--zone-desk-meter-hot': c.warning,
    '--frame-live-on-card': c['live-edge'],
    '--frame-next-on-card': c.next,
    '--wallpaper-edge': c.field,
    '--wallpaper-toggle-fill': c.accent,
    '--wallpaper-on-toggle': textOn(c.accent),
    '--wallpaper-chosen-edge': c.accent,
    '--wallpaper-on-chosen': textOn(c.accent),
    '--zone-middle-row-alt': appearance.zones.middle['panel-3'],
    '--zone-middle-live-row': c['live-edge'],
    '--zone-middle-next-row': c.next,
  });
  const value = (role: string): string => {
    const paint = vars[role];
    if (!paint) throw new Error(`The native custom role ${role} is missing.`);
    return paint;
  };
  // The stripes only Night draws, in the second colour.
  for (const role of manifest.roles) if (role.endsWith('-stripe')) vars[role] = d.second;
  const painted = manifest.roles.filter((role) => !/^--(?:tool|group|clear)-/u.test(role));
  return Object.freeze(Object.fromEntries(painted.map((role) => [role, value(role)])));
}
