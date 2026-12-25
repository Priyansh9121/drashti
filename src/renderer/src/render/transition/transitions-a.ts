import type { TransitionKind } from '../../../../shared/slides/model';
import type { Size } from '../../../../shared/screens/scaling';
import { cubicBezier, EASE, seg } from './easing';
import { lerp } from '../../../../shared/lerp';
import type { PartFrame, TransitionPartsFrame } from './transition-parts';

const easeIn = cubicBezier(0.32, 0, 0.67, 0);
const sine = (p: number) => (1 - Math.cos(Math.PI * p)) / 2;
const clamp = (p: number) => (Number.isNaN(p) ? 0 : Math.min(1, Math.max(0, p)));
const number = (value: number) => String(Number(value.toFixed(6)));
const part = (opacity = 1, transform = '', clip = ''): PartFrame => ({ opacity, transform, clip });
const scale = (from: number, to: number, p: number) =>
  p >= 1 && to === 1 ? '' : `scale(${number(lerp(from, to, p))})`;

/** T1–T9, sampled only from normalized engine progress. Pictures are always an opacity-only dissolve. */
export function transitionAFrame(
  kind: TransitionKind,
  progress: number,
  size: Size,
): TransitionPartsFrame | undefined {
  const p = clamp(progress);
  const result: TransitionPartsFrame = {
    pictures: { in: sine(p), out: 1 - sine(p) },
    words: { in: part(sine(p)), out: part(1 - sine(p)) },
    ornaments: { in: part(sine(p)), out: part(1 - sine(p)) },
    lines: [],
    flash: 0,
  };
  const dissolve = (t: number, start: number, duration: number) => {
    const shown = seg(t, start, duration, sine);
    result.pictures = { in: shown, out: 1 - shown };
  };
  switch (kind) {
    case 'dissolve':
      break;
    case 'focus-pull': {
      const t = p * 700;
      const old = seg(t, 0, 360, easeIn);
      const fresh = seg(t, 140, 560, EASE.out);
      dissolve(t, 0, 600);
      result.words = { in: part(fresh, scale(1.025, 1, fresh)), out: part(1 - old, scale(1, 0.985, old)) };
      result.ornaments = { in: part(seg(t, 80, 560, EASE.out)), out: part(1 - seg(t, 0, 400, easeIn)) };
      break;
    }
    case 'line-cascade':
    case 'word-rise': {
      const t = p * (kind === 'line-cascade' ? 620 : 900);
      dissolve(t, 0, 500);
      result.words = { in: part(), out: part(1 - seg(t, 0, 260, easeIn)) };
      result.ornaments = { in: part(seg(t, 120, 500, EASE.out)), out: part(1 - seg(t, 0, 300, easeIn)) };
      break;
    }
    case 'refrain-hold':
      dissolve(p * 670, 0, 560);
      result.words = { in: part(), out: part() };
      break;
    case 'iris': {
      const e = EASE.inOut(p);
      const fresh = EASE.out(p);
      const edge = number(50 * (1 - e));
      const clip = p >= 1 ? '' : `inset(${edge}% ${edge}% ${edge}% ${edge}%)`;
      result.words = {
        in: part(0.4 + 0.6 * fresh, scale(1.06, 1, fresh), clip),
        out: part(1 - 0.6 * e, scale(1, 0.96, e)),
      };
      result.ornaments.in.clip = clip;
      break;
    }
    case 'doors': {
      const t = p * 880;
      const door = seg(t, 0, 800, EASE.inOut);
      const fresh = seg(t, 180, 700, EASE.out);
      const ornament = seg(t, 120, 700, EASE.out);
      result.words = { in: part(fresh, scale(0.94, 1, fresh)), out: part(0) };
      result.ornaments = { in: part(ornament, scale(0.98, 1, ornament)), out: part(0) };
      result.outgoingCopies = [
        part(1, `translateX(${number(-51 * door)}%)`, 'inset(0% 50% 0% 0%)'),
        part(1, `translateX(${number(51 * door)}%)`, 'inset(0% 0% 0% 50%)'),
      ];
      break;
    }
    case 'light-sweep': {
      const t = p * 900;
      const fresh = seg(t, 380, 500, EASE.out);
      dissolve(t, 150, 600);
      result.words = {
        in: part(fresh, fresh >= 1 ? '' : `translateX(${number(-10 * (1 - fresh))}px)`),
        out: part(1 - seg(t, 120, 400, sine)),
      };
      result.ornaments = { in: part(seg(t, 320, 500, EASE.out)), out: part(1 - seg(t, 120, 400, sine)) };
      result.sweep = part(
        p > 0 && p < 1 ? 0.32 : 0,
        `translateX(${number(lerp(-0.4 * size.width, 1.2 * size.width, sine(p)))}px) skewX(-12deg)`,
      );
      break;
    }
    case 'push-in': {
      const t = p * 780;
      const old = seg(t, 0, 420, easeIn);
      const fresh = seg(t, 160, 620, EASE.out);
      const oldOrnament = seg(t, 0, 500, easeIn);
      const freshOrnament = seg(t, 120, 640, EASE.out);
      dissolve(t, 0, 600);
      result.words = { in: part(fresh, scale(0.88, 1, fresh)), out: part(1 - old, scale(1, 1.12, old)) };
      result.ornaments = {
        in: part(freshOrnament, scale(0.96, 1, freshOrnament)),
        out: part(1 - oldOrnament, scale(1, 1.05, oldOrnament)),
      };
      break;
    }
    default:
      return undefined;
  }
  if (p >= 1) {
    result.pictures = { in: 1, out: 0 };
    result.words = { in: part(), out: part(0) };
    result.ornaments = { in: part(), out: part(0) };
    result.outgoingCopies = result.outgoingCopies?.map(() => part(0));
    if (result.sweep) result.sweep = part(0);
  }
  return result;
}

/** Stagger the already shaped line/word wrappers; no letter or grapheme is split by this function. */
export function cascadeUnitFrame(
  kind: 'line-cascade' | 'word-rise',
  index: number,
  count: number,
  progress: number,
): PartFrame {
  const p = clamp(progress);
  const line = kind === 'line-cascade';
  const gap = line ? 110 : 40;
  const duration = line ? 520 : 420;
  const total = 160 + Math.max(0, count - 1) * gap + duration;
  const e = seg(p * total, 160 + index * gap, duration, EASE.out);
  return part(e, e >= 1 ? '' : `translateY(${number((line ? 0.6 : 0.4) * (1 - e))}em)`);
}

/** A shared refrain word never fades or reveals; only its already measured position changes. */
export function refrainWordFrame(progress: number, dx: number, dy: number): PartFrame {
  const e = EASE.inOut(clamp(progress));
  return part(1, e >= 1 ? '' : `translate(${number(dx * (1 - e))}px, ${number(dy * (1 - e))}px)`);
}
