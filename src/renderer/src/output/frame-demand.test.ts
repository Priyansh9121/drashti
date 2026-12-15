import { describe, expect, it } from 'vitest';
import { FRAMES_BEFORE_SLEEP, hearFrameAsks, lateFrameCounter, type FrameSource } from './frame-demand';

/* The output's late-frame count asks for frames only while frames are wanted (sc-pout, alpha.29). */

/** A page's frames by hand: `frame(at)` runs every tick asked for, at that time. */
function frames() {
  let now = 0;
  let id = 0;
  const asked = new Map<number, FrameRequestCallback>();
  const source: FrameSource = {
    request: (tick) => {
      id++;
      asked.set(id, tick);
      return id;
    },
    cancel: (i) => {
      asked.delete(i);
    },
    now: () => now,
  };
  return {
    source,
    pending: () => asked.size,
    at: (t: number) => {
      now = t;
    },
    frame: (t: number) => {
      now = t;
      const due = [...asked.values()];
      asked.clear();
      for (const tick of due) tick(t);
    },
  };
}

describe('the late-frame count while frames are wanted', () => {
  it('asks for no frame until woken, and sleeps a few frames after the last ask', () => {
    const f = frames();
    const counter = lateFrameCounter(f.source, 1000 / 60, () => undefined);
    expect(counter.asleep()).toBe(true);
    expect(f.pending()).toBe(0);
    counter.wake();
    expect(f.pending()).toBe(1);
    let t = 0;
    // The wake's own frame, then FRAMES_BEFORE_SLEEP with no ask.
    for (let i = 0; i <= FRAMES_BEFORE_SLEEP; i++) {
      expect(counter.asleep()).toBe(false);
      t += 16.7;
      f.frame(t);
    }
    expect(counter.asleep()).toBe(true);
    expect(f.pending()).toBe(0);
  });

  it('keeps looking while something asks every frame, and counts the late ones only', () => {
    const f = frames();
    const late: number[] = [];
    const counter = lateFrameCounter(f.source, 1000 / 60, (at) => late.push(at));
    counter.wake();
    const times = [16.7, 33.4, 50.1, 100, 116.7, 2000, 2016.7];
    for (const t of times) {
      counter.wake();
      f.frame(t);
    }
    // 50.1 -> 100 is late; 116.7 -> 2000 is over a second (a window nobody sees): not counted.
    expect(late).toEqual([100]);
    expect(counter.asleep()).toBe(false);
  });

  it('times the first frame after a wake from the wake: a revision that took long to draw is late', () => {
    const f = frames();
    const late: number[] = [];
    const counter = lateFrameCounter(f.source, 1000 / 60, (at) => late.push(at));
    f.at(500);
    counter.wake();
    f.frame(560);
    expect(late).toEqual([560]);
    f.frame(576.7);
    expect(late).toEqual([560]);
  });

  it('stops for good, its frame given back', () => {
    const f = frames();
    const counter = lateFrameCounter(f.source, 1000 / 60, () => undefined);
    counter.wake();
    counter.stop();
    expect(f.pending()).toBe(0);
    counter.wake();
    expect(f.pending()).toBe(0);
  });
});

describe('hearing every ask for a frame on the page', () => {
  it('hears each ask before passing it on, and gives the page its own back', () => {
    const passed: FrameRequestCallback[] = [];
    const page = {
      requestAnimationFrame: (tick: FrameRequestCallback) => {
        passed.push(tick);
        return passed.length;
      },
    };
    const original = page.requestAnimationFrame;
    let heard = 0;
    const asks = hearFrameAsks(page, () => {
      heard++;
    });
    const tick = () => undefined;
    expect(page.requestAnimationFrame(tick)).toBe(1);
    expect(heard).toBe(1);
    // The counter's own asks go unheard.
    expect(asks.own(tick)).toBe(2);
    expect(heard).toBe(1);
    expect(passed).toEqual([tick, tick]);
    asks.undo();
    expect(page.requestAnimationFrame).toBe(original);
  });
});
