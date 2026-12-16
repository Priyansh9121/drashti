import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepLastFrames } from './KeptVideo';

/*
 * A video input's kept picture is taken without ever holding up its page (alpha.29, the lead's ruling of 16 Dec on
 * video-input.spec.ts:191): on GitHub's Mac the hall's screen drew the camera into a 2D canvas each second, that draw
 * waited 6 to 8 s on the GPU as the stream began its 1920 × 1080 capture, and the watchdog killed the screen as stuck
 * (run 49657544787, "hung (no report for 8 s); its JavaScript: at copy"). A keep now asks for the frame and is handed it
 * later; the page goes on meanwhile. What shows, and when, is as before.
 */

class FakeBitmap {
  closed = false;
  constructor(
    readonly name: string,
    readonly width = 1280,
    readonly height = 720,
  ) {}
  close(): void {
    this.closed = true;
  }
}

class FakeVideo {
  videoWidth = 1280;
  videoHeight = 720;
  private nextHandle = 1;
  readonly callbacks = new Map<number, (now: number) => void>();
  requestVideoFrameCallback(callback: (now: number) => void): number {
    const handle = this.nextHandle++;
    this.callbacks.set(handle, callback);
    return handle;
  }
  cancelVideoFrameCallback(handle: number): void {
    this.callbacks.delete(handle);
  }
  /** The next frame is presented at `now`. */
  frame(now: number): void {
    const due = [...this.callbacks.values()];
    this.callbacks.clear();
    for (const callback of due) callback(now);
  }
}

/** Every 2D draw on every canvas, by what it drew from. */
const drawnFrom: unknown[] = [];

class FakeCanvas {
  width = 0;
  height = 0;
  /** What it was handed to show, in order. */
  readonly shown: FakeBitmap[] = [];
  getContext(kind: string): unknown {
    if (kind === 'bitmaprenderer')
      return {
        transferFromImageBitmap: (bitmap: FakeBitmap) => {
          this.shown.push(bitmap);
        },
      };
    if (kind === '2d')
      return {
        drawImage: (source: unknown) => {
          drawnFrom.push(source);
        },
      };
    return null;
  }
}

interface Ask {
  source: unknown;
  resolve: (bitmap: FakeBitmap) => void;
  reject: (why: Error) => void;
}

/** Each createImageBitmap asked for, answered only when a test says. */
let asks: Ask[] = [];

