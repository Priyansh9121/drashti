import type { AnimationFrame, LowerThirdAnimation, Pose } from './lower-third-animations';
import type { Movement } from './looks';
import { reworkProvider29 } from './lower-third-rework-29';
import './lower-third-rework-lt4-provider-29';
import { ltMotion29 } from './lt-motion-29/contract';
import {
  reviewedLowerThird,
  type ReviewedLowerThird,
  type ReviewedPose,
  type ReviewedPoseFrame,
} from './lower-third-29';

export interface ReviewedUnitContext {
  line: number;
  index: number;
  count: number;
}

/** The additional original name/role/ornament faces; native lower thirds do not create these. */
export interface ReviewedDrawing {
  parts: ReviewedPoseFrame;
  words(line: number): Pose;
}

const REST: Pose = { opacity: 1, transform: '', clip: '', origin: '' };
const HIDDEN: Pose = { ...REST, opacity: 0 };
const clamp = (p: number) => Math.min(1, Math.max(0, p));
const number = (n: number) => String(Object.is(n, -0) ? 0 : Math.round(n * 100000) / 100000);
const pixel = (n: number) => `calc(var(--lt29-pixel, 1px) * ${number(n)})`;

/** Pixels follow the output canvas, percentages follow the part, exactly as the approved stage does. */
export function reviewedPose(raw: ReviewedPose | undefined, fallback = REST): Pose {
  if (!raw) return fallback;
  const transforms: string[] = [];
  if (raw.x || raw.y) transforms.push(`translate(${pixel(raw.x ?? 0)}, ${pixel(raw.y ?? 0)})`);
  if (raw.xp || raw.yp) transforms.push(`translate(${number(raw.xp ?? 0)}%, ${number(raw.yp ?? 0)}%)`);
  if (raw.s !== undefined && raw.s !== 1) transforms.push(`scale(${number(raw.s)})`);
  if ((raw.sx !== undefined && raw.sx !== 1) || (raw.sy !== undefined && raw.sy !== 1))
    transforms.push(`scale(${number(raw.sx ?? 1)}, ${number(raw.sy ?? 1)})`);
  if (raw.r) transforms.push(`rotate(${number(raw.r)}deg)`);
  if (raw.rx) transforms.push(`perspective(1200px) rotateX(${number(raw.rx)}deg)`);
  return {
    opacity: clamp(raw.op ?? 1),
    transform: transforms.join(' '),
    clip: raw.cl ?? '',
    origin: raw.org ?? '',
  };
}

export function reviewedLength(item: ReviewedLowerThird, phase: 'in' | 'out', movement: Movement): number {
  return movement === 'calm' ? (phase === 'in' ? 250 : 180) : phase === 'in' ? item.inMs : item.outMs;
}

// The original alpha28 --ease-out; no clock, factory, timeline or scheduler is created by a frame.
export const lowerThirdFadeEase = (x: number) => {
  if (x <= 0 || x >= 1) return clamp(x);
  const X = (t: number) => ((0.73 * t - 0.42) * t + 0.69) * t;
  const dX = (t: number) => (2.19 * t - 0.84) * t + 0.69;
  let t = x;
  for (let i = 0; i < 6; i++) t -= (X(t) - x) / dX(t);
  return 1 - (1 - clamp(t)) ** 3;
};

export function reviewedFrame(
  authored: ReviewedLowerThird,
  phase: 'in' | 'out' | 'still',
  t: number,
  units: number,
  movement: Movement,
): AnimationFrame {
  const calm = movement === 'calm';
  // rw4's interim rework hook: a registered rework supplies its own lengths and pose; calm keeps the existing path.
  // An id with an LtMotion29 (lt-motion-29/contract.ts) never takes it: the view draws that item, over this item's
  // own reviewed pose (mergeReviewedNative29). The registry is filled only where lt-motion-29/index.ts is imported.
  const rework = calm || ltMotion29(authored.id) ? undefined : reworkProvider29(authored.id);
  const item = rework ? { ...authored, inMs: rework.inMs, outMs: rework.outMs } : authored;
  const length = phase === 'still' ? 1 : reviewedLength(item, phase, movement);
  const elapsed = clamp(t / length);
  const p = phase === 'still' || calm ? 1 : phase === 'in' ? elapsed : 1 - elapsed;
  const idle =
    !calm && phase === 'still' && item.idle
      ? { turn: (Math.max(0, t) % item.idle.periodMs) / item.idle.periodMs }
      : null;
  const raw = rework ? rework.pose(phase, t) : item.pose(p, idle);
  const parts: ReviewedPoseFrame = calm
    ? { ...raw, lottie: undefined, gl: undefined, caret: undefined }
    : raw;
  const panel = reviewedPose(parts.panel, HIDDEN);
  const wordPose = (line: number) => reviewedPose(line === 0 ? parts.name : parts.role);
  const flare = parts.flare?.kind?.startsWith('glint') ? { ...parts.flare, xp: 0, yp: 0 } : parts.flare;
  const alpha = calm
    ? phase === 'still'
      ? 1
      : phase === 'in'
        ? lowerThirdFadeEase(elapsed)
        : 1 - lowerThirdFadeEase(elapsed)
    : phase !== 'still' && (phase === 'in' ? elapsed === 0 : elapsed === 1)
      ? 0
      : 1;
  return {
    box: alpha === 1 ? REST : { ...REST, opacity: alpha },
    panel,
    line: () => panel,
    accent: reviewedPose(parts.accent, HIDDEN),
    flare: reviewedPose(flare, HIDDEN),
    // A transparent plate is a design choice; the user's original logo remains with the name.
    logo: wordPose(0),
    unit: (index, context) => {
      const own = context ?? { line: 0, index, count: units };
      const pose = own.line === 0 ? parts.nu : parts.ru;
      return pose ? reviewedPose(pose(own.index, Math.max(0, own.count - 1))) : REST;
    },
    reviewed: { parts, words: wordPose },
  };
}

