import type { Size } from '../../../../shared/screens/scaling';
import { isHallMove } from '../../../../shared/slides/hall-moves';
import {
  isPhase2Transition,
  PHASE2_TRANSITIONS,
  PHASE2_WORDS_READABLE_MS,
  type TransitionTextureEffect,
} from '../../../../shared/decks/phase2-transition-registry';
import { cubicBezier, EASE } from './easing';
import { lerp } from '../../../../shared/lerp';
import type { PartFrame, TransitionPartsFrame } from './transition-parts';
import { isTransitionRework } from '../../../../shared/slides/transition-reworks';
import { transitionReworkFrame } from './rework/transition-reworks';
import { curvedRise31, curvedSheet31 } from './big-moments/curved-reveal';

export interface Phase2PartFrame extends PartFrame {
  mask?: string;
  origin?: string;
}

export interface Phase2TransitionFrame extends TransitionPartsFrame {
  words: { in: Phase2PartFrame; out: Phase2PartFrame };
  ornaments: { in: Phase2PartFrame; out: Phase2PartFrame };
  light?: Phase2PartFrame & { background: string };
  unit?: 'line' | 'word' | 'grapheme';
  outgoingAbove?: boolean;
  gpu?: TransitionTextureEffect;
  /**
   * Word/ornament shader clock, settled by p0.6; picture layers continue on their own dissolve clock. A change of
   * "Water, glass and light" has the slides whole on its own (hallClock).
   */
  gpuProgress?: number;
}

interface Pose {
  op?: number;
  x?: number;
  y?: number;
  s?: number;
  sx?: number;
  sy?: number;
  r?: number;
  ry?: number;
  cl?: string;
  mk?: string;
  org?: string;
}
const clamp = (p: number) => (Number.isNaN(p) ? 0 : Math.min(1, Math.max(0, p)));
const segment = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const io = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const ioC = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const outC = (p: number) => 1 - (1 - p) ** 3;
const outBack = (p: number) => 1 + 1.7 * (p - 1) ** 3 + 0.7 * (p - 1) ** 2;
const easeIn = cubicBezier(0.32, 0, 0.67, 0);
const num = (n: number) => String(Number(n.toFixed(6)));
const part = (op = 1): Phase2PartFrame => ({ opacity: op, transform: '', clip: '' });

function pose(value: Pose, size: Size, unit = false): Phase2PartFrame {
  const transforms: string[] = [];
  const x = ((value.x ?? 0) * size.width) / (unit ? 1920 : 100);
  const y = ((value.y ?? 0) * size.height) / (unit ? 1080 : 100);
  if (x || y) transforms.push(`translate(${num(x)}px, ${num(y)}px)`);
  if (value.ry) transforms.push(`perspective(${num(size.width * 1.2)}px) rotateY(${num(value.ry)}deg)`);
  if (value.r) transforms.push(`rotate(${num(value.r)}deg)`);
  if (value.s !== undefined && value.s !== 1) transforms.push(`scale(${num(value.s)})`);
  if (value.sx !== undefined && value.sx !== 1) transforms.push(`scaleX(${num(value.sx)})`);
  if (value.sy !== undefined && value.sy !== 1) transforms.push(`scaleY(${num(value.sy)})`);
  return {
    opacity: clamp(value.op ?? 1),
    transform: transforms.join(' '),
    clip: value.cl ?? '',
    ...(value.mk !== undefined ? { mask: value.mk } : {}),
    ...(value.org !== undefined ? { origin: value.org } : {}),
  };
}

/** Clockwise convex sectors, with the corner crossed at each eighth-turn included exactly once. */
function clockClip(p: number): string {
  const a = p * Math.PI * 2;
  const points = ['50% 50%', '50% -50%'];
  const corners = [
    [150, -50],
    [150, 150],
    [-50, 150],
    [-50, -50],
  ] as const;
  corners.forEach(([x, y], index) => {
    if (a >= Math.PI / 4 + (index * Math.PI) / 2) points.push(`${x}% ${y}%`);
  });
  points.push(`${num(50 + 100 * Math.sin(a))}% ${num(50 - 100 * Math.cos(a))}%`);
  return `polygon(${points.join(', ')})`;
}

/**
 * A plain (neither WebGL nor reworked) alpha.29 transition's word clock: its words settle by 60 % of its length, and
 * never later than 600 ms (the owner's "words readable by 600 ms"), at every pace and any length, as the WebGL and
 * reworked kinds' clocks are. Without a length it runs at the kind's reviewed (Steady) one, as the WebGL clock does.
 * Only a length over 1000 ms stretches it: at Steady, Letters rise, Typewriter and Verse by verse (lead's ruling,
 * 16 Dec; they settled at 660–720 ms), and any kind at Slow.
 */