beforeEach(() => {
  asks = [];
  drawnFrom.length = 0;
  vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
  vi.stubGlobal(
    'createImageBitmap',
    (source: unknown) =>
      new Promise<FakeBitmap>((resolve, reject) => {
        asks.push({ source, resolve, reject });
      }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const live = () => ({ readyState: 'live', muted: false });

function keeping(track: { readyState: string; muted: boolean } | undefined = live()) {
  const video = new FakeVideo();
  const canvas = new FakeCanvas();
  const stop = keepLastFrames(
    video as unknown as HTMLVideoElement,
    canvas as unknown as HTMLCanvasElement,
    track as unknown as MediaStreamTrack | undefined,
  );
  return { video, canvas, stop };
}

/** Answer every ask still open, each with a bitmap named for it. */
async function answer(prefix: string): Promise<FakeBitmap[]> {
  const open = asks;
  asks = [];
  const made = open.map((_, i) => new FakeBitmap(`${prefix}${String(i + 1)}`));
  open.forEach((ask, i) => {
    const bitmap = made[i];
    if (bitmap) ask.resolve(bitmap);
  });
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((done) => setImmediate(done));
  return made;
}

describe('a video input’s kept picture never holds up its page', () => {
  it('asks for the frame and never draws the video on the page’s own thread; its frame callback is back at once', () => {
    const { video } = keeping();
    video.frame(0);
    // Nothing drawn from the video there and then: that draw is what waited on the GPU.
    expect(drawnFrom).not.toContain(video);
    expect(asks.length).toBeGreaterThan(0);
    for (const ask of asks) expect(ask.source).toBe(video);
    // The next frame is asked for at once, the copy still not answered.
    expect(video.callbacks.size).toBe(1);
  });

  it('while a keep is still being taken, under 3 s, no other starts and the frames go on (a GPU slow to answer)', () => {
    const { video } = keeping();
    video.frame(0);
    const asked = asks.length;
    // From 3 s it lapses: the next case.
    for (const now of [1000, 2500, 2999]) {
      video.frame(now);
      expect(video.callbacks.size).toBe(1);
    }
    expect(asks.length).toBe(asked);
    expect(drawnFrom).not.toContain(video);
  });

  it('shows what it did before: the first copy at once, then the copy taken a second before the newest', async () => {
    const { video, canvas } = keeping();
    video.frame(0);
    const [first] = await answer('a');
    expect(canvas.shown).toHaveLength(1);
    expect(canvas.width).toBe(1280);
    expect(canvas.height).toBe(720);
    // Under a second since the last: none taken.
    video.frame(500);
    expect(asks).toHaveLength(0);
    video.frame(1000);
    expect(asks).toHaveLength(1);
    const [second] = await answer('b');
    // The copy a second older shows; the newest is held back.
    expect(canvas.shown).toHaveLength(2);
    expect(canvas.shown[1]?.name).not.toBe(second?.name);
    expect(canvas.shown[1]?.name.startsWith('a')).toBe(true);
    video.frame(2000);
    await answer('c');
    expect(canvas.shown.at(-1)).toBe(second);
    expect(first?.name).toBe('a1');
  });

  it('takes nothing while its frames are paused, before it has a picture, or once it has ended', () => {
    const track = { readyState: 'live', muted: true };
    const { video } = keeping(track);
    video.frame(0);
    expect(asks).toHaveLength(0);
    expect(video.callbacks.size).toBe(1);
    track.muted = false;
    video.videoWidth = 0;
    video.frame(1000);
    expect(asks).toHaveLength(0);
    expect(video.callbacks.size).toBe(1);
    track.readyState = 'ended';
    video.videoWidth = 1280;
    video.frame(2000);
    expect(asks).toHaveLength(0);
    // Ended: its video shows black from now, and the copies keep what came before.
    expect(video.callbacks.size).toBe(0);
  });

  it('stopped, a frame still being taken is let go unseen, as is the newest copy', async () => {
    const { video, canvas, stop } = keeping();
    video.frame(0);
    await answer('a');
    const shownBefore = canvas.shown.length;
    video.frame(1000);
    stop();
    expect(video.callbacks.size).toBe(0);
    const late = await answer('b');
    expect(canvas.shown).toHaveLength(shownBefore);
    for (const bitmap of late) expect(bitmap.closed).toBe(true);
  });

  it('a frame it could not be given is skipped: the next second takes one again', async () => {
    const { video, canvas } = keeping();
    video.frame(0);
    for (const ask of asks.splice(0)) ask.reject(new Error('InvalidStateError'));
    await new Promise((done) => setImmediate(done));
    expect(canvas.shown).toHaveLength(0);
    video.frame(1000);
    expect(asks.length).toBeGreaterThan(0);
  });

  it('a keep not answered in 3 s lapses: the next frame asks again, and a lapsed copy that comes is let go unseen', async () => {
    const said = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );
    const { video, canvas } = keeping();
    video.frame(0);
    const lapsed = asks.splice(0);
    expect(lapsed.length).toBeGreaterThan(0);
    video.frame(2999);
    expect(asks).toHaveLength(0);
    video.frame(3000);
    // Asked again, as at the first (nothing kept yet), and the frames go on.
    expect(asks).toHaveLength(lapsed.length);
    expect(video.callbacks.size).toBe(1);
    // The lapsed copies come at last: let go, never shown, and the ask now live is still awaited.
    const late = lapsed.map((ask, i) => {
      const bitmap = new FakeBitmap(`late${String(i + 1)}`);
      ask.resolve(bitmap);
      return bitmap;
    });
    await new Promise((done) => setImmediate(done));
    expect(canvas.shown).toHaveLength(0);
    for (const bitmap of late) expect(bitmap.closed).toBe(true);
    video.frame(4500);
    expect(asks).toHaveLength(lapsed.length);
    const [kept] = await answer('a');
    expect(canvas.shown).toHaveLength(1);
    // A GPU that never answers again: every 3 s the next frame asks once more, each lapsed copy is let go when it
    // comes, and only the live one counts; nothing is logged, however many frames.
    for (let now = 5000; now <= 20000; now += 250) video.frame(now);
    expect(asks).toHaveLength(6);
    const answered = await answer('b');
    for (const bitmap of answered.slice(0, -1)) expect(bitmap.closed).toBe(true);
    expect(answered.at(-1)?.closed).toBe(false);
    expect(canvas.shown).toHaveLength(2);
    expect(canvas.shown[1]).toBe(kept);
    for (const spy of said) expect(spy).not.toHaveBeenCalled();
  });

  it('a canvas that cannot be handed copies (it holds another kind of context) lets each go, none left over', async () => {
    const { video, canvas, stop } = keeping();
    canvas.getContext = () => null;
    video.frame(0);
    const first = await answer('a');
    video.frame(1000);
    const second = await answer('b');
    const made = [...first, ...second];
    expect(canvas.shown).toHaveLength(0);
    // Not resized either: that would clear what its own context holds.
    expect(canvas.width).toBe(0);
    // Each let go as it would have been shown; the newest as the keep stops.
    for (const bitmap of made.slice(0, -1)) expect(bitmap.closed).toBe(true);
    stop();
    for (const bitmap of made) expect(bitmap.closed).toBe(true);
  });
});
