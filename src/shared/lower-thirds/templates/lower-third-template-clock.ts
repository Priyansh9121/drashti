import type { LowerThirdLiveOptions } from '../lifecycle/lower-third-live';
import type { TemplateMotion29 } from './lower-third-template-types';
import { lowerThirdFadeEase } from '../lower-third-frame';

export type TemplatePhase29 = 'in' | 'out' | 'hold' | 'takeover';
export type TemplateClockSource29 = Pick<TemplateMotion29, 'plan' | 'wordsReadableByMs'>;
export interface TemplatePhaseClock29 {
  lengthMs: number;
  progress: number;
  wordProgress: number;
  alpha: number;
  loopProgress: number | null;
  loopScale: number;
  loopMode: 'paint' | 'opacity' | null;
  oldWordOpacity: number | null;
  needsFrame: boolean;
}
/** Pure authored phase timing. The existing output engine remains the only clock/scheduler. */
export function templatePhaseClock29(
  motion: TemplateClockSource29,
  phase: TemplatePhase29,
  elapsedMs: number,
  options: LowerThirdLiveOptions,
): TemplatePhaseClock29 | null {
  if (!Number.isFinite(elapsedMs) || options.drawing === 'alpha28') return null;
  const clamp = (p: number) => Math.min(1, Math.max(0, p));
  const t = Math.max(0, elapsedMs);
  const base: TemplatePhaseClock29 = {
    lengthMs: 0,
    progress: 1,
    wordProgress: 1,
    alpha: 1,
    loopProgress: null,
    loopScale: 0,
    loopMode: null,
    oldWordOpacity: phase === 'takeover' ? 0 : null,
    needsFrame: false,
  };
  if (options.reduced) return { ...base, alpha: phase === 'out' ? 0 : 1 };
  const standard = options.tier === 'standard';
  const calm = options.movement === 'calm';
  if (phase === 'hold') {
    if (standard) return base;
    const loop = motion.plan.loop;
    if (
      !loop ||
      !Number.isFinite(loop.periodMs) ||
      loop.periodMs <= 0 ||
      !Number.isFinite(loop.activeFraction) ||
      loop.activeFraction <= 0 ||
      loop.activeFraction > 1
    )
      return null;
    // The typed source's Calm contract is one opacity-only <=0.03 pass during <=12% of10s.
    const period = calm ? 10000 : loop.periodMs;
    const active = calm ? 0.12 : loop.activeFraction;
    return {
      ...base,
      loopProgress: clamp((t % period) / (period * active)),
      loopScale: calm ? 0.03 : 1,
      loopMode: calm ? 'opacity' : 'paint',
      needsFrame: true,
    };
  }
  if (phase === 'takeover') {
    if (standard) return base;
    if (calm) {
      const p = clamp(t / 250);
      return { ...base, lengthMs: 250, wordProgress: p, oldWordOpacity: 1 - p, needsFrame: t < 250 };
    }
    const plan = motion.plan.takeover;
    if (!plan || !Number.isFinite(plan.ms) || plan.ms <= 0) return null;
    const { start, end } = plan.oldWordsFade;
    if (![start, end].every(Number.isFinite) || start < 0 || end > 1 || start >= end) return null;
    const p = clamp(t / plan.ms);
    return {
      ...base,
      lengthMs: plan.ms,
      progress: p,
      wordProgress: clamp(t / Math.min(600, plan.ms)),
      oldWordOpacity: 1 - clamp((p - start) / (end - start)),
      needsFrame: t < plan.ms,
    };
  }
  if (standard || calm) {
    const length = phase === 'in' ? 250 : 180;
    const alpha = lowerThirdFadeEase(t / length);
    return { ...base, lengthMs: length, alpha: phase === 'in' ? alpha : 1 - alpha, needsFrame: t < length };
  }
  const length = motion.plan[phase].ms;
  if (
    !Number.isFinite(length) ||
    length <= 0 ||
    !Number.isFinite(motion.wordsReadableByMs) ||
    motion.wordsReadableByMs <= 0
  )
    return null;
  const progress = clamp(t / length);
  return {
    ...base,
    lengthMs: length,
    progress,
    wordProgress: phase === 'in' ? clamp(t / Math.min(length, motion.wordsReadableByMs, 600)) : progress,
    alpha: phase === 'out' && t >= length ? 0 : 1,
    needsFrame: t < length,
  };
}
