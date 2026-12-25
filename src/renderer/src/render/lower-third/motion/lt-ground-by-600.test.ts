import { describe, expect, it } from 'vitest';
import { layersReadOverAnything29 } from '../../../../../shared/lower-thirds/lifecycle/lower-third-band-floor';
import { reviewedLowerThird } from '../../../../../shared/lower-thirds/lower-third';
import { mergeReviewedNative29, reviewedFrame } from '../../../../../shared/lower-thirds/lower-third-frame';
import { groundUnder, paintedLook29 } from '../../../../../shared/lower-thirds/templates/lower-third-styles';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdLook,
} from '../../../../../shared/lower-thirds/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../../../../shared/lower-thirds/motion/kit';
import { sampleLtContext29 } from '../../../../../shared/lower-thirds/motion/kit/conformance';
import { ltPaintedPanel29 } from './lt-painted-panel';

/*
 * The owner's "words readable by 600 ms", as the lead ruled it for alpha.29 (BAND 4b, the 600 ms gate): from 600 ms
 * after the Take, the ground under the words holds every word that is shown, at both ends of the slider. A word still
 * arriving by design passes once its ground holds; a panel still fading in under words already shown does not.
 *
 * Timed as LowerThirdDrawing's frame loop times it: the in's length is the motion's own where it draws its in, else the
 * reviewed item's; the reviewed pose at the same share of its own in; the motion's frame over it where it draws the
 * phase (mergeReviewedNative29); the box's fade on every part. The ground is the band's panel as painted at that
 * moment: the painted look's layers (paintedLook29) at the panel's opacity then. Items that paint no ground (the
 * underlines, hairline-centre: they read on the picture) are the owner's design; plate-shutter's ground is its scene's
 * plane, whose cover of the words the BAND probe's gate measures. double-hairline is late by the lead's ruling for alpha.29
 * (its approved pose is kept): its ground holds from the times pinned below, and its fix is an alpha.30 note (its panel's
 * seg 0.45-0.8 to 0.45-0.65, at rest by 585 ms). Placeholder words only.
 */

const GATE_MS = 600;
const ctx = sampleLtContext29({ movement: 'bold' });
const UNITS = 6;

const LOOKS: readonly [string, LowerThirdLook][] = [
  ['the slider’s minimum', { ...DEFAULT_LOWER_THIRD_LOOK, bandOpacity: 0 }],
  ['85%', { ...DEFAULT_LOWER_THIRD_LOOK, bandOpacity: 0.85 }],
  [
    'dark words on a white band, the minimum',
    { ...DEFAULT_LOWER_THIRD_LOOK, band: '#ffffff', text: '#111111', bandOpacity: 0 },
  ],
];

interface Moment {
  phase: 'in' | 'still';
  t: number;
  panel: number;
  shown: [number, number];
}

/** The item's panel and words at T ms from the Take, as the drawing draws them. */
function at(id: string, T: number): Moment {
  const motion = ltMotion29(id);
  const item = reviewedLowerThird(id);
  if (!motion || !item) throw new Error(`Expected ${id}`);
  const owns = motion.owns.includes('in');
  const length = owns ? motion.inMs : item.inMs;
  const phase = T < length ? 'in' : 'still';
  const t = phase === 'in' ? T : T - length;
  const reviewedAt = phase === 'in' && owns ? (t * item.inMs) / length : t;
  const reviewed = reviewedFrame(item, phase, reviewedAt, UNITS, 'bold');
  const own = motion.owns.includes(phase) ? motion.frame(phase, t, ctx) : null;
  const frame = own ? mergeReviewedNative29(reviewed, own.native) : reviewed;
  const box = frame.box.opacity;
  const line = (n: number) => {
    let unit = 0;
    for (let i = 0; i < UNITS; i++)
      unit = Math.max(unit, frame.unit(i, { line: n, index: i, count: UNITS }).opacity);
    return (frame.reviewed?.words(n).opacity ?? 1) * box * unit;
  };
  return { phase, t, panel: (frame.panel ? frame.panel.opacity : 0) * box, shown: [line(0), line(1)] };
}

const restPanel = (id: string) => at(id, 60_000).panel;
const paintedAtRest = (id: string) => {
  const motion = ltMotion29(id) ?? null;
  return ltPaintedPanel29(reviewedLowerThird(id)?.pose(1), motion, ctx, motion ? motion.scene(ctx) : null);
};
const gated = ltMotionIds29().filter((id) => paintedAtRest(id) > 0 && restPanel(id) > 0);

/** From when, after the Take, the ground holds every word shown, for good (through the in and 600 ms of the still). */
function heldFrom(id: string, look: LowerThirdLook): number {
  const motion = ltMotion29(id);
  const item = reviewedLowerThird(id);
  if (!motion || !item) throw new Error(`Expected ${id}`);
  const drawn = paintedLook29(look, paintedAtRest(id));
  const landing = motion.owns.includes('in') ? motion.inMs : item.inMs;
  let from = 0;
  for (let T = 0; T <= landing + GATE_MS; T += 10) {
    const now = at(id, T);
    const weak = ([0, 1] as const).some(
      (n) => now.shown[n] > 0 && !layersReadOverAnything29(look.text, groundUnder(drawn, n, now.panel) ?? []),
    );
    if (weak) from = T + 10;
  }
  return from;
}

/** The lead's ruling for alpha.29: late, its approved pose kept; the times its ground holds from, as measured. */
const LATE_29: Readonly<Record<string, readonly number[]>> = { 'double-hairline': [720, 670, 720] };

describe('the 600 ms gate: from 600 ms after the Take, the ground holds every word that is shown', () => {
  it('covers every alpha.29 item with a panel; the ones without are the owner’s look', () => {
    expect(ltMotionIds29().filter((id) => !gated.includes(id))).toEqual([
      'hairline-centre',
      'plate-shutter',
      'underline-dual',
      'underline-ink',
      'underline-sweep',
    ]);
  });

  LOOKS.forEach(([name, look], index) =>
    it(`holds at ${name}`, () => {
      const late = Object.fromEntries(
        gated
          .map((id) => [id, heldFrom(id, look)] as const)
          .filter(([id, ms]) => ms > GATE_MS || id in LATE_29),
      );
      expect(late).toEqual(Object.fromEntries(Object.entries(LATE_29).map(([id, ms]) => [id, ms[index]])));
    }),
  );
});
