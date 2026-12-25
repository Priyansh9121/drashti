import type { TransitionKind } from '../../../../shared/slides/model';
import type { Size } from '../../../../shared/screens/scaling';
import { cubicBezier, EASE, seg } from './easing';
import { lerp } from '../../../../shared/lerp';
import type { PartFrame, SpeedLineFrame, TransitionPartsFrame } from './transition-parts';

const easeIn = cubicBezier(0.32, 0, 0.67, 0);
const sine = (p: number) => (1 - Math.cos(Math.PI * p)) / 2;
const expoOut = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - 2 ** (-10 * p));
const clamp = (p: number) => (Number.isNaN(p) ? 0 : Math.min(1, Math.max(0, p)));
const number = (value: number) => String(Number(value.toFixed(6)));
const part = (opacity = 1, transform = '', clip = ''): PartFrame => ({ opacity, transform, clip });
const scale = (from: number, to: number, p: number) => {
  const value = lerp(from, to, p);
  return value === 1 ? '' : `scale(${number(value)})`;
};
const shift = (axis: 'X' | 'Y', from: number, to: number, p: number) => {
  const value = lerp(from, to, p);
  return value === 0 ? '' : `translate${axis}(${number(value)}px)`;
};
const orbit = (from: number, to: number, fromScale: number, toScale: number, p: number) => {
  const squash = lerp(fromScale, toScale, p);
  return [shift('X', from, to, p), squash === 1 ? '' : `scaleX(${number(squash)})`].filter(Boolean).join(' ');
};

/** Sharp horizontal rectangles, with stable geometry and no randomness or clock of their own. */
function speedLines(kind: 'whip-pan' | 'speed-line-wipe', t: number, size: Size): SpeedLineFrame[] {
  const whip = kind === 'whip-pan';
  const span = whip ? 300 : 560;
  const length = whip ? 0.3 : 0.35;
  return Array.from({ length: whip ? 9 : 12 }, (_, index) => {
    const width = size.width * (length * 0.6 + ((index * 0.37) % 1) * length);
    const start = (whip ? 80 : 0) + ((index * 23) % 70);
    const e = seg(t, start, span, sine);
    return {
      id: `${kind}-${String(index)}`,
      x: whip ? lerp(size.width + 10, -width - 10, e) : lerp(-width - 10, size.width + 10, e),
      y: (size.height * (12 + ((index * 61.8) % 76))) / 100,
      width,
      height: index % 3 === 0 ? 3 : 1.5,
      opacity: t > start && t < start + span ? 1 : 0,
    };
  });
}

/**
 * The most white a change lays over the picture. On no tone of picture does it add a tenth of full light (0.082 at most,
 * on a middle grey), so however quickly Next is pressed it is never one of the flashes that can do harm
 * (shared/stream/flash.ts):
 * at 0.3 and 0.36 it was, and the hall held both changes to the Fade until 25 Dec.
 */
export const WHITE_LIGHT = 0.16;

/** One linear rise and quadratic fall; the whole pulse fits in its specified window. */
function flash(t: number, start: number, peak: number, up: number, down: number): number {
  if (t <= start || t >= start + up + down) return 0;
  return t < start + up ? (peak * (t - start)) / up : peak * (1 - (t - start - up) / down) ** 2;
}

