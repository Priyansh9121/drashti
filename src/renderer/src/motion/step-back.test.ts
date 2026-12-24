import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteShowChange } from '../engine/show-changed';

const may = vi.hoisted(() => ({ play: true }));
vi.mock('./showpiece31', () => ({ showpiece31: () => may.play }));
import { layerOver, originIn, standAllForward, STEP_BACK, stepBack } from './step-back';

/** A part of the window that is drawn at once as large as it was asked to be, and whose movements end when told. */
class Part {
  style = { scale: '', transformOrigin: '' };
  moves: { to: unknown; end: () => void }[] = [];
  constructor(
    readonly box = { left: 0, top: 0, width: 0, height: 0 },
    readonly holds: unknown = null,
  ) {}
  querySelector = () => this.holds;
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
  vi.stubGlobal('getComputedStyle', (part: Part) => ({ scale: part.style.scale || 'none' }));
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
    expect(middle.style).toEqual({ scale: '', transformOrigin: '' });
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
    expect(covered.style).toEqual({ scale: '', transformOrigin: '' });
    close();
    expect(covered.moves).toHaveLength(1);

    // So it does for a line that comes with a key in it (the Undo line, as a question closes).
    const line = new Part();
    stepBack(line as never)();
    expect(line.moves).toHaveLength(2);
    standAllForward();
    expect(line.style).toEqual({ scale: '', transformOrigin: '' });
  });
});
