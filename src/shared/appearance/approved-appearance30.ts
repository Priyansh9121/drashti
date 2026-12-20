import { BLACK, WHITE, type Appearance, type Colours } from './appearances';
import { plainZones } from './zones';
import { APPROVED_COLOURS_30, type ApprovedColour30 } from './approved-look30';

export function approvedAppearance30(entry: ApprovedColour30): Appearance {
  const t = entry.t;
  const base = entry.dark ? BLACK : WHITE;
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
    muted: t.mu,
    faint: t.mu,
    accent: t.ac,
    primary: t.acb,
    'primary-hi': t.ach,
    'primary-lo': t.acp,
    'on-primary': t.act,
    'primary-edge': t.fr,
    live: t.live,
    'live-edge': t.live,
    next: t.nx,
    'next-fg': t.nxt,
    'next-wash': t.s1,
    warning: t.ac,
    'warning-bg': t.s1,
    'warning-fg': t.tx,
    success: t.ac,
    'success-bg': t.s1,
    'success-fg': t.tx,
    danger: t.live,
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
    base: entry.dark ? 'dark' : 'light',
    colours,
    zones: plainZones(colours),
    decoration: {
      header: t.hd,
      'on-header': t.hdt,
      'on-header-muted': t.hdt,
      'header-ring': t.fr,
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