export function phase2PlainWordClock(kind: string, progress: number, durationMs?: number): number {
  const p = clamp(progress);
  const reviewed = PHASE2_TRANSITIONS.find((item) => item.kind === kind)?.durationMs;
  if (reviewed === undefined) return clamp(p / 0.6);
  const length = durationMs !== undefined && Number.isFinite(durationMs) ? durationMs : reviewed;
  if (0.6 * length <= PHASE2_WORDS_READABLE_MS) return clamp(p / 0.6);
  // Rounded as the WebGL clock is: the stretched clock must reach 1 at 600 ms, not one ULP short.
  return clamp(Number(((p * length) / PHASE2_WORDS_READABLE_MS).toFixed(12)));
}

/**
 * The clock of a change of "Water, glass and light" (hall-moves.ts): 0 at the press, 1 when its words can be read (by
 * 600 ms, whatever its length, as every newer change's), 2 at its end.
 */
export function hallClock(progress: number, durationMs: number): number {
  const p = clamp(progress);
  const read = Math.min(0.75, PHASE2_WORDS_READABLE_MS / Math.max(1, durationMs));
  return p < read ? p / read : 1 + (p - read) / (1 - read);
}

/** Seekable output only: picture/background boxes retain their complementary dissolve. */
export function transitionPhase2Frame(
  kind: string,
  progress: number,
  size: Size,
  durationMs?: number,
): Phase2TransitionFrame | undefined {
  if (!isPhase2Transition(kind)) return undefined;
  if (isTransitionRework(kind)) return transitionReworkFrame(kind, progress, size, durationMs);
  const metadata = PHASE2_TRANSITIONS.find((item) => item.kind === kind);
  const p = clamp(progress);
  // The reviewed choreography is fitted to the legibility deadline, independently of the saved duration.
  const q =
    metadata && ('shader' in metadata || 'nativeEffect' in metadata)
      ? clamp(Number(Math.max(p / 0.6, p * ((durationMs ?? metadata.durationMs) / 600)).toFixed(12)))
      : phase2PlainWordClock(kind, p, durationMs);
  let outgoing: Pose = { op: 1 - io(q) };
  let incoming: Pose = { op: io(q) };
  let light: (Pose & { background: string }) | undefined;
  switch (kind) {
    case 'light-first':
      outgoing = { op: 1 - io(segment(q, 0, 0.45)) };
      incoming = { op: io(segment(q, 0.15, 0.6)) };
      break;
    case 'cover-below':
      outgoing = { op: 1 - 0.4 * q };
      incoming = { y: 100 * (1 - EASE.out(q)) };
      break;
    case 'stack':
      outgoing = { s: lerp(1, 0.92, EASE.out(q)), op: 1 - 0.6 * q };
      incoming = {
        y: 22 * (1 - EASE.out(q)),
        s: lerp(0.9, 1, EASE.out(q)),
        op: EASE.out(segment(q, 0, 0.5)),
      };
      break;
    case 'swing-in':
      outgoing = { op: 1 - io(segment(q, 0, 0.6)) };
      incoming = { op: EASE.out(segment(q, 0.1, 0.6)), r: -6 * (1 - outBack(q)), org: '0% 100%' };
      break;
    case 'clock-wipe':
      outgoing = {};
      incoming = { cl: clockClip(io(q)) };
      break;
    case 'blinds': {
      const h = num(12.5 * ioC(q));
      outgoing = {};
      incoming = { mk: `repeating-linear-gradient(to bottom, #000 0 ${h}%, transparent ${h}% 12.5%)` };
      break;
    }
    case 'dots-open': {
      const r = num(9 * q ** 3 * 1.05);
      outgoing = {};
      incoming = {
        mk: `radial-gradient(circle at center, #000 ${r}vmax, transparent calc(${r}vmax + 1px)) 0 0 / 12.5% 22.2%`,
      };
      break;
    }
    case 'diamond': {
      const d = 105 * ioC(q);
      outgoing = {};
      incoming = {
        cl: `polygon(50% ${num(50 - d)}%, ${num(50 + d)}% 50%, 50% ${num(50 + d)}%, ${num(50 - d)}% 50%)`,
      };
      break;
    }
    case 'corner-wipe': {
      const k = 200 * io(q);
      outgoing = {};
      incoming = { cl: `polygon(0% 0%, ${num(k)}% 0%, 0% ${num(k)}%)` };
      break;
    }
    case 'soft-flare':
      outgoing = { op: 1 - io(segment(q, 0.3, 0.6)) };
      incoming = { op: io(segment(q, 0.4, 0.8)) };
      light = {
        op: Math.sin(Math.PI * q) * 0.8,
        s: lerp(0.6, 1.4, q),
        // A small bright heart, its glow so faint that no large part of the screen is ever a flash (shared/stream/flash.ts).
        background:
          'radial-gradient(circle at 50% 50%, rgba(255,236,200,.95), rgba(255,236,200,.5) 3.5%, rgba(255,236,200,.22) 8%, rgba(255,236,200,.19) 14%, rgba(255,236,200,.12) 34%, rgba(255,236,200,0) 60%)',
      };
      break;
    case 'fold':
      outgoing = { sy: 1 - segment(q, 0, 0.5) ** 3, org: '50% 0%' };
      incoming = { sy: outC(segment(q, 0.5, 1)), org: '50% 100%', op: q > 0.5 ? 1 : 0 };
      break;
    case 'card-flip':
      outgoing = { ry: 90 * segment(q, 0, 0.5) ** 3, op: q < 0.5 ? 1 : 0 };
      incoming = { ry: -90 * (1 - outC(segment(q, 0.5, 1))), op: q < 0.5 ? 0 : 1 };
      break;
    case 'letters-rise':
      outgoing = { op: 1 - segment(q, 0, 0.25) };
      incoming = {};
      break;
    case 'typewriter':
      outgoing = { op: 1 - segment(q, 0, 0.15) };
      incoming = {};
      break;
    case 'verse-by-verse':
    case 'curved-reveal':
      outgoing = {};
      incoming = {};
      break;
  }
  const unit = kind === 'light-first' ? 'line' : metadata && 'unit' in metadata ? metadata.unit : undefined;
  const e = EASE.smooth(p);
  const result: Phase2TransitionFrame = {
    pictures: { in: e, out: 1 - e },
    words: { in: pose(incoming, size), out: pose(outgoing, size) },
    ornaments: { in: pose(incoming, size), out: pose(outgoing, size) },
    lines: [],
    flash: 0,
    ...(unit ? { unit } : {}),
    ...(metadata && 'shader' in metadata ? { gpu: metadata.shader, gpuProgress: q } : {}),
    ...(metadata && 'nativeEffect' in metadata
      ? {
          gpu: metadata.nativeEffect,
          gpuProgress: isHallMove(kind) ? hallClock(p, durationMs ?? metadata.durationMs) : q,
        }
      : {}),
    ...(light ? { light: { ...pose(light, size), background: light.background } } : {}),
  };
  if (kind === 'gold-dust') {
    result.pictures = { out: 1 - EASE.smooth(segment(p, 0, 0.3)), in: EASE.smooth(segment(p, 0.5, 1)) };
  }
  if (kind === 'line-drawing') {
    result.pictures = { out: 1 - EASE.smooth(segment(p, 0, 0.22)), in: EASE.smooth(segment(p, 0.4, 1)) };
    result.words = {
      in: part(EASE.smooth(segment(q, 0.65, 1))),
      out: part(1 - EASE.smooth(segment(q, 0, 0.5))),
    };
    result.ornaments = result.words;
  }
  if (q >= 1) {
    result.words = { in: part(), out: part(0) };
    result.ornaments = { in: part(), out: part(0) };
    if (result.light) result.light = { ...part(0), background: result.light.background };
  }
  if (kind === 'curved-reveal') {
    // The words do nothing of their own: they ride on their slide, which has its own clock (nearly up by 600 ms).
    const rise = curvedRise31(p, durationMs ?? metadata?.durationMs ?? 0);
    const { shade } = curvedSheet31(rise, size);
    result.sheet = { rise };
    result.pictures = { in: rise > 0 ? 1 : 0, out: rise < 1 ? 1 : 0 };
    result.light = shade;
  }
  return result;
}

