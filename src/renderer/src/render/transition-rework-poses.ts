import type { Size } from '../../../shared/scaling';
import { TRANSITION_REWORKS } from '../../../shared/transition-reworks-29';
import type { ReworkCommand, ReworkMask, ReworkSnapshot } from './transition-rework-types';
import type { ReworkTransitionFrame } from './transition-reworks';
import { reworkWordAlpha, reworkWordProgress, reworkWordRootCue } from './transition-rework-word-entry';
import { REWORK_ELLIPSE_BASIS } from './transition-rework-ellipse';

// Standalone reviewed R3 geometry; incoming word entry additionally follows the direct owner refinement.
const clamp = (x: number) => (Number.isNaN(x) ? 0 : Math.max(0, Math.min(1, x)));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const round = (x: number) => Number(x.toFixed(5));
const peak = (p: number) => round(Math.sin(Math.PI * p) ** 2);
const command = (
  id: string,
  primitive: ReworkCommand['primitive'],
  attributes: ReworkCommand['attributes'],
  opacity = 1,
): ReworkCommand => ({ id, primitive, attributes, opacity: round(clamp(opacity)), paint: 'look-accent' });
const rect = (id: string, x: number, y: number, width: number, height: number, opacity: number) =>
  command(
    id,
    'rect',
    { x: round(x), y: round(y), width: round(Math.max(0, width)), height: round(Math.max(0, height)) },
    opacity,
  );
const line = (id: string, points: readonly (readonly number[])[], opacity: number, width = 4) =>
  command(
    id,
    'polyline',
    { points: points.map((point) => point.map(round)), strokeWidth: width, fill: 'none' },
    opacity,
  );
const ellipse = (id: string, cx: number, cy: number, rx: number, ry: number, opacity: number) =>
  command(
    id,
    'ellipse',
    { cx: round(cx), cy: round(cy), rx: round(Math.max(0, rx)), ry: round(Math.max(0, ry)) },
    opacity,
  );
const polygon = (id: string, points: readonly (readonly number[])[], opacity: number) =>
  command(id, 'polygon', { points: points.map((point) => point.map(round)) }, opacity);
