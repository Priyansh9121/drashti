import { describe, expect, it } from 'vitest';
import type { PipLayer } from '../../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../../shared/pip/pip';
import { builtInPipLayout, type PipLayout } from '../../../../shared/pip/pip-layouts';
import { pipRect, pipRunAt } from './pip';
import { pipLayoutFrameAt, pipShowTransform } from './pip-layout';

/*
 * P10 (alpha.28): a screen draws the box up in its layout. The slides (the show, as the main picture draws it) sit in
 * their box, made smaller whole, and the box's own picture in its; going up they glide from the whole screen into
 * their boxes, and back as it goes; a Swap or another layout glides both boxes to their new places. A box with no
 * layout (Slides big) is drawn as it always was: nothing here touches it.
 */

const HD = { width: 1920, height: 1080 };
const SIDE = builtInPipLayout('side-by-side');
const BIG = builtInPipLayout('speaker-big');
const FULL = { x: 0, y: 0, width: 1920, height: 1080 };

const up = (layout: PipLayout | undefined, extra: Partial<PipLayer> = {}): PipLayer => ({
  source: { kind: 'input', inputId: 'in-1', name: 'Input 1', device: 'Placeholder capture device' },
  place: DEFAULT_PIP_PLACE,
  swapped: false,
  shownAt: 1000,
  ...(layout ? { layout } : {}),
  ...extra,
});

describe('a box with no layout (Slides big)', () => {
  it('is drawn as it always was: no layout frame at any moment', () => {
    const layer = up(undefined);
    for (const now of [1000, 1100, 5000])
      expect(pipLayoutFrameAt(pipRunAt(layer, null, 'calm', now, HD), now, HD)).toBeNull();
    const swapped = up(undefined, {
      swapped: true,
      changed: { at: 5000, place: DEFAULT_PIP_PLACE, swapped: false },
    });
    expect(pipLayoutFrameAt(pipRunAt(swapped, null, 'calm', 5100, HD), 5100, HD)).toBeNull();
  });
});

describe('a box in a layout, still', () => {
  it('puts the slides and the box’s picture in their boxes, the box in front, over the layout’s colour', () => {
    const run = pipRunAt(up(SIDE), null, 'calm', 9000, HD);
    expect(run.phase).toBe('still');
    const f = pipLayoutFrameAt(run, 9000, HD);
    expect(f).toMatchObject({
      show: { x: 38, y: 205, width: 1190, height: 670 },
      box: { x: 1267, y: 270, width: 614, height: 540 },
      front: 'speaker',
      background: '#000000',
      showLook: { border: true, rounded: true },
      boxLook: { border: true, rounded: true },
    });
    expect(f?.boxPose).toMatchObject({ opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1 });
  });

  it('Speaker big has the speaker whole behind and the slides in front, small; swapped, the other way', () => {
    const f = pipLayoutFrameAt(pipRunAt(up(BIG), null, 'calm', 9000, HD), 9000, HD);
    expect(f?.box).toEqual(FULL);
    expect(f?.front).toBe('slides');
    expect(f?.show.width).toBe(640);
    const s = pipLayoutFrameAt(pipRunAt(up(BIG, { swapped: true }), null, 'calm', 9000, HD), 9000, HD);
    expect(s?.show).toEqual(FULL);
    expect(s?.box.width).toBe(640);
    expect(s?.front).toBe('speaker');
  });
});

