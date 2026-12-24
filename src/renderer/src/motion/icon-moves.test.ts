import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ICON_MOVES_MS, pointIcons, pressIcons } from './icon-moves';

const page = vi.hoisted(() => ({ live: false, mouse: true }));
vi.mock('../ui/use-console-motion30', () => ({ handMotion31: () => page.mouse }));
vi.mock('./showpiece31', () => ({ flourish31: () => page.mouse && !page.live }));

/** What stands in for the page: an icon in its control, which is a key of the show or not. */
class Part {
  icons: Part[] = [];
  private moving = false;
  constructor(
    private readonly control: Part | null = null,
    private readonly show = false,
  ) {}
  closest = (what: string): Part | null =>
    what.includes('data-show-control') ? (this.show ? this : null) : (this.control ?? this);
  querySelectorAll = () => this.icons.filter((icon) => !icon.moving);
  setAttribute = () => {
    this.moving = true;
  };
  removeAttribute = () => {
    this.moving = false;
  };
  get moves() {
    return this.moving;
  }
}
const iconIn = (show = false): Part & EventTarget => {
  const control = new Part();
  const icon = new Part(control, show);
  control.icons = [icon];
  return icon as Part & EventTarget;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Element', Part);
  Object.assign(page, { live: false, mouse: true });
  pointIcons(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The sheet comes with the first hand (motion/icon-moves.ts): nothing here waits for a file.
vi.mock('../styles/icon-moves.css', () => ({}));

it('moves once where the mouse comes to rest, and is still again, however long the mouse stays', async () => {
  const icon = iconIn();
  pointIcons(icon);
  expect(icon.moves, 'not as the mouse only crosses').toBe(false);
  await vi.advanceTimersByTimeAsync(60);
  expect(icon.moves).toBe(true);
  await vi.advanceTimersByTimeAsync(ICON_MOVES_MS);
  expect(icon.moves).toBe(false);
  pointIcons(icon);
  await vi.advanceTimersByTimeAsync(1000);
  expect(icon.moves).toBe(false);
});

it('sets nothing moving in a control the mouse only crossed', async () => {
  const [crossed, reached] = [iconIn(), iconIn()];
  pointIcons(crossed);
  await vi.advanceTimersByTimeAsync(30);
  pointIcons(reached);
  await vi.advanceTimersByTimeAsync(60);
  expect([crossed.moves, reached.moves]).toEqual([false, true]);
});

it('while something is live answers a press alone', async () => {
  page.live = true;
  const icon = iconIn();
  pointIcons(icon);
  await vi.advanceTimersByTimeAsync(200);
  expect(icon.moves).toBe(false);
  pressIcons(icon);
  await vi.advanceTimersByTimeAsync(0);
  expect(icon.moves).toBe(true);
});

it('never moves for a key or with movement off, nor a key of the show', async () => {
  const icon = iconIn();
  page.mouse = false;
  pressIcons(icon);
  await vi.advanceTimersByTimeAsync(0);
  expect(icon.moves).toBe(false);
  page.mouse = true;
  const show = iconIn(true);
  pressIcons(show);
  pointIcons(show);
  await vi.advanceTimersByTimeAsync(200);
  expect(show.moves).toBe(false);
});
