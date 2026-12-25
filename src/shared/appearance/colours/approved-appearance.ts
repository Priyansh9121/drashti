import { contrastRatio, over } from '../../words/contrast';
import { BLACK, WHITE, type Appearance, type Colours } from './appearances';
import { plainZones } from './zones';
import { APPROVED_COLOURS_30, type ApprovedColour30, quietAnywhere } from './approved-look';

/**
 * A field's edge: the first step from the colour's key towards its quiet words that is 3:1 on every ground, and on the
 * panels and the ground where the colour's own moving light is strongest (w1, wbg). The quiet words themselves were the
 * edge before, 6 to 10:1: a field shouted louder than the key beside it, which has no line at all (alpha.31).
 */
export function fieldEdge31(t: ApprovedColour30['t']): string {
  for (let step = 1; step < 50; step += 1) {
    const edge = over(t.mu, step / 50, t.s3);
    const holds = (grounds: readonly string[], least: number) =>
      grounds.every((ground) => contrastRatio(edge, ground) >= least);
    // A little over, so a field on a ground that shows through a little still holds 3:1.
    if (holds([t.s3, t.s2, t.s1, t.bg], 3.2) && holds([t.w1, t.wbg], 3)) return edge;
  }
  return t.mu;
}

export function approvedAppearance30(entry: ApprovedColour30): Appearance {
  const t = entry.t;
  const base = entry.dark ? BLACK : WHITE;
  const quiet = quietAnywhere(t);
  const edge = fieldEdge31(t);
  const colours: Colours = {
    ...base.colours,
    ink: t.bg,
    panel: t.s1,
    'panel-2': t.s2,
    'panel-3': t.s3,
    line: t.ln,
    'line-strong': edge,
    field: edge,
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
            // No longer than the others' words: the Appearance window has two lines' room for them.
            words: 'lights drift behind the panels and along the top bar',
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
    },
  };
}

export const APPROVED_APPEARANCES_30 = APPROVED_COLOURS_30.map(approvedAppearance30);