function sample(index: number, p: number): ReworkSnapshot {
  const u = ease(p * 2),
    a = peak(p),
    commands: ReworkCommand[] = [];
  let incomingMask: ReworkMask | null = null;
  switch (index) {
    case 0: {
      const x = 260 + 80 * ease(p),
        y = 236;
      for (let n = 0; n < 3; n++) {
        const angle = [-0.16, 0.12, 0.38][n] ?? 0,
          length = ([780, 600, 430][n] ?? 0) * a;
        commands.push(
          polygon(
            `slit-${n}`,
            [
              [x, y],
              [x + length, y + angle * length - 5],
              [x + length, y + angle * length + 5],
            ],
            a,
          ),
        );
      }
      break;
    }
    case 1: {
      const y = 440 - 240 * u;
      const edge = Array.from({ length: 17 }, (_, n) => [160 + n * 60, y + ((n * 17 + 11) % 23) - 11]);
      commands.push(polygon('connected-shelf', [[160, 472], ...edge, [1120, 472]], a));
      incomingMask = p >= 0.5 ? null : { primitive: 'polygon', points: [[160, 472], ...edge, [1120, 472]] };
      break;
    }
    case 2:
      commands.push(
        line(
          'bridge-top',
          [
            [184, 252],
            [184 + 912 * ease(p / 0.25), 252],
          ],
          a,
        ),
        line(
          'bridge-right',
          [
            [1096, 252],
            [1096, 252 + 192 * ease((p - 0.08) / 0.25)],
          ],
          a,
        ),
        line(
          'bridge-bottom',
          [
            [1096, 444],
            [1096 - 912 * ease((p - 0.16) / 0.25), 444],
          ],
          a,
        ),
        line(
          'bridge-left',
          [
            [184, 444],
            [184, 444 - 192 * ease((p - 0.24) / 0.25)],
          ],
          a,
        ),
      );
      break;
    case 3:
      for (let n = 0; n < 4; n++) {
        const x = n < 2 ? 152 + n * 16 : 1112 + (n - 2) * 16;
        commands.push(
          line(
            `memory-rail-${n}`,
            [
              [x, 240 + n * 14],
              [x, 432 - n * 9],
              [x + (n < 2 ? 12 : -12), 432 - n * 9],
            ],
            a * (1 - n * 0.12),
            3,
          ),
        );
      }
      break;
    case 4: {
      const y = 268 + 168 * u;
      commands.push(
        rect('unrolled-strip', 192, 264, 896, Math.max(0, y - 264), a * 0.25),
        ellipse('roll-lit-face', 640, y, 448, 9 * a, a),
        ellipse('roll-shadow-face', 640, y + 5, 448, 4 * a, a * 0.4),
      );
      incomingMask =
        p >= 0.5 ? null : { primitive: 'rect', x: 192, y: 264, width: 896, height: Math.max(0, y - 264) };
      break;
    }
    case 5:
      for (let n = 0; n < 4; n++) {
        const x = 232 + n * 224,
          sign = n % 2 ? -1 : 1;
        commands.push(
          polygon(
            `weave-${n}`,
            [
              [x - 64 * u, 448],
              [x + 104, 448 + sign * 24 * a],
              [x + 128, 460 + sign * 24 * a],
              [x - 40 * u, 460],
            ],
            a,
          ),
        );
      }
      break;
    case 6:
      for (let n = 0; n < 8; n++) {
        const y = 252 + n * 24,
          close = ease((p - n * 0.018) / 0.25) * (1 - ease((p - 0.5) / 0.3));
        commands.push(
          polygon(
            `zipper-tooth-${n}`,
            [
              [160, y],
              [160 + 36 * close, y],
              [184 + 36 * close, y + 12],
              [160, y + 12],
            ],
            a,
          ),
          line(
            `zipper-spine-${n}`,
            [
              [176, y],
              [176, y + 24],
            ],
            a,
            2,
          ),
        );
      }
      break;
    case 7:
      commands.push(
        command(
          'catenary',
          'path',
          { d: `M 192 456 Q 640 ${round(456 + 50 * (1 - u))} 1088 456`, strokeWidth: 4, fill: 'none' },
          a,
        ),
        line(
          'support-left',
          [
            [192, 448],
            [192, 464],
          ],
          a,
        ),
        line(
          'support-right',
          [
            [1088, 448],
            [1088, 464],
          ],
          a,
        ),
      );
      break;
    case 8: {
      const x = -80 + 1400 * u,
        bend = 130 * a;
      const front = Array.from({ length: 13 }, (_, index) => {
        const t = index / 12;
        return [x - 3 * (1 - t) ** 2 * t * bend + 3 * (1 - t) * t ** 2 * bend, 540 * t];
      });
      incomingMask =
        p >= 0.5 ? null : { primitive: 'polygon', points: [[0, 0], ...front, [x, 720], [0, 720]] };
      commands.push(
        command(
          'ribbon-boundary',
          'path',
          {
            d: `M ${round(x)} 0 C ${round(x - bend)} 180 ${round(x + bend)} 360 ${round(x)} 540`,
            strokeWidth: 7,
            fill: 'none',
          },
          a,
        ),
      );
      break;
    }
    case 9:
      for (let n = 0; n < 2; n++) {
        const x = n ? 648 : 192,
          width = n ? 440 : 448;
        commands.push(
          command(
            `depth-panel-${n}`,
            'extruded-quad',
            {
              points: [
                [x, 264],
                [x + width, 264],
                [x + width, 436],
                [x, 436],
              ],
              depth: 18 + n * 6,
              hinge: n ? 'right' : 'left',
              rotateY: round((n ? 1 : -1) * 88 * u),
              colourSide: 'look-ground',
            },
            1 - u,
          ),
        );
      }
      break;
    case 10: {
      const r = 1600 * u,
        cut = 520 * (1 - u);
      const arc = (cx: number, cy: number, rx: number, ry: number, reverse: boolean) =>
        (reverse ? REWORK_ELLIPSE_BASIS.reverse : REWORK_ELLIPSE_BASIS.forward).map(([cos, sin]) => [
          cx + rx * cos,
          cy + ry * sin,
        ]);
      incomingMask =
        p >= 0.5
          ? null
          : {
              primitive: 'polygon',
              points: [
                ...arc(640, 520 - 180 * u, r, r * 0.85, false),
                ...arc(960 + 640 * u, 180, cut, cut * 0.8, true),
              ],
              fillRule: 'evenodd',
            };
      commands.push(ellipse('lens-rim', 640, 520 - 180 * u, r, r * 0.85, a * 0.25));
      break;
    }
    case 11: {
      const point = (column: number, row: number) => [
        192 + column * 224 + (column > 0 && column < 4 ? 8 * a * Math.sin(row + p * Math.PI) : 0),
        168 + row * 24 + (row > 0 && row < 3 ? 12 * a * Math.sin(column * 1.3 + p * Math.PI * 2) : 0),
      ];
      for (let row = 0; row < 4; row++)
        commands.push(
          line(
            `net-row-${row}`,
            Array.from({ length: 5 }, (_, column) => point(column, row)),
            a,
            2,
          ),
        );
      for (let column = 0; column < 5; column++)
        commands.push(
          line(
            `net-column-${column}`,
            Array.from({ length: 4 }, (_, row) => point(column, row)),
            a,
            2,
          ),
        );
      break;
    }
    case 12:
      for (let n = 0; n < 9; n++) {
        const x = 152 + n * 116,
          y = n % 2 ? 460 : 236;
        const local = Math.sin(Math.PI * clamp((p - n * 0.035) / 0.32)) ** 2;
        commands.push(
          command(
            `facet-${n}`,
            'rect',
            { x, y, width: 14 + (n % 3) * 6, height: 5 + (n % 2) * 3, rotate: n % 2 ? -14 : 9 },
            local * a,
          ),
        );
      }
      break;
    case 13: {
      const angle = -Math.PI / 2 + 2 * Math.PI * ease(p);
      commands.push(
        command(
          'orbital-footprint',
          'ellipse',
          {
            cx: round(640 + 492 * Math.cos(angle)),
            cy: round(348 + 132 * Math.sin(angle)),
            rx: 40,
            ry: 10,
            rotate: round((angle * 180) / Math.PI + 90),
            gradient: 'bounded-radial-light',
          },
          a,
        ),
      );
      break;
    }
    case 14:
      for (let n = 0; n < 3; n++) {
        const inset = n * 20,
          x = 168 + inset,
          y = 236 + inset,
          w = 944 - inset * 2,
          h = 228 - inset * 2;
        commands.push(
          command(
            `open-volume-${n}`,
            'extruded-frame',
            {
              x,
              y,
              width: w,
              height: h,
              edge: 5 + n * 2,
              depth: 20,
              z: n * 36,
              cameraZ: round(560 - 96 * u),
              cameraX: round(16 * a),
            },
            a,
          ),
        );
      }
      break;
    case 15:
      for (let n = 0; n < 3; n++) {
        const skew = (n - 1) * 18 * a,
          y = 444 + n * 10;
        commands.push(
          polygon(
            `edge-plate-${n}`,
            [
              [216 + n * 20 + skew, y],
              [1064 - n * 20 + skew, y],
              [1052 - n * 20 + skew, y + 6],
              [228 + n * 20 + skew, y + 6],
            ],
            a * (1 - n * 0.15),
          ),
        );
      }
      break;
    case 16:
      for (let n = 0; n < 2; n++) {
        const width = n ? 672 : 880,
          x = (1280 - width) / 2,
          y = 280 + n * 72,
          close = 1 - ease((p - 0.18 - n * 0.025) / 0.3);
        commands.push(
          rect(`sleeve-left-${n}`, x, y, (width / 2) * close, 48, a),
          rect(`sleeve-right-${n}`, x + width - (width / 2) * close, y, (width / 2) * close, 48, a),
        );
      }
      break;
    case 17:
      for (let n = 0; n < 7; n++) {
        const x = 220 + n * 124,
          release = ease((p - 0.25 - n * 0.012) / 0.25),
          y = 340 + 36 * release;
        commands.push(
          polygon(
            `release-tab-${n}`,
            [
              [x, y],
              [x + 32, y + 12 * (1 - release)],
              [x + 60, y],
            ],
            a * (1 - release),
          ),
          line(
            `fold-crease-${n}`,
            [
              [x + 16, y + 2],
              [x + 32, y + 12 * (1 - release)],
            ],
            a * (1 - release),
            2,
          ),
        );
      }
      break;
    default:
      throw new Error('Unknown rework');
  }
  return {
    p: round(p),
    pictures: { outgoing: round(1 - ease(p)), incoming: round(ease(p)), transform: 'none', clip: 'none' },
    outgoingWords: { opacity: round(1 - ease(p / 0.35)), x: 0, y: 0 },
    incomingWords: {
      opacity: round(ease((p - 0.1) / 0.4)),
      x: 0,
      y: index === 7 && p < 0.5 ? round(Math.sin(Math.PI * p * 2) * 4) : 0,
      mask: incomingMask,
    },
    decoration: commands,
  };
}
export function sampleApprovedRework(kind: string, progress: number): ReworkSnapshot | undefined {
  const index = TRANSITION_REWORKS.findIndex((item) => item.kind === kind);
  return index < 0 ? undefined : sample(index, clamp(progress));
}

