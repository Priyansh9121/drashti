import type { TransitionReworkKind } from '../../../shared/transition-reworks-29';
export type WordEntryCurve =
  'smooth' | 'out-cubic' | 'in-out-cubic' | 'sine' | 'out-quint' | 'two-stage' | 'in-cubic';
export interface ReworkWordMetric {
  index: number;
  x: number;
  y: number;
  row: number;
  rows: number;
  lineX?: number;
}
export interface ReworkWordCue {
  start: number;
  end: number;
  curve: WordEntryCurve;
}
const roots: Record<TransitionReworkKind, readonly [number, number, WordEntryCurve]> = {
  'dip-white': [0.06, 0.46, 'out-cubic'],
  'dip-colour': [0.08, 0.44, 'smooth'],
  'soft-cut': [0.24, 0.5, 'in-out-cubic'],
  'overlap-fade': [0.04, 0.46, 'sine'],
  'slide-up': [0.06, 0.48, 'smooth'],
  'slide-down': [0.035, 0.46, 'out-quint'],
  'uncover-left': [0.07, 0.47, 'in-out-cubic'],
  'slide-settle': [0.13, 0.43, 'two-stage'],
  'diagonal-wipe': [0.12, 0.49, 'out-cubic'],
  'barn-doors-v': [0.1, 0.5, 'out-cubic'],
  'circle-corner': [0.1, 0.49, 'smooth'],
  'wipe-up': [0.04, 0.42, 'two-stage'],
  'glint-pass': [0.025, 0.44, 'sine'],
  'lamp-bloom': [0.055, 0.49, 'sine'],
  'zoom-through': [0.08, 0.5, 'in-cubic'],
  'step-back': [0.04, 0.49, 'out-cubic'],
  'lines-settle': [0.18, 0.5, 'smooth'],
  'words-drift': [0.045, 0.31, 'out-quint'],
};
const clamp = (value: number) => (Number.isNaN(value) ? 0 : Math.max(0, Math.min(1, value)));
const position = (value: number) => (Number.isFinite(value) ? clamp(value) : 0.5);
const smooth = (value: number) => {
  const p = clamp(value);
  return p * p * (3 - 2 * p);
};
const rounded = (value: number) => Number(value.toFixed(12));
function crossing(predicate: (progress: number) => boolean): number {
  let low = 0,
    high = 0.5;
  for (let index = 0; index < 32; index++) {
    const middle = (low + high) / 2;
    if (predicate(middle)) high = middle;
    else low = middle;
  }
  return high;
}
function inverseSmooth(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  let low = 0,
    high = 1;
  for (let i = 0; i < 28; i++) {
    const middle = (low + high) / 2;
    if (smooth(middle) >= value) high = middle;
    else low = middle;
  }
  return high;
}
export function reworkWordRootCue(kind: TransitionReworkKind): ReworkWordCue {
  const [start, end, curve] = roots[kind];
  return { start, end, curve };
}
/** Reviewed structures supply their own event order. Coordinates describe native boxes, never text transforms. */
export function reworkWordCue(kind: TransitionReworkKind, unit: ReworkWordMetric): ReworkWordCue {
  const x = position(unit.x),
    y = position(unit.y),
    lineX = unit.lineX === undefined ? x : position(unit.lineX);
  const row = unit.rows > 1 ? position(unit.row / (unit.rows - 1)) : 0;
  const cue = (start: number, end: number, curve: WordEntryCurve = roots[kind][2]): ReworkWordCue => ({
    start: rounded(Math.max(0, Math.min(0.49, start))),
    end: rounded(Math.min(0.5, end)),
    curve,
  });
  switch (kind) {
    case 'dip-white': {
      const fan = Math.min(2, Math.floor(y * 3));
      const start = ([0.06, 0.16, 0.25][fan] ?? 0.06) + 0.035 * x;
      return cue(start, start + ([0.11, 0.14, 0.19][fan] ?? 0.11));
    }
    case 'dip-colour': {
      const column = Math.round(x * 16),
        contour = (1 - y) * 0.8 + (((column * 17 + 11) % 23) / 22) * 0.2;
      return cue(0.08 + 0.2 * contour, 0.2 + 0.24 * contour);
    }
    case 'soft-cut': {
      const distances = [y, 1 - x, 1 - y, x],
        nearest = Math.min(...distances);
      if (nearest > 0.24) return cue(0.44, 0.5);
      const edge = distances.indexOf(nearest),
        along = [x, y, 1 - x, 1 - y][edge] ?? 0;
      const start = ([0.24, 0.3, 0.36, 0.42][edge] ?? 0.24) + 0.012 * along;
      return cue(start, Math.min(0.495, start + 0.1));
    }
    case 'overlap-fade': {
      const outside = Math.abs(2 * x - 1),
        start = 0.04 + 0.22 * (1 - outside) + 0.035 * (unit.row % 2) - 0.014 * (x > 0.5 ? 1 : 0);
      return cue(start, start + 0.12 + 0.025 * outside);
    }
    case 'slide-up': {
      const start = 0.06 + 0.22 * row;
      return cue(start, start + 0.12 + 0.08 * row);
    }
    case 'slide-down': {
      const band = Math.min(3, Math.floor(x * 4)),
        start = ([0.035, 0.2, 0.11, 0.29][band] ?? 0.035) + 0.02 * (band % 2 ? 1 - y : y);
      return cue(start, start + 0.12 + 0.01 * band);
    }
    case 'uncover-left': {
      const zipper = row * 0.55 + (unit.row % 2 ? 1 - lineX : lineX) * 0.45,
        start = 0.07 + 0.24 * zipper;
      return cue(start, start + 0.1 + 0.06 * (1 - row));
    }
    case 'slide-settle': {
      const radius = Math.abs(2 * x - 1),
        start = 0.13 + 0.11 * radius;
      return cue(start, start + 0.12 + 0.07 * radius);
    }
    case 'diagonal-wipe': {
      const targetX = 200 + 880 * x,
        t = (280 + 140 * y) / 540;
      const event = crossing((p) => {
        const front = -80 + 1400 * smooth(p * 2),
          bend = 130 * Number((Math.sin(Math.PI * p) ** 2).toFixed(5));
        return front - 3 * (1 - t) ** 2 * t * bend + 3 * (1 - t) * t * t * bend >= targetX;
      });
      return cue(Math.max(0, event - 0.035), Math.min(0.49, event + 0.085));
    }
    case 'barn-doors-v': {
      const hinge = (2 / Math.PI) * Math.asin(Math.abs(2 * x - 1));
      return cue(
        0.1 + 0.2 * hinge + (x > 0.5 ? 0.035 : 0) + 0.012 * row,
        0.18 + 0.29 * hinge + (x > 0.5 ? 0.01 : 0) + 0.012 * row,
      );
    }
    case 'circle-corner': {
      const px = 200 + 880 * x,
        py = 280 + 140 * y;
      const inside = (cx: number, cy: number, rx: number, ry: number) =>
        rx > 0 && ry > 0 && ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
      const event = crossing((p) => {
        const u = smooth(p * 2),
          r = 1600 * u,
          cut = 520 * (1 - u);
        return inside(640, 520 - 180 * u, r, r * 0.85) && !inside(960 + 640 * u, 180, cut, cut * 0.8);
      });
      return cue(Math.max(0, event - 0.015), Math.min(0.49, event + 0.12));
    }
    case 'wipe-up': {
      const col = Math.round(x * 4),
        jointRow = Math.round(y * 3),
        edges = Math.min(col + jointRow, 7 - col - jointRow),
        local = Math.hypot(x * 4 - col, y * 3 - jointRow) / Math.SQRT1_2;
      return cue(0.04 + 0.055 * edges + 0.025 * local, 0.18 + 0.06 * edges + 0.03 * local);
    }
    case 'glint-pass': {
      const facet = Math.min(8, Math.floor(x * 9)),
        local = 0.015 * Math.abs(y - (facet % 2 ? 1 : 0));
      return cue(0.025 + 0.035 * facet + local, 0.14 + 0.035 * facet + local);
    }
    case 'lamp-bloom': {
      const dx = 2 * x - 1,
        dy = 2 * y - 1;
      if (Math.hypot(dx, dy) < 0.25) return cue(0.34, 0.49);
      const angle = ((Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2),
        start = 0.055 + 0.29 * angle;
      return cue(start, start + 0.1 + 0.02 * (1 - Math.min(1, Math.hypot(dx, dy))));
    }
    case 'zoom-through': {
      const ring = Math.min(2, Math.floor((1 - Math.max(Math.abs(2 * x - 1), Math.abs(2 * y - 1))) * 3)),
        lead = 0.01 * x;
      return cue(([0.08, 0.19, 0.32][ring] ?? 0.08) + lead, ([0.23, 0.36, 0.49][ring] ?? 0.23) + lead);
    }
    case 'step-back': {
      const terrace = Math.min(2, Math.floor((1 - y) * 3)),
        start = ([0.04, 0.17, 0.3][terrace] ?? 0.04) + 0.04 * (1 - Math.abs(2 * lineX - 1));
      return cue(start, start + ([0.1, 0.12, 0.15][terrace] ?? 0.1));
    }
    case 'lines-settle': {
      const start = 0.18 + 0.025 * row + 0.22 * inverseSmooth(Math.abs(2 * lineX - 1));
      return cue(start, Math.min(0.5, start + 0.08));
    }
    case 'words-drift': {
      const tab = Math.min(6, Math.floor(x * 7));
      return cue(0.045 + 0.022 * tab + 0.04 * (1 - y), 0.18 + 0.02 * tab + 0.01 * (1 - y));
    }
  }
}
export function reworkWordAlpha(cue: ReworkWordCue, progress: number): number {
  const p = clamp((progress - cue.start) / (cue.end - cue.start));
  let alpha: number;
  switch (cue.curve) {
    case 'smooth':
      alpha = smooth(p);
      break;
    case 'out-cubic':
      alpha = 1 - (1 - p) ** 3;
      break;
    case 'in-cubic':
      alpha = p ** 3;
      break;
    case 'in-out-cubic':
      alpha = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
      break;
    case 'sine':
      alpha = (1 - Math.cos(Math.PI * p)) / 2;
      break;
    case 'out-quint':
      alpha = 1 - (1 - p) ** 5;
      break;
    case 'two-stage':
      alpha = p < 0.45 ? 0.7 * smooth(p / 0.45) : p < 0.65 ? 0.7 : 0.7 + 0.3 * smooth((p - 0.65) / 0.35);
      break;
  }
  return Number(alpha.toFixed(6));
}
export function reworkWordProgress(progress: number, durationMs: number): number {
  const p = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress));
  return durationMs > 1200 ? Number((p * (durationMs / 1200)).toFixed(12)) : p;
}
export function reworkRevealMode(kirtan: boolean): 'rework-lines' | 'rework-words' {
  return kirtan ? 'rework-lines' : 'rework-words';
}
