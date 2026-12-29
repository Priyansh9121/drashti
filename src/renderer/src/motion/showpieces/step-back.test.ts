import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteShowChange } from '../../engine/show-changed';

const may = vi.hoisted(() => ({ play: true }));
vi.mock('./showpiece', () => ({ showpiece31: () => may.play }));
import { boxForward } from './box-forward';
import { layerOver, originIn, standAllForward, STEP_BACK, stepBack } from './step-back';

/** A part of the window that is drawn at once as large as it was asked to be, and whose movements end when told. */
class Part {
  style = { scale: '', transformOrigin: '', willChange: '' };
  moves: { to: unknown; end: () => void }[] = [];
  constructor(
    public box = { left: 0, top: 0, width: 0, height: 0 },
    readonly holds: unknown = null,
  ) {}
  querySelector = () => this.holds;
  contains = (node: unknown) => node === this.holds;
  getBoundingClientRect = () => this.box;
  animate = (frames: { scale: string }[]) => {
    const heard: (() => void)[] = [];
    const end = () => {
      for (const then of heard.splice(0)) then();
    };
    this.moves.push({ to: frames.at(-1)?.scale, end });
    return { addEventListener: (_: string, then: () => void) => heard.push(then), cancel: () => undefined };
  };
  finish(): void {
    for (const move of this.moves) move.end();
  }
}
const left = new Part({ left: 0, top: 60, width: 200, height: 500 });
const middle = new Part({ left: 200, top: 60, width: 500, height: 500 });
const holdsLive = new Part({ left: 700, top: 60, width: 300, height: 500 }, {});

beforeEach(() => {
  may.play = true;
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('innerHeight', 600);
  vi.stubGlobal('getComputedStyle', (part: Part) => ({
    scale: part.style.scale || 'none',
    transformOrigin: part.style.transformOrigin,
  }));
  vi.stubGlobal('document', { querySelectorAll: () => [left, middle, holdsLive] });
});
afterEach(() => vi.unstubAllGlobals());

describe('what lies behind a dialog steps back, and comes forward as the last one closes', () => {
  it('goes back about the middle of the window, all of it as one', () => {
    expect(originIn({ left: 0, top: 0, width: 1000, height: 600 }, middle.box)).toBe('300px 240px');
  });

  it('the playlists and the slides, never a part that LIVE or a show control is in', () => {
    const first = layerOver();
    expect([left, middle].map((part) => part.style.scale)).toEqual([String(STEP_BACK), String(STEP_BACK)]);
    expect(left.style.transformOrigin).toBe('500px 240px');
    expect(holdsLive.moves).toEqual([]);

    // One dialog over another goes no further back, and closing one of the two leaves it back.
    const second = layerOver();
    expect(middle.moves).toHaveLength(1);
    first();
    first();
    expect(middle.style.scale).toBe(String(STEP_BACK));
    second();
    expect(middle.moves.at(-1)?.to).toBe('1');
    for (const part of [left, middle]) part.finish();
    expect(middle.style).toEqual({ scale: '', transformOrigin: '', willChange: '' });
  });

  it('opened again on its way forward it goes back from there, and stays', () => {
    layerOver()();
    const over = layerOver();
    for (const part of [left, middle]) part.finish();
    expect(left.style.scale).toBe(String(STEP_BACK));
    expect(left.style.transformOrigin).not.toBe('');
    over();
    for (const part of [left, middle]) part.finish();
    expect(left.style.scale).toBe('');
  });

  it('nothing moves with anything on the screens, and as something goes up it all stands where it belongs at once', () => {
    may.play = false;
    const calm = new Part();
    stepBack(calm as never)();
    expect(calm.moves).toEqual([]);

    may.play = true;
    const covered = new Part();
    const close = stepBack(covered as never);
    expect(covered.style.scale).toBe(String(STEP_BACK));
    noteShowChange();
    expect(covered.style).toEqual({ scale: '', transformOrigin: '', willChange: '' });
    close();
    expect(covered.moves).toHaveLength(1);

    // So it does for a line that comes with a key in it (the Undo line, as a question closes).
    const line = new Part();
    stepBack(line as never)();
    expect(line.moves).toHaveLength(2);
    standAllForward();
    expect(line.style).toEqual({ scale: '', transformOrigin: '', willChange: '' });
  });

  it('a key in it is known by the place it has once all stands forward again, wherever it is drawn now', () => {
    const drawn = (px: number, about: number) => about + (px - about) * STEP_BACK;
    const whole = { left: 0, top: 60, width: 200, height: 500 };
    const key = { left: 40, top: 100, width: 80, height: 32 };
    // As the browser says them while the window stands back about its middle, 500 across and 300 down.
    const small = (box: typeof key) => ({
      left: drawn(box.left, 500),
      top: drawn(box.top, 300),
      width: box.width * STEP_BACK,
      height: box.height * STEP_BACK,
    });
    const button = { getBoundingClientRect: () => small(key) };
    const part = new Part(whole);
    vi.stubGlobal('document', { querySelectorAll: () => [part] });
    const over = layerOver();
    part.box = small(whole);
    part.contains = (node) => node === button;
    const at = boxForward(button as unknown as Element);
    for (const side of ['left', 'top', 'width', 'height'] as const)
      expect(at[side]).toBeCloseTo(key[side], 6);
    over();
    part.finish();
    expect(boxForward(button as unknown as Element), 'and as it is drawn once nothing stands back').toEqual(
      small(key),
    );
  });

  it('as one picture from the first step back to the last one forward: not drawn anew at each end of the way (alpha.33)', () => {
    const over = layerOver();
    left.finish();
    expect(left.style).toMatchObject({ scale: String(STEP_BACK), willChange: 'transform' });
    over();
    expect(left.style.willChange).toBe('transform');
    left.finish();
    expect(left.style).toEqual({ scale: '', transformOrigin: '', willChange: '' });
    const again = layerOver();
    noteShowChange();
    expect(left.style.willChange, 'something went live').toBe('');
    again();
  });
});