const n = (value: number) => String(round(value));
export function reworkMaskClip(mask: ReworkMask | null, size: Size): string {
  if (!mask) return '';
  const sx = size.width / 1280,
    sy = size.height / 720;
  if (mask.primitive === 'rect')
    return `inset(${n((mask.y / 720) * 100)}% ${n(((1280 - mask.x - mask.width) / 1280) * 100)}% ${n(((720 - mask.y - mask.height) / 720) * 100)}% ${n((mask.x / 1280) * 100)}%)`;
  if (mask.primitive === 'polygon')
    return `polygon(${mask.fillRule === 'evenodd' ? 'evenodd, ' : ''}${mask.points.map((point) => `${n(((point[0] ?? 0) / 1280) * 100)}% ${n(((point[1] ?? 0) / 720) * 100)}%`).join(', ')})`;
  if (mask.primitive === 'path') {
    let coordinate = 0;
    const d = mask.d.replace(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi, (value) =>
      n(Number(value) * (coordinate++ % 2 ? sy : sx)),
    );
    return `path('${d}')`;
  }
  const arc = (ellipse: typeof mask.outer) => {
    const { cx, cy, rx, ry } = ellipse;
    return `M ${n((cx - rx) * sx)} ${n(cy * sy)} A ${n(rx * sx)} ${n(ry * sy)} 0 1 0 ${n((cx + rx) * sx)} ${n(cy * sy)} A ${n(rx * sx)} ${n(ry * sy)} 0 1 0 ${n((cx - rx) * sx)} ${n(cy * sy)} Z`;
  };
  return `path(evenodd, '${arc(mask.outer)} ${arc(mask.inner)}')`;
}

