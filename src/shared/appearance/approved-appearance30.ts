import { contrastRatio } from '../contrast';
import { BLACK, WHITE, type Appearance, type Colours } from './appearances';
import { plainZones } from './zones';
import { APPROVED_COLOURS_30, type ApprovedColour30, quietAnywhere } from './approved-look30';

export function approvedAppearance30(entry: ApprovedColour30): Appearance {
  const t = entry.t;
  const base = entry.dark ? BLACK : WHITE;
  const quiet = quietAnywhere(t);
  const colours: Colours = {
    ...base.colours,
    ink: t.bg,
    panel: t.s1,
    'panel-2': t.s2,
    'panel-3': t.s3,
    line: t.ln,
    'line-strong': t.mu,
    field: t.mu,
    fg: t.tx,
    muted: quiet,
    faint: quiet,
    accent: t.ac,
    primary: t.acb,
    'primary-hi': t.ach,
    'primary-lo': t.acp,
    'on-primary': t.act,
    'primary-edge': t.fr,
    live: t.live,
    'live-edge': t.live,
    next: t.nx,
    // Also where the colour's own moving light is strongest (w1 and wbg: the panels and the ground as light as it makes them).
    'next-fg': [t.bg, t.s1, t.s2, t.s3, t.w1, t.wbg].every((surface) => contrastRatio(t.nxt, surface) >= 7)
      ? t.nxt
      : t.tx,
    'next-wash': t.s1,
    warning: t.ac,
    'warning-bg': t.s1,
    'warning-fg': t.tx,
    success: t.ac,
    'success-bg': t.s1,
    'success-fg': t.tx,
    danger: t.tx,
    'danger-strong': t.live,
    'danger-bg': t.s1,
    'danger-fg': t.tx,
    onair: t.ac,
    rec: t.live,
  };
  return {
    id: entry.id,
    name: entry.name,
    family: entry.group,
    ...(t.p4 !== 'transparent'
      ? {
          moving: {
            words:
              t.rm !== 'none'
                ? 'the light on polished stone or silk behind the panels is always changing, and a spark runs along the metal under the top bar'
                : 'five lights drift behind the panels, their colours always changing, and one runs along the metal under the top bar',
            kinds: ['light', 'blaze', 'sweep'],
          },
        }
      : t.p1 !== 'transparent'
        ? { moving: { words: 'soft light drifts slowly behind the panels', kinds: ['light', 'sweep'] } }
        : t.shn !== '0'
          ? { moving: { words: 'a soft light passes over the top bar', kinds: ['sweep'] } }
          : {}),
    base: entry.dark ? 'dark' : 'light',
    colours,
    zones: plainZones(colours),
    decoration: {
      header: t.hd,
      'on-header': t.hdt,
      'on-header-muted': t.hdt,
      'header-ring': contrastRatio(t.fr, t.hd) >= 3 ? t.fr : t.hdt,
      'header-field': t.fr,
      second: t.ac,
      heading: t.tx,
      'header-2': t.hd,
      strip: t.s1,
      'strip-2': t.s1,
      layer: t.s2,
      'layer-edge': t.fr,
      band: [],
    },
  };
}

export const APPROVED_APPEARANCES_30 = APPROVED_COLOURS_30.map(approvedAppearance30);