export function phase2UnitFrame(
  kind: string,
  side: 'in' | 'out',
  progress: number,
  index: number,
  count: number,
  size: Size,
  /** The transition's length: its units keep the same word clock as the frame's (`phase2PlainWordClock`). */
  durationMs?: number,
): Phase2PartFrame {
  if (isTransitionRework(kind)) return part(side === 'out' && clamp(progress) >= 1 ? 0 : 1);
  const q = phase2PlainWordClock(kind, progress, durationMs);
  if (q >= 1) return part(side === 'in' ? 1 : 0);
  const n = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
  const i = Math.max(0, Math.min(n - 1, Number.isFinite(index) ? index : 0));
  const at = i / n;
  if (side === 'out') {
    if (kind !== 'verse-by-verse') return part();
    const u = easeIn(segment(q, 0.4 * at, 0.4 * at + 0.3));
    return pose({ op: 1 - u, y: -30 * u }, size, true);
  }
  switch (kind) {
    case 'light-first':
      return pose({ op: EASE.out(segment(q, 0.45 + 0.2 * at, 0.75 + 0.2 * at)) }, size, true);
    case 'letters-rise': {
      const u = EASE.out(segment(q, 0.1 + 0.65 * at, 0.35 + 0.65 * at));
      return pose({ op: u, y: 50 * (1 - u) }, size, true);
    }
    case 'typewriter':
      return part(q >= 0.15 + 0.85 * at ? 1 : 0);
    case 'verse-by-verse': {
      const u = EASE.out(segment(q, 0.45 + 0.35 * at, 0.7 + 0.35 * at));
      return pose({ op: u, y: 30 * (1 - u) }, size, true);
    }
    default:
      return part();
  }
}
