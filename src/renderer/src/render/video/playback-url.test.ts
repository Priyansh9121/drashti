import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
import { setClockOffset } from '../timer/clock';
import { startPlayback } from './playback';

/*
 * The video on the screens on a phone (alpha.28, a28-phone-4k): played from its own file through the link made for the
 * phone, by the same playback as every screen's, so it keeps the hall's place by the engine's clock as the phone knows
 * it (its offset from Main's), and follows a pause and a move on the time bar. A stand-in element on the test's clock.
 */

class Media extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  error = null;
  playbackRate = 1;
  readonly ended = false;
  readonly tagName = 'VIDEO';
  private source: string | null = null;
  private stopped = true;
  private time = 0;

  get paused(): boolean {
    return this.stopped;
  }

  get currentTime(): number {
    return this.time;
  }

  set currentTime(value: number) {
    this.time = value;
    this.seeking = true;
    setTimeout(() => {
      this.seeking = false;
      this.dispatchEvent(new Event('seeked'));
    }, 5);
  }

  set src(url: string) {
    this.source = url;
    setTimeout(() => {
      this.duration = 60;
      this.readyState = 4;
      this.dispatchEvent(new Event('loadedmetadata'));
      this.dispatchEvent(new Event('loadeddata'));
    }, 10);
  }

  play(): Promise<void> {
    this.stopped = false;
    return Promise.resolve();
  }

  pause(): void {
    this.stopped = true;
  }

  load(): void {
    this.readyState = 0;
  }

  getAttribute(name: string): string | null {
    return name === 'src' ? this.source : null;
  }

  removeAttribute(name: string): void {
    if (name === 'src') this.source = null;
  }
}

describe('the video on the screens, played on a phone from the link made for it (alpha.28, a28-phone-4k)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1, HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    setClockOffset(0);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const LINK = '/api/v1/media/m-video/live?link=d-remote.abc.signature';

  it('loads the link it is given, muted, and the media folder’s file when given none', () => {
    const phone = new Media();
    const stop = startPlayback(phone as unknown as HTMLMediaElement, {
      mediaId: 'm-video',
      startedAt: Date.now(),
      url: LINK,
      timing: () => ({ loop: false }),
    });
    expect(phone.getAttribute('src')).toBe(LINK);
    expect(phone.muted).toBe(true);
    stop();
    expect(phone.getAttribute('src')).toBeNull();
    const screen = new Media();
    const stopScreen = startPlayback(screen as unknown as HTMLMediaElement, {
      mediaId: 'm-video',
      startedAt: Date.now(),
      timing: () => ({ loop: false }),
    });
    expect(screen.getAttribute('src')).toBe(mediaUrl('m-video'));
    stopScreen();
  });

  it('joins where the hall is by the phone’s clock, and waits where a pause on the time bar holds it', () => {
    // The phone's clock 2 s behind Main's: the engine's time is its own plus the offset its feed measured.
    setClockOffset(2000);
    const phone = new Media();
    const timing: { loop: boolean; seek?: { at: number; toMs: number; paused?: boolean } } = { loop: false };
    // Started on the screens 10 s ago by Main's clock (12 s by this phone's).
    const playback = startPlayback(phone as unknown as HTMLMediaElement, {
      mediaId: 'm-video',
      startedAt: Date.now() + 2000 - 10_000,
      url: LINK,
      timing: () => timing,
    });
    vi.advanceTimersByTime(300);
    expect(phone.paused).toBe(false);
    expect(phone.currentTime).toBeGreaterThan(9.5);
    expect(phone.currentTime).toBeLessThan(11);
    // Paused at 20 s on the time bar: it waits there.
    timing.seek = { at: Date.now() + 2000, toMs: 20_000, paused: true };
    playback.resync();
    vi.advanceTimersByTime(600);
    expect(phone.paused).toBe(true);
    expect(phone.currentTime).toBeCloseTo(20, 1);
    playback();
  });
});
