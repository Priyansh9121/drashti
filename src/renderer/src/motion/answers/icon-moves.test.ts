import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CONSOLE_OUT30 } from '../console/console-motion';
import { pointIcons, pressIcons } from './icon-moves';

const page = vi.hoisted(() => ({ live: false, mouse: true }));
vi.mock('../../ui/buttons/use-console-motion', () => ({ handMotion31: () => page.mouse }));
vi.mock('../showpieces/showpiece', () => ({ flourish31: () => page.mouse && !page.live }));

/** What an icon's own part says in the sheet (styles/icon-moves.css). */
const says: Record<string, string> = {};
/** What was played, and how long it takes. */
const played: { frames: Keyframe[]; ms: number }[] = [];

/** What stands in for the page: an icon in its control, which is a key of the show or not. */
class Part {
  icons: Part[] = [];
  children: Part[] = [];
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
  animate = (frames: Keyframe[], { duration: ms }: { duration: number }) => {
    played.push({ frames, ms });
    const finished = new Promise((done) => setTimeout(done, ms));
    return Object.assign(new EventTarget(), { finished });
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
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => says[name] ?? 'none' }));
  for (const name of Object.keys(says)) Reflect.deleteProperty(says, name);
  Object.assign(says, { '--moves': 'from', '--r': '-90deg', '--lasts': '220', '--after': '0' });
  played.length = 0;
  Object.assign(page, { live: false, mouse: true });
  pointIcons(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The sheet comes with the first hand (motion/answers/icon-moves.ts): nothing here waits for a file.
vi.mock('../../styles/icon-moves.css', () => ({}));

it('moves once where the mouse comes to rest, and is still again, however long the mouse stays', async () => {
  const icon = iconIn();
  pointIcons(icon);
  expect(icon.moves, 'not as the mouse only crosses').toBe(false);
  await vi.advanceTimersByTimeAsync(200);
  expect(icon.moves).toBe(true);
  await vi.advanceTimersByTimeAsync(220);
  expect(icon.moves).toBe(false);
  pointIcons(icon);
  await vi.advanceTimersByTimeAsync(1000);
  expect(icon.moves).toBe(false);
});

it('sets nothing moving in a control the mouse only crossed', async () => {
  const [crossed, reached] = [iconIn(), iconIn()];
  pointIcons(crossed);
  await vi.advanceTimersByTimeAsync(150);
  pointIcons(reached);
  await vi.advanceTimersByTimeAsync(200);
  expect([crossed.moves, reached.moves]).toEqual([false, true]);
});

it('answers a press at once, and only once though the mouse rests on it still', async () => {
  const icon = iconIn();
  pointIcons(icon);
  await vi.advanceTimersByTimeAsync(150);
  pressIcons(icon);
  await vi.advanceTimersByTimeAsync(0);
  expect(icon.moves).toBe(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect([icon.moves, played.length]).toEqual([false, 1]);
});

it('plays place, size and turn each by itself, with the wait in the length and in the frames', async () => {
  Object.assign(says, { '--moves': 'out', '--m': '0 -1px', '--r': '14deg', '--after': '80' });
  pressIcons(iconIn());
  await vi.advanceTimersByTimeAsync(0);
  const easing = CONSOLE_OUT30;
  const out = (what: string, far: string) => ({
    ms: 300,
    frames: [
      { [what]: 'none', offset: 0 },
      { [what]: 'none', offset: 80 / 300, easing },
      { [what]: far, offset: (80 + 0.45 * 220) / 300, easing },
      { [what]: 'none', offset: 1 },
    ],
  });
  expect(played).toEqual([out('translate', '0 -1px'), out('rotate', '14deg')]);

  played.length = 0;
  Object.assign(says, { '--moves': 'from', '--m': 'none', '--r': 'none', '--s': '0.6', '--after': '40' });
  pressIcons(iconIn());
  await vi.advanceTimersByTimeAsync(0);
  expect(played).toEqual([
    {
      ms: 260,
      frames: [
        { scale: '0.6', offset: 0 },
        { scale: '0.6', offset: 40 / 260, easing },
        { scale: 'none', offset: 1 },
      ],
    },
  ]);

  played.length = 0;
  Object.assign(says, { '--moves': 'round', '--m': '0', '--s': 'none', '--lasts': '300', '--after': '0' });
  pressIcons(iconIn());
  await vi.advanceTimersByTimeAsync(0);
  expect(played.map(({ ms, frames }) => [ms, ...frames.map((f) => f['translate'])])).toEqual([
    [300, 'none', 'none', '8% -7%', '4% 8%', '-8% 2%', 'none'],
  ]);
});

it('while something is live answers a press alone', async () => {
  page.live = true;
  const icon = iconIn();
  pointIcons(icon);
  await vi.advanceTimersByTimeAsync(400);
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
  await vi.advanceTimersByTimeAsync(400);
  expect(show.moves).toBe(false);
});
