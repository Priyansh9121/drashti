import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { type LionPose, lionPose } from './lion-acts';
import { lion, lionBox, lionNumber, lionSeen, lionTime } from './lion';
import { PLACES, SHEET } from './lion-places';

/*
 * What is seen of the sleepy lion (made anew in alpha.32): one joke with each of the last ten numbers, the roar and the
 * “hic” after zero, no leap from one picture to the next, and him and the time on a screen of any shape.
 */
const T0 = new Date(2026, 11, 29, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'lion', label },
      timer: {
        id: 't',
        name: '',
        kind: 'countdown',
        durationMs: total,
        targetTime: null,
        allowsOverrun: false,
        startedAt: T0,
        elapsedMs: 0,
      },
      shownAt: T0 - 700,
      style: null,
    },
    T0 + total - left,
    w,
    h,
  );
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;
/** Every number of a pose, by its name. */
function numbers(of: object, before = ''): Map<string, number> {
  const all = new Map<string, number>();
  for (const [name, value] of Object.entries(of) as [string, unknown][])
    if (typeof value === 'number') all.set(before + name, value);
    else if (typeof value === 'object' && value !== null)
      for (const [inner, v] of numbers(value, `${before}${name}.`)) all.set(inner, v);
  return all;
}
const face = (left: number): LionPose['face'] => lionPose(at(left)).face;

describe('sleepy lion', () => {
  it('sleeps in the minutes, strikes himself on the nose, and lies on his back for a while', () => {
    const asleep = lionPose(at(295_000));
    expect(asleep.over).toBe(0);
    expect(Object.values(asleep.face).every((v) => v === 0)).toBe(true);
    // He went up 700 ms before it began: at 11.5 s of each round a paw is on his nose, at 26 s he lies on his back.
    expect(lionPose(at(TOTAL - 10_800)).pawRight.up).toBe(1);
    expect(lionPose(at(TOTAL - 25_300)).over).toBe(1);
  });

  it('has a joke for each of the last ten numbers', () => {
    expect(face(8400).openRight).toBeGreaterThan(0.4);
    expect(face(8400).openLeft).toBe(0);
    expect(Math.min(face(7600).openLeft, face(6900).openRight)).toBeGreaterThan(0.6);
    expect(face(5700).small).toBeGreaterThan(0.9);
    expect(lionPose(at(4100)).bubble.r).toBeGreaterThan(0.7);
    expect(lionPose(at(3900)).bubble.r).toBe(0);
    expect(Math.min(face(3700).openLeft, face(3700).openRight, face(3700).small)).toBe(1);
    expect(face(2500).cross).toBe(1);
    expect(Math.min(face(300).tight, face(300).wide)).toBe(1);
    expect(lionPose(at(300)).pawLeft.up).toBe(1);
  });

  it('fills his cheeks at zero, roars, says “hic”, hides, and beams', () => {
    expect(face(-600).puffed).toBe(1);
    expect(Math.min(face(-1200).wide, face(-1200).cross)).toBe(1);
    expect(Math.min(face(-1700).small, face(-1700).openLeft)).toBe(1);
    expect(lionPose(at(-2300)).pawRight.turn).toBeLessThan(-1.1);
    expect(Math.min(face(-3500).smile, face(-3500).tight)).toBe(1);
    // Then he keeps still.
    expect(lionPose(at(-9000))).toEqual(lionPose(at(-6000)));
  });

  it('moves from one picture to the next without a leap', () => {
    // Wings beat, and what goes off is thrown: all else moves by less in one picture of sixty a second.
    const quick = /^(?:moth|pop|dust|zeds|bubble|tail|breath)|turn$|\.up$|\.tall$/u;
    for (const [from, to] of [
      [282_000, 266_000],
      [61_000, 44_000],
      [12_000, -5000],
    ] as const) {
      let was = numbers(lionPose(at(from)));
      for (let left = from - 16; left > to; left -= 16) {
        const now = numbers(lionPose(at(left)));
        for (const [name, value] of now) {
          if (quick.test(name)) continue;
          const by = name.startsWith('face') ? 0.42 : 0.18;
          expect(Math.abs(value - (was.get(name) ?? value)), `${name} at ${String(left)}`).toBeLessThan(by);
        }
        was = now;
      }
    }
  });

  it('comes near without a leap at ten, and goes back at zero', () => {
    for (const [w, h] of SCREENS) {
      let was = lionSeen(at(10_600, w, h));
      for (let left = 10_584; left > -3000; left -= 16) {
        const now = lionSeen(at(left, w, h));
        const said = `${String(w)} by ${String(h)} at ${String(left)}`;
        expect(Math.abs(now.w - was.w) / was.w, said).toBeLessThan(0.03);
        expect(Math.abs(now.x - was.x) / was.w, said).toBeLessThan(0.03);
        expect(Math.abs(now.y - was.y) / was.h, said).toBeLessThan(0.05);
        was = now;
      }
    }
  });

  it('shows him whole, with the time over him and clear of a label, on a screen of any shape', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        for (const left of [70_000, 7600]) {
          const f = at(left, w, h, label);
          const seen = lionSeen(f);
          const size = w / seen.w;
          // The plain ends below; his face is never cut.
          expect(seen.y + seen.h, said).toBeLessThan(1401);
          expect(seen.y + seen.h, said).toBeGreaterThan(900);
          expect(seen.x, said).toBeLessThan(420);
          expect(seen.x + seen.w, said).toBeGreaterThan(1380);
          const box = left > 10_000 ? lionBox(f) : lionNumber(f);
          expect(box.y + box.h * 0.1, said).toBeGreaterThanOrEqual(label === '' ? 0 : LABEL_FOOT * h);
          // Its foot is on his mane.
          expect(Math.abs(box.y + box.h * 0.9 - (372 - seen.y) * size) / h, said).toBeLessThan(0.05);
          expect(Math.min(box.x, w - box.x - box.w), said).toBeGreaterThan(0);
        }
      }
    const f = at(70_000);
    expect(lionTime(f).map(({ ch }) => ch)).toEqual(['1', ':', '1', '0']);
    expect(lion).toBeTypeOf('function');
  });

  it('has every part on its sheet, none over another', () => {
    const all = Object.values(PLACES);
    all.forEach(([x, y, w, h], i) => {
      expect(Math.min(x, y, SHEET[0] - x - w, SHEET[1] - y - h)).toBeGreaterThanOrEqual(0);
      for (const [ox, oy, ow, oh] of all.slice(i + 1))
        expect(x + w < ox || ox + ow < x || y + h < oy || oy + oh < y).toBe(true);
    });
  });
});
