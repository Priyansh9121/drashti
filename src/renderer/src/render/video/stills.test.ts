import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Stills from './stills';

const show = vi.hoisted(() => ({ up: false, changed: [] as (() => void)[] }));
vi.mock('../../engine/show-up', () => ({ showUpNow31: () => show.up }));
vi.mock('../../engine/engine-store', () => ({
  useEngine: { subscribe: (told: () => void) => show.changed.push(told) },
}));
const hands = vi.hoisted(() => ({ letGo: [] as (() => void)[], busy: false }));
vi.mock('../warm-up/hands-off', () => ({
  handsOff: () =>
    hands.busy ? new Promise<void>((resolve) => hands.letGo.push(resolve)) : Promise.resolve(),
}));
vi.mock('./media-attempts', () => ({
  mediaReadyVersion: () => 0,
  subscribeMediaReady: () => () => undefined,
}));

/** A video that says each thing it is asked for a moment later; lit from `litFrom` seconds on, or not to be read. */
let litFrom = 0;
let broken = false;
const looked: number[] = [];
class Video extends EventTarget {
  duration = 100;
  readyState = 2;
  videoWidth = 40;
  videoHeight = 20;
  error = null;
  private at = 0;
  private say(event: string) {
    queueMicrotask(() => this.dispatchEvent(new Event(event)));
  }
  set src(_: string) {
    this.say(broken ? 'error' : 'loadedmetadata');
  }
  get currentTime() {
    return this.at;
  }
  set currentTime(to: number) {
    this.at = to;
    looked.push(to);
    this.say('seeked');
  }
  pause = vi.fn();
  load = vi.fn();
  removeAttribute = vi.fn();
}

const drawnAt = (at: number) => ({ at, data: new Uint8ClampedArray(3200).fill(at >= litFrom ? 200 : 0) });
let kept: number[] = [];
const saveStill = vi.fn((_id: string, _jpeg: Uint8Array) => Promise.resolve({ ok: true }));
let stills: typeof Stills;

const settled = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 5));
};

beforeEach(async () => {
  vi.resetModules();
  show.up = false;
  Object.assign(hands, { letGo: [], busy: false });
  litFrom = 0;
  broken = false;
  looked.length = 0;
  kept = [];
  saveStill.mockClear();
  vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  vi.stubGlobal('window', { drashti: { media: { saveStill } } });
  vi.stubGlobal('document', {
    createElement: (kind: string) => {
      if (kind === 'video') return new Video();
      let there = 0;
      const ctx = {
        drawImage: (from: Video) => (there = from.currentTime),
        getImageData: () => drawnAt(there),
        putImageData: (picture: { at: number }) => (there = picture.at),
      };
      return {
        getContext: () => ctx,
        toBlob: (done: (blob: Blob) => void) => {
          kept.push(there);
          done(new Blob(['placeholder']));
        },
      };
    },
  });
  stills = await import('./stills');
});

afterEach(() => vi.unstubAllGlobals());

describe('a video’s still', () => {
  it('is its usual frame where that is a picture', async () => {
    stills.requestStill('placeholder');
    await settled();
    expect(looked).toEqual([2]);
    expect(kept).toEqual([2]);
  });

  it('is taken further in where the usual frame is black, and is the lightest there is in a black video', async () => {
    litFrom = 10;
    stills.requestStill('placeholder-dark-start');
    await settled();
    expect(looked).toEqual([2, 5, 15]);
    expect(kept).toEqual([15]);
    litFrom = 1000;
    stills.requestStill('placeholder-dark');
    await settled();
    expect(kept).toEqual([15, 2]);
  });

  it('asked for by a list waits until nobody presses, unless it is wanted elsewhere at once', async () => {
    hands.busy = true;
    stills.requestStill('placeholder-listed', 0, true);
    stills.requestStill('placeholder-listed-too', 0, true);
    await settled();
    expect(saveStill).not.toHaveBeenCalled();
    stills.requestStill('placeholder-listed-too');
    await settled();
    expect(saveStill.mock.calls.map(([id]) => id)).toEqual(['placeholder-listed-too']);
    hands.busy = false;
    for (const letGo of hands.letGo) letGo();
    await settled();
    expect(saveStill).toHaveBeenCalledTimes(2);
  });

  it('that failed beside a show is made once the show is over, and a file with no picture is let be after a few times', async () => {
    show.up = true;
    broken = true;
    stills.requestStill('placeholder-beside');
    await settled();
    expect(saveStill).not.toHaveBeenCalled();
    broken = false;
    show.up = false;
    for (const told of show.changed) told();
    await settled();
    expect(saveStill).toHaveBeenCalledOnce();

    broken = true;
    stills.requestStill('placeholder-broken');
    for (let i = 0; i < 10; i++) {
      await settled();
      stills.stillWantedAgain('placeholder-broken');
    }
    await settled();
    expect(saveStill).toHaveBeenCalledOnce();
  });

  it('is made again for a file that was changed, as soon as the new one is found to have none', async () => {
    stills.requestStill('placeholder-changed');
    await settled();
    stills.requestStill('placeholder-changed');
    await settled();
    expect(saveStill).toHaveBeenCalledOnce();
    stills.refreshStill('placeholder-changed');
    // As the thumbnail says it of the still it asked for, whichever number that has.
    for (let version = 1; version < 20; version++) stills.requestStill('placeholder-changed', version);
    await settled();
    expect(saveStill).toHaveBeenCalledTimes(2);
  });
});