/** T10–T18 sampled from engine progress only; the shared policy resolves group and local-preference fallbacks. */
export function transitionBFrame(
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
    case 'pull-out': {
      const t = p * 760;
      const old = seg(t, 0, 380, easeIn);
      const fresh = seg(t, 140, 620, EASE.out);
      const oldOrnament = seg(t, 0, 460, easeIn);
      const freshOrnament = seg(t, 100, 640, EASE.out);
      dissolve(t, 0, 600);
      result.words = { in: part(fresh, scale(1.12, 1, fresh)), out: part(1 - old, scale(1, 0.9, old)) };
      result.ornaments = {
        in: part(freshOrnament, scale(1.05, 1, freshOrnament)),
        out: part(1 - oldOrnament, scale(1, 0.96, oldOrnament)),
      };
      break;
    }
    case 'crane-up': {
      const t = p * 960;
      const old = seg(t, 0, 520, easeIn);
      const fresh = seg(t, 200, 760, EASE.out);
      const oldOrnament = seg(t, 0, 560, easeIn);
      const freshOrnament = seg(t, 140, 760, EASE.out);
      dissolve(t, 0, 700);
      result.words = {
        in: part(fresh, shift('Y', 0.2 * size.height, 0, fresh)),
        out: part(1 - old, shift('Y', 0, -0.16 * size.height, old)),
      };
      result.ornaments = {
        in: part(freshOrnament, shift('Y', 0.05 * size.height, 0, freshOrnament)),
        out: part(1 - oldOrnament, shift('Y', 0, -0.05 * size.height, oldOrnament)),
      };
      break;
    }
    case 'parallax-truck': {
      const t = p * 820;
      const old = seg(t, 0, 520, EASE.inOut);
      const fresh = seg(t, 120, 700, EASE.out);
      const oldOrnament = seg(t, 0, 560, EASE.inOut);
      const freshOrnament = seg(t, 80, 700, EASE.out);
      dissolve(t, 0, 600);
      result.words = {
        in: part(fresh, shift('X', 0.14 * size.width, 0, fresh)),
        out: part(1 - old, shift('X', 0, -0.14 * size.width, old)),
      };
      result.ornaments = {
        in: part(freshOrnament, shift('X', 0.05 * size.width, 0, freshOrnament)),
        out: part(1 - oldOrnament, shift('X', 0, -0.05 * size.width, oldOrnament)),
      };
      break;
    }
    case 'whip-pan': {
      const t = p * 620;
      const old = seg(t, 0, 240, easeIn);
      const fresh = seg(t, 180, 420, expoOut);
      const oldOrnament = seg(t, 0, 280, easeIn);
      const freshOrnament = seg(t, 200, 420, expoOut);
      dissolve(t, 80, 320);
      result.words = {
        in: part(fresh, shift('X', 0.4 * size.width, 0, fresh)),
        out: part(1 - old, shift('X', 0, -0.4 * size.width, old)),
      };
      result.ornaments = {
        in: part(freshOrnament, shift('X', 0.12 * size.width, 0, freshOrnament)),
        out: part(1 - oldOrnament, shift('X', 0, -0.12 * size.width, oldOrnament)),
      };
      result.lines = speedLines(kind, t, size);
      break;
    }
    case 'orbit': {
      const t = p * 880;
      const old = seg(t, 0, 480, easeIn);
      const fresh = seg(t, 160, 720, EASE.out);
      const oldOrnament = seg(t, 0, 520, easeIn);
      const freshOrnament = seg(t, 120, 720, EASE.out);
      dissolve(t, 0, 700);
      result.words = {
        in: part(fresh, orbit(0.16 * size.width, 0, 0.78, 1, fresh)),
        out: part(1 - old, orbit(0, -0.16 * size.width, 1, 0.78, old)),
      };
      result.ornaments = {
        in: part(freshOrnament, shift('X', -0.06 * size.width, 0, freshOrnament)),
        out: part(1 - oldOrnament, shift('X', 0, 0.06 * size.width, oldOrnament)),
      };
      break;
    }
    case 'dolly-zoom': {
      const t = p * 1050;
      const old = seg(t, 0, 500, easeIn);
      const fresh = seg(t, 150, 900, EASE.out);
      const oldOrnament = seg(t, 0, 600, easeIn);
      const freshOrnament = seg(t, 100, 900, EASE.out);
      dissolve(t, 0, 700);
      result.words = { in: part(fresh, scale(0.86, 1, fresh)), out: part(1 - old, scale(1, 0.9, old)) };
      result.ornaments = {
        in: part(freshOrnament, scale(1.3, 1, freshOrnament)),
        out: part(1 - oldOrnament, scale(1, 1.25, oldOrnament)),
      };
      break;
    }
    case 'speed-line-wipe': {
      const t = p * 630;
      const edge = seg(t, 0, 560, EASE.inOut);
      const fresh = seg(t, 0, 620, EASE.out);
      const incoming = edge >= 1 ? '' : `inset(0% ${number(100 * (1 - edge))}% 0% 0%)`;
      const outgoing = edge <= 0 ? '' : `inset(0% 0% 0% ${number(100 * edge)}%)`;
      dissolve(t, 0, 560);
      result.words = {
        in: part(1, shift('X', -0.03 * size.width, 0, fresh), incoming),
        out: part(1, '', outgoing),
      };
      result.ornaments = { in: part(1, '', incoming), out: part(1, '', outgoing) };
      result.lines = speedLines(kind, t, size);
      break;
    }
    case 'crash-zoom': {
      const t = p * 420;
      const old = seg(t, 0, 140, easeIn);
      const fresh = seg(t, 60, 340, expoOut);
      const freshOrnament = seg(t, 60, 380, expoOut);
      dissolve(t, 0, 260);
      result.words = { in: part(fresh, scale(1.8, 1, fresh)), out: part(1 - old, scale(1, 0.92, old)) };
      result.ornaments = {
        in: part(freshOrnament, scale(1.25, 1, freshOrnament)),
        out: part(1 - seg(t, 0, 140)),
      };
      result.flash = flash(t, 150, WHITE_LIGHT, 40, 120);
      break;
    }
    case 'impact-cut': {
      const fresh = expoOut(p);
      // It lands, and shakes a little: a hundredth of the slide's height at most, still again by the end.
      const shake = 0.0115 * size.height * Math.sin(p * Math.PI * 6) * (1 - p) ** 2;
      const moved = shake ? `translate(${String(shake)}px, ${String(-0.6 * shake)}px) ` : '';
      result.words = { in: part(1, moved + scale(1.05, 1, fresh)), out: part(0) };
      result.ornaments = { in: part(1, moved + scale(1.02, 1, fresh)), out: part(0) };
      result.flash = flash(p * 300, 0, WHITE_LIGHT, 1, 159);
      break;
    }
    default:
      return undefined;
  }
  if (p >= 1) {
    result.pictures = { in: 1, out: 0 };
    result.words = { in: part(), out: part(0) };
    result.ornaments = { in: part(), out: part(0) };
    result.lines = result.lines.map((line) => ({ ...line, opacity: 0 }));
    result.flash = 0;
  }
  return result;
}
