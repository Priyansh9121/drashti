import type { Appearance } from './appearances';
import { combinationManifest, type DraftArrangement } from './combination-manifest';
import { contrastRatio } from '../contrast';
import { SHARED_GROUP_PALETTE, SHARED_TOOL_PALETTE, type SharedShadePair } from './shared-colour-palette';
import { TOOL_COLOUR_CONTEXTS } from './combination-contract';

/** Existing user-made colours in native arrangement roles; no curated catalogue or core is changed. */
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
    '--clear-all-edge': c.fg,
    '--clear-slide-edge': c['live-edge'],
  });
  const value = (role: string): string => {
    const paint = vars[role];
    if (!paint) throw new Error(`The native custom role ${role} is missing.`);
    return paint;
  };
  const shade = (role: string, pair: SharedShadePair): string => {
    const grounds = manifest.aaPairs
      .filter((item) => item.foreground === role)
      .map((item) => value(item.background));
    if (grounds.length === 0) throw new Error(`The custom role ${role} has no declared ground.`);
    const score = (paint: string) => Math.min(...grounds.map((ground) => contrastRatio(paint, ground)));
    return score(pair.deep) > score(pair.light) ? pair.deep : pair.light;
  };
  for (const [id, pair] of Object.entries(SHARED_TOOL_PALETTE)) {
    for (const context of TOOL_COLOUR_CONTEXTS) {
      const role = `--tool-${id}-${context}`;
      vars[role] = context === 'on-chrome' ? textOn(value(`--tool-${id}-chrome`)) : shade(role, pair);
    }
  }
  for (const [id, pair] of Object.entries(SHARED_GROUP_PALETTE))
    for (const context of ['stage', 'card']) {
      const role = `--group-${id}-${context}`;
      vars[role] = shade(role, pair);
    }
  for (const [id, pair] of Object.entries({
    background: SHARED_GROUP_PALETTE.background,
    audio: SHARED_TOOL_PALETTE.audio,
    messages: SHARED_TOOL_PALETTE.messages,
    'lower-thirds': SHARED_TOOL_PALETTE['lower-thirds'],
  })) {
    const role = `--clear-${id}-edge`;
    vars[role] = shade(role, pair);
  }
  const stripePairs = {
    '--zone-left-stripe': SHARED_TOOL_PALETTE.audio,
    '--zone-left-library-stripe': SHARED_TOOL_PALETTE.audio,
    '--zone-left-playlist-stripe': SHARED_TOOL_PALETTE.stage,
    '--zone-middle-stripe': SHARED_TOOL_PALETTE['picture-in-picture'],
    '--zone-right-stripe': SHARED_TOOL_PALETTE.chat,
    '--zone-desk-stripe': SHARED_TOOL_PALETTE.timers,
  };
  for (const [role, pair] of Object.entries(stripePairs))
    if (manifest.roles.includes(role)) vars[role] = shade(role, pair);
  return Object.freeze(Object.fromEntries(manifest.roles.map((role) => [role, value(role)])));
}