export function approvedReworkFrame(
  kind: string,
  progress: number,
  size: Size,
  durationMs?: number,
): ReworkTransitionFrame | undefined {
  const snapshot = sampleApprovedRework(kind, progress);
  const metadata = TRANSITION_REWORKS.find((item) => item.kind === kind);
  if (!snapshot || !metadata) return undefined;
  // Saved slow paces retain their full decoration timeline; words still settle by600ms.
  const duration = durationMs ?? metadata.durationMs;
  // Normalize only the stretched word clock: division by a saved millisecond pace must not leave0.5 one ULP short at600ms.
  const wordProgress = reworkWordProgress(progress, duration);
  const words = sampleApprovedRework(kind, wordProgress) ?? snapshot;
  const incoming = {
    opacity: reworkWordAlpha(reworkWordRootCue(metadata.kind), wordProgress),
    transform: words.incomingWords.y ? `translateY(${n((words.incomingWords.y * size.height) / 720)}px)` : '',
    clip: reworkMaskClip(words.incomingWords.mask, size),
  };
  return {
    pictures: { in: snapshot.pictures.incoming, out: snapshot.pictures.outgoing },
    words: { in: incoming, out: { opacity: words.outgoingWords.opacity, transform: '', clip: '' } },
    ornaments: {
      in: { opacity: words.incomingWords.opacity, transform: '', clip: '' },
      out: { opacity: words.outgoingWords.opacity, transform: '', clip: '' },
    },
    lines: [],
    flash: 0,
    ...('unit' in metadata ? { unit: metadata.unit } : {}),
    rework: {
      kind: metadata.kind,
      commands: snapshot.decoration,
      wordProgress,
      ...('scene' in metadata ? { scene: metadata.scene } : {}),
    },
  };
}