describe('going up and coming off in a layout', () => {
  it('the slides glide from the whole screen into their box as the box comes in, and back as it goes', () => {
    const layer = up(SIDE);
    const start = pipLayoutFrameAt(pipRunAt(layer, null, 'calm', 1000, HD), 1000, HD);
    expect(start?.show).toEqual(FULL);
    expect(start?.boxPose.opacity).toBe(0);
    const mid = pipLayoutFrameAt(pipRunAt(layer, null, 'calm', 1150, HD), 1150, HD);
    expect(mid?.show.width).toBeGreaterThan(1190);
    expect(mid?.show.width).toBeLessThan(1920);
    const end = pipLayoutFrameAt(pipRunAt(layer, null, 'calm', 1300, HD), 1300, HD);
    expect(end?.show).toMatchObject({ width: 1190 });
    // Taken off at 2000: back to the whole screen by the end of its out, the box gone.
    const off = { layer, at: 2000 };
    const going = pipLayoutFrameAt(pipRunAt(null, off, 'calm', 2000, HD), 2000, HD);
    expect(going?.show).toMatchObject({ width: 1190 });
    const gone = pipLayoutFrameAt(pipRunAt(null, off, 'calm', 2249, HD), 2249, HD);
    expect(gone?.show.width).toBeGreaterThan(1900);
    expect(pipLayoutFrameAt(pipRunAt(null, off, 'calm', 2300, HD), 2300, HD)).toBeNull();
  });
});

describe('a Swap or another layout', () => {
  it('runs as a glide of both boxes from where they were to where they go, the front changing halfway', () => {
    const layer = up(BIG, {
      swapped: true,
      changed: { at: 5000, place: DEFAULT_PIP_PLACE, swapped: false, layout: BIG },
    });
    const run = pipRunAt(layer, null, 'calm', 5000, HD);
    expect(run.phase).toBe('swap');
    expect(run.length).toBe(400);
    const at = (now: number) => pipLayoutFrameAt(pipRunAt(layer, null, 'calm', now, HD), now, HD);
    expect(at(5000)?.show.width).toBe(640);
    expect(at(5000)?.front).toBe('slides');
    // The box laid out where it goes (small), drawn where it was (whole) by its pose.
    expect(at(5000)?.box.width).toBe(640);
    expect(at(5000)?.boxPose).toMatchObject({ x: -1237, scaleX: 3, origin: 'top-left', opacity: 1 });
    expect(at(5250)?.front).toBe('speaker');
    expect(at(5400)?.show).toEqual(FULL);
    expect(at(5400)?.boxPose).toMatchObject({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
  });

  it('a box moved into a layout from none glides from its own place, the slides from the whole screen', () => {
    const layer = up(SIDE, { changed: { at: 5000, place: DEFAULT_PIP_PLACE, swapped: false } });
    const run = pipRunAt(layer, null, 'calm', 5000, HD);
    expect(run.phase).toBe('move');
    expect(run.from?.layout).toBeUndefined();
    const first = pipLayoutFrameAt(run, 5000, HD);
    expect(first?.show).toEqual(FULL);
    const was = pipRect(DEFAULT_PIP_PLACE, HD);
    expect(first?.box).toMatchObject({ x: 1267, y: 270 });
    expect(first?.boxPose).toMatchObject({ x: was.x - 1267, y: was.y - 270 });
    // And back to none: from its layout to its own place; the frame ends when the glide does.
    const back = up(undefined, {
      changed: { at: 7000, place: DEFAULT_PIP_PLACE, swapped: false, layout: SIDE },
    });
    const r = pipRunAt(back, null, 'calm', 7000, HD);
    expect(r.phase).toBe('move');
    expect(pipLayoutFrameAt(r, 7000, HD)?.show).toMatchObject({ width: 1190 });
    expect(pipLayoutFrameAt(r, 7000, HD)?.box).toEqual(pipRect(DEFAULT_PIP_PLACE, HD));
    expect(pipLayoutFrameAt(pipRunAt(back, null, 'calm', 7400, HD), 7400, HD)).toBeNull();
  });
});

describe('the slides made smaller in their box', () => {
  it('are whole and in the middle of a box of another shape (never cut), at one scale', () => {
    expect(pipShowTransform({ x: 100, y: 50, width: 960, height: 540 }, HD)).toEqual({
      x: 100,
      y: 50,
      scale: 0.5,
    });
    expect(pipShowTransform({ x: 0, y: 0, width: 960, height: 1080 }, HD)).toEqual({
      x: 0,
      y: 270,
      scale: 0.5,
    });
    expect(pipShowTransform(FULL, HD)).toEqual({ x: 0, y: 0, scale: 1 });
  });
});
