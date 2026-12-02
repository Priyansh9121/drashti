import { expect, it } from 'vitest';
import { installPictureSeekProbe, type PictureSeekEnvironment } from './picture-seek-probe';

function setup() {
  let now = 100;
  class Media extends EventTarget {
    position = 1;
    writes: unknown[] = [];
    get currentTime() {
      return this.position;
    }
    set currentTime(value: number) {
      this.writes.push(value);
      if (value < 0) throw new Error('native rejection');
      this.position = value;
    }
  }
  class Video extends Media {
    dataset: Record<string, string | undefined> = { bgSlot: 'generated@1' };
    duration = 8;
    playbackRate = 1;
    paused = false;
    seeking = false;
    isConnected = true;
  }
  const identities = new WeakMap<object, number>();
  let next = 0;
  const scope: PictureSeekEnvironment = {
    HTMLMediaElement: Media,
    HTMLVideoElement: Video,
    performance: { now: () => now },
    s5PictureIdentity: (el) => {
      if (!(el instanceof Video)) return 0;
      if (!identities.has(el)) identities.set(el, ++next);
      return identities.get(el) ?? 0;
    },
  };
  installPictureSeekProbe(scope);
  return {
    scope,
    Video,
    Media,
    at: (value: number) => {
      now = value;
    },
  };
}

it('records pre-seek position and full landing cost on the same instance without capping the cost', () => {
  const { scope, Video, at } = setup();
  const el = new Video();
  el.currentTime = 1.2;
  el.seeking = true;
  at(700);
  el.seeking = false;
  el.dispatchEvent(new Event('seeked'));
  const row = scope.s5PictureSeekProbe?.rows[0];
  expect(scope.s5PictureSeekProbe).toMatchObject({ installed: true, errors: 0, dropped: 0 });
  expect(el.writes).toEqual([1.2]);
  expect(row).toMatchObject({
    element: 1,
    before: 1,
    target: 1.2,
    mono: 100,
    finishedMono: 700,
    closedBy: 'seeked',
    supersededMono: null,
    threw: false,
  });
  expect((row?.finishedMono ?? 0) - (row?.mono ?? 0)).toBe(600);
});

it('does not mistake a superseded request or an immediately repeated seek for a completed landing', () => {
  const { scope, Video, at } = setup();
  const el = new Video();
  el.currentTime = 2;
  el.seeking = true;
  at(200);
  el.currentTime = 3;
  el.dispatchEvent(new Event('seeked'));
  expect(scope.s5PictureSeekProbe?.rows.map((r) => r.finishedMono)).toEqual([null, null]);
  at(500);
  el.seeking = false;
  el.isConnected = false;
  el.dispatchEvent(new Event('seeked'));
  expect(scope.s5PictureSeekProbe?.rows.map((r) => [r.supersededMono, r.finishedMono])).toEqual([
    [200, null],
    [null, 500],
  ]);
});

it('leaves non-picture setters and native errors intact; slot-key reuse has distinct instance identity', () => {
  const { scope, Video, Media } = setup();
  const audio = new Media();
  audio.currentTime = 4;
  expect(audio.writes).toEqual([4]);
  expect(scope.s5PictureSeekProbe?.rows).toEqual([]);
  const a = new Video(),
    b = new Video();
  a.currentTime = 2;
  expect(() => {
    b.currentTime = -1;
  }).toThrow('native rejection');
  expect(b.writes).toEqual([-1]);
  expect(scope.s5PictureSeekProbe?.rows.map((r) => [r.element, r.threw])).toEqual([
    [1, false],
    [2, true],
  ]);
});

it('retains an in-flight landing when a later native setter rejects its value', () => {
  const { scope, Video, at } = setup();
  const el = new Video();
  el.currentTime = 2;
  el.seeking = true;
  at(200);
  expect(() => {
    el.currentTime = -1;
  }).toThrow('native rejection');
  at(500);
  el.seeking = false;
  el.dispatchEvent(new Event('seeked'));
  expect(scope.s5PictureSeekProbe?.rows.map((r) => [r.threw, r.supersededMono, r.finishedMono])).toEqual([
    [false, null, 500],
    [true, null, null],
  ]);
});
