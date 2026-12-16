import type { CSSProperties } from 'react';
import {
  clearTokenName,
  colourVar,
  groupTokenName,
  toolTokenName,
  type BuiltInGroupColourSlug,
  type ClearColourId,
  type CombinationToolId,
} from '../../../shared/appearance/combination-contract';
import { contrastRatio, deltaE00, over } from '../../../shared/contrast';
import { oklchToHex } from '../../../shared/appearance/oklch';
import type { PlaylistItemInfo } from '../../../shared/playlists';

/** Component references only. The inherited combination supplies every colour. */
export function toolIdentityStyle(id: CombinationToolId): CSSProperties {
  return {
    '--identity-chip': colourVar(toolTokenName(id, 'chrome')),
    '--identity-glyph': colourVar(toolTokenName(id, 'on-chrome')),
    '--identity-live': colourVar(toolTokenName(id, 'live')),
  } as CSSProperties;
}

export function clearIdentityProps(id: ClearColourId) {
  return {
    'data-clear-identity': id,
    style: { '--identity-clear-edge': colourVar(clearTokenName(id)) } as CSSProperties,
  };
}

export type PlaylistIdentity = CombinationToolId | 'background';

/** The existing kind remains the secondary identifier; headers and empty slots have no tool. */
export function playlistIdentity(item: PlaylistItemInfo): PlaylistIdentity | null {
  switch (item.kind) {
    case 'media':
      return item.media === 'audio' ? 'audio' : item.media === 'video' ? 'video-inputs' : 'background';
    case 'input':
      return 'video-inputs';
    case 'shastra':
      return 'stage';
    case 'presentation':
      return 'messages';
    case 'header':
    case 'placeholder':
      return null;
  }
}

/** Pictures and Background share Video inputs' green identity, as the clear contract specifies. */
export const playlistIdentityColour = (id: PlaylistIdentity): string =>
  colourVar(toolTokenName(id === 'background' ? 'video-inputs' : id, 'list'));

/** Familiar group names select approved roles. Unknown names keep their words with a neutral bar. */
export function groupIdentity(name: string): BuiltInGroupColourSlug {
  const n = name
    .trim()
    .toLowerCase()
    .replace(/[\d\s.:#-]+$/u, '');
  const starts = (...names: string[]) => names.some((name) => n.startsWith(name));
  if (starts('pre-chorus', 'prechorus', 'pre chorus')) return 'pre-chorus';
  if (starts('verse', 'stanza', 'pad')) return 'verse';
  if (starts('chorus', 'refrain', 'tek', 'ટેક', 'टेक')) return 'chorus';
  if (starts('bridge')) return 'bridge';
  if (starts('tag', 'coda')) return 'tag';
  if (starts('intro', 'outro', 'ending')) return 'intro-ending';
  if (starts('background', 'wallpaper')) return 'background';
  return 'blank';
}

export function groupIdentityStyle(name: string, saved: string | null): CSSProperties {
  const slug = groupIdentity(name);
  return {
    '--identity-group-stage': colourVar(groupTokenName(slug, 'stage')),
    '--identity-group-card': colourVar(groupTokenName(slug, 'card')),
    ...(saved === null ? {} : { '--identity-group-saved': saved }),
  } as CSSProperties;
}

const displayed = new Map<string, string>();

/** Computed backgrounds can retain color-mix's sRGB/Oklab syntax instead of rgb(). */
export function surfaceColour(css: string): { colour: string; alpha: number } | null {
  const srgb = css.startsWith('color(srgb ');
  const lab = css.startsWith('oklab(');
  const lch = css.startsWith('oklch(');
  const rgb = /^rgba?\(/u.test(css);
  if (!srgb && !lab && !lch && !rgb) return null;
  const parts = css.match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?%?/giu) ?? [];
  const values = parts.map((part) => parseFloat(part));
  const [a, b, c] = values;
  if (a === undefined || b === undefined || c === undefined) return null;
  const alpha = parts[3]?.endsWith('%') ? (values[3] ?? 100) / 100 : (values[3] ?? 1);
  if (lab || lch) {
    const lightness = parts[0]?.endsWith('%') ? a / 100 : a;
    const first = parts[1]?.endsWith('%') ? b * 0.004 : b;
    const second = lab && parts[2]?.endsWith('%') ? c * 0.004 : c;
    return {
      colour: oklchToHex({
        l: lightness,
        c: lab ? Math.hypot(first, second) : first,
        h: lab ? (Math.atan2(second, first) * 180) / Math.PI : second,
      }),
      alpha,
    };
  }
  const channels = values.slice(0, 3).map((value, index) => {
    const scale = srgb ? 255 : parts[index]?.endsWith('%') ? 2.55 : 1;
    return Math.round(Math.max(0, Math.min(255, value * scale)))
      .toString(16)
      .padStart(2, '0');
  });
  return { colour: `#${channels.join('')}`, alpha };
}

/**
 * A stored colour wins whenever it passes. Otherwise choose its nearest measured black/white shade (CIEDE2000),
 * for this adjacent surface only. Stored data is never written; the WCAG floor is unrounded. Cache repeated bars.
 */
export function displayGroupColour(saved: string, surface: string): string {
  const key = `${saved}/${surface}`;
  const had = displayed.get(key);
  if (had !== undefined) return had;
  const colour =
    saved.length === 9
      ? over(/^#[\da-f]{6}/iu.exec(saved)?.[0] ?? saved, parseInt(saved.slice(7), 16) / 255, surface)
      : saved;
  if (contrastRatio(colour, surface) >= 3) return colour;
  let best = colour;
  let distance = Infinity;
  for (const end of ['#000000', '#ffffff']) {
    for (let step = 1; step <= 255; step++) {
      const candidate = over(end, step / 255, colour);
      if (contrastRatio(candidate, surface) < 3) continue;
      const apart = deltaE00(colour, candidate);
      if (apart < distance) {
        best = candidate;
        distance = apart;
      }
      break;
    }
  }
  displayed.set(key, best);
  return best;
}