const STRUCTURE = ['kind', 'bar', 'clipBox'] as const;

/**
 * An LtMotion29 frame's native slots over a reviewed frame (contract.ts). A present slot replaces the reviewed
 * item's own pose for that face, keeping only its structure (kind, bar, clipBox) where the slot names none; an absent
 * slot keeps the reviewed item's own. Words, logo (with the name), panel, line grounds, accent, flare and units follow.
 * A given lottie or gl replaces the reviewed item's own progress for its vector ornament or shader.
 */
export function mergeReviewedNative29(
  frame: AnimationFrame,
  native: ReviewedPoseFrame | undefined,
): AnimationFrame {
  const reviewed = frame.reviewed;
  if (!native || !reviewed) return frame;
  const own = reviewed.parts;
  const parts: ReviewedPoseFrame = { ...own };
  const slot = (key: 'panel' | 'accent' | 'flare' | 'name' | 'role'): boolean => {
    const next = native[key];
    if (!next) return false;
    const kept: ReviewedPose = { ...next };
    const was = own[key];
    if (was)
      for (const field of STRUCTURE)
        if (kept[field] === undefined && was[field] !== undefined)
          Object.assign(kept, { [field]: was[field] });
    parts[key] = kept;
    return true;
  };
  const panelSet = slot('panel');
  const accentSet = slot('accent');
  const flareSet = slot('flare');
  const nameSet = slot('name');
  const roleSet = slot('role');
  if (native.nu) parts.nu = native.nu;
  if (native.ru) parts.ru = native.ru;
  if (native.caret) parts.caret = native.caret;
  // The reviewed item's own vector ornament and shader, where the item says (0 and { p: 0 } draw nothing).
  if (native.lottie !== undefined) parts.lottie = native.lottie;
  if (native.gl !== undefined) parts.gl = native.gl;
  const panel = panelSet ? reviewedPose(parts.panel, HIDDEN) : frame.panel;
  const flare = parts.flare?.kind?.startsWith('glint') ? { ...parts.flare, xp: 0, yp: 0 } : parts.flare;
  const words = (line: number): Pose =>
    line === 0
      ? nameSet
        ? reviewedPose(parts.name)
        : reviewed.words(0)
      : roleSet
        ? reviewedPose(parts.role)
        : reviewed.words(line);
  const units = native.nu ?? native.ru;
  return {
    ...frame,
    panel,
    ...(panelSet && { line: () => panel ?? HIDDEN }),
    accent: accentSet ? reviewedPose(parts.accent, HIDDEN) : frame.accent,
    flare: flareSet ? reviewedPose(flare, HIDDEN) : frame.flare,
    logo: nameSet ? words(0) : frame.logo,
    ...(units && {
      unit: (index: number, context?: ReviewedUnitContext) => {
        const at = context ?? { line: 0, index, count: 1 };
        const pose = at.line === 0 ? parts.nu : parts.ru;
        return pose ? reviewedPose(pose(at.index, Math.max(0, at.count - 1))) : frame.unit(index, context);
      },
    }),
    reviewed: { parts, words },
  };
}

const CACHE = new Map<string, LowerThirdAnimation>();
export function reviewedAnimation(id: string): LowerThirdAnimation | null {
  const existing = CACHE.get(id);
  if (existing) return existing;
  const item = reviewedLowerThird(id);
  if (!item) return null;
  const animation: LowerThirdAnimation = {
    id: item.id,
    name: item.name,
    unit: item.unit,
    speed: 'steady',
    keywords: [item.family.toLowerCase(), item.tier, 'name', 'role'],
    timing: { box: item.inMs },
    composition: { accentMs: item.inMs, accent: (p) => reviewedPose(item.pose(p).accent, HIDDEN) },
    pose: (p, unit) =>
      reviewedFrame(item, 'in', clamp(p) * item.inMs, (unit ?? 0) + 1, 'bold').unit(unit ?? 0),
    reviewed: item,
  };
  CACHE.set(id, animation);
  return animation;
}
