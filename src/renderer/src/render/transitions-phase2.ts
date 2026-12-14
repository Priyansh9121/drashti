import type { Size } from '../../../shared/scaling';
import {
  isPhase2Transition,
  PHASE2_TRANSITIONS,
  type TransitionShader,
} from '../../../shared/phase2-transition-registry';
import { cubicBezier, EASE, lerp } from './easing';
import type { PartFrame, TransitionPartsFrame } from './transition-parts';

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
  gpu?: TransitionShader;
  /** Word/ornament shader clock, settled by p0.6; picture layers continue on their own dissolve clock. */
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

/** Seekable output only: picture/background boxes retain their complementary dissolve. */
export function transitionPhase2Frame(
  kind: string,
  progress: number,
  size: Size,
): Phase2TransitionFrame | undefined {
  if (!isPhase2Transition(kind)) return undefined;
  const p = clamp(progress);
  // The reviewed choreography is fitted to the legibility deadline, independently of the saved duration.
  const q = clamp(p / 0.6);
  let outgoing: Pose = { op: 1 - io(q) };
  let incoming: Pose = { op: io(q) };
  let light: (Pose & { background: string }) | undefined;
  let outgoingAbove = false;
  switch (kind) {
    case 'dip-white':
    case 'dip-colour':
      outgoing = { op: q < 0.5 ? 1 : 0 };
      incoming = { op: q < 0.5 ? 0 : 1 };
      light = {
        op: Math.sin(Math.PI * q) ** 1.5,
        background:
          kind === 'dip-white' ? '#fbf8f1' : 'var(--slide-transition-colour, var(--color-bg, #000))',
      };
      break;
    case 'light-first':
      outgoing = { op: 1 - io(segment(q, 0, 0.45)) };
      incoming = { op: io(segment(q, 0.15, 0.6)) };
      break;
    case 'soft-cut':
      outgoing = { op: 1 - q };
      incoming = { op: q };
      break;
    case 'overlap-fade':
      outgoing = { op: 1 - io(segment(q, 0.4, 1)) };
      incoming = { op: io(segment(q, 0, 0.6)) };
      break;
    case 'slide-up':
      outgoing = { y: -100 * ioC(q) };
      incoming = { y: 100 * (1 - ioC(q)) };
      break;
    case 'slide-down':
      outgoing = { y: 100 * ioC(q) };
      incoming = { y: -100 * (1 - ioC(q)) };
      break;
    case 'cover-below':
      outgoing = { op: 1 - 0.4 * q };
      incoming = { y: 100 * (1 - EASE.out(q)) };
      break;
    case 'uncover-left':
      outgoing = { x: -100 * ioC(q) };
      incoming = { op: 0.6 + 0.4 * q };
      outgoingAbove = true;
      break;
    case 'slide-settle':
      outgoing = { op: 1 - segment(q, 0, 0.5), x: -12 * q };
      incoming = { x: 100 * (1 - outBack(q)) };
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
    case 'diagonal-wipe': {
      const k = 200 * io(q);
      outgoing = {};
      incoming = { cl: `polygon(0% 0%, ${num(k)}% 0%, ${num(k - 100)}% 100%, 0% 100%)` };
      break;
    }
    case 'barn-doors-v': {
      const k = 50 * (1 - ioC(q));
      outgoing = {};
      incoming = { cl: `inset(${num(k)}% 0 ${num(k)}% 0)` };
      break;
    }
    case 'circle-corner':
      outgoing = {};
      incoming = { cl: `circle(${num(150 * ioC(q))}% at 0% 100%)` };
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
    case 'wipe-up':
      outgoing = {};
      incoming = { cl: `inset(${num(100 * (1 - io(q)))}% 0 0 0)` };
      break;
    case 'corner-wipe': {
      const k = 200 * io(q);
      outgoing = {};
      incoming = { cl: `polygon(0% 0%, ${num(k)}% 0%, 0% ${num(k)}%)` };
      break;
    }
    case 'glint-pass':
      outgoing = { op: 1 - io(segment(q, 0.35, 0.65)) };
      incoming = { op: io(segment(q, 0.35, 0.65)) };
      light = {
        op: Math.sin(Math.PI * q) * 0.55,
        x: lerp(-80, 80, q),
        background: 'linear-gradient(115deg, transparent 44%, rgba(255,255,255,.9) 50%, transparent 56%)',
      };
      break;
    case 'soft-flare':
      outgoing = { op: 1 - io(segment(q, 0.3, 0.6)) };
      incoming = { op: io(segment(q, 0.4, 0.8)) };
      light = {
        op: Math.sin(Math.PI * q) * 0.8,
        s: lerp(0.6, 1.4, q),
        background: 'radial-gradient(circle at 50% 50%, rgba(255,236,200,.95), rgba(255,236,200,0) 60%)',
      };
      break;
    case 'lamp-bloom':
      outgoing = { op: 1 - io(segment(q, 0.2, 0.6)) };
      incoming = { op: io(segment(q, 0.35, 0.85)), s: lerp(1.03, 1, EASE.out(q)) };
      light = {
        op: Math.sin(Math.PI * q) * 0.6,
        background: 'radial-gradient(ellipse at 50% 70%, rgba(194,162,108,.9), rgba(194,162,108,0) 70%)',
      };
      break;
    case 'zoom-through':
      outgoing = { op: 1 - segment(q, 0, 0.6) ** 2, s: lerp(1, 3, segment(q, 0, 0.6) ** 3) };
      incoming = { op: EASE.out(segment(q, 0.4, 1)), s: lerp(0.6, 1, EASE.out(segment(q, 0.4, 1))) };
      break;
    case 'step-back':
      outgoing = { s: lerp(1, 0.85, EASE.out(q)), op: 1 - io(q) };
      incoming = { y: 100 * (1 - EASE.out(q)) };
      break;
    case 'fold':
      outgoing = { sy: 1 - segment(q, 0, 0.5) ** 3, org: '50% 0%' };
      incoming = { sy: outC(segment(q, 0.5, 1)), org: '50% 100%', op: q > 0.5 ? 1 : 0 };
      break;
    case 'card-flip':
      outgoing = { ry: 90 * segment(q, 0, 0.5) ** 3, op: q < 0.5 ? 1 : 0 };
      incoming = { ry: -90 * (1 - outC(segment(q, 0.5, 1))), op: q < 0.5 ? 0 : 1 };
      break;
    case 'lines-settle':
    case 'words-drift':
      outgoing = { op: 1 - segment(q, 0, 0.3) };
      incoming = {};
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
      outgoing = {};
      incoming = {};
      break;
  }
  const metadata = PHASE2_TRANSITIONS.find((item) => item.kind === kind);
  const unit = kind === 'light-first' ? 'line' : metadata && 'unit' in metadata ? metadata.unit : undefined;
  const e = EASE.smooth(p);
  const result: Phase2TransitionFrame = {
    pictures: { in: e, out: 1 - e },
    words: { in: pose(incoming, size), out: pose(outgoing, size) },
    ornaments: { in: pose(incoming, size), out: pose(outgoing, size) },
    lines: [],
    flash: 0,
    ...(unit ? { unit } : {}),
    ...(outgoingAbove ? { outgoingAbove: true } : {}),
    ...(metadata && 'shader' in metadata ? { gpu: metadata.shader, gpuProgress: q } : {}),
    ...(light ? { light: { ...pose(light, size), background: light.background } } : {}),
  };
  if (q >= 1) {
    result.words = { in: part(), out: part(0) };
    result.ornaments = { in: part(), out: part(0) };
    if (result.light) result.light = { ...part(0), background: result.light.background };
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
): Phase2PartFrame {
  const q = clamp(clamp(progress) / 0.6);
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
    case 'lines-settle': {
      const u = EASE.out(segment(q, 0.15 + 0.4 * at, 0.6 + 0.4 * at));
      return pose({ op: u, y: -12 * (1 - u) }, size, true);
    }
    case 'words-drift': {
      const u = EASE.out(segment(q, 0.15 + 0.55 * at, 0.45 + 0.55 * at));
      return pose({ op: u, x: 14 * (1 - u) }, size, true);
    }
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
