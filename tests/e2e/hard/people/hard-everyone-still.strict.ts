import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { kindsOn } from '../../every-colour/seen';
import { outFolder, type Place, showUp, Walk } from '../../helpers/walk';
import { letTimePass, type PageGlobals } from '../../helpers/helpers';

/*
 * A person who asked their computer for less movement gets none in any window of Drashti (alpha.31, the hard tests).
 * The app is as a new install on a Mac with a graphics chip has it: lively. The tests' own app is calm and without a
 * chip, and hardly moves whether asked for or not: a test there passes and says nothing. So every place (walk.ts)
 * is opened and left with movement allowed, and must move; and with less movement asked for, and must not.
 * What is drawn anew by a script at every frame, without an animation of the browser's, is not seen by this.
 */
const OUT = outFolder('a31-still');

let app: ElectronApplication;
let win: Page;
test.beforeAll(async () => {
  ({ app, win } = await showUp(
    { width: 1280, height: 800 },
    { DRASHTI_TEST_MOTION_AT_START: '', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' },
  ));
  const set = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('lively'));
  expect(set).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
  await expect(win.locator('html'), 'a graphics chip').toHaveAttribute('data-chip', 'yes');
  await watch(win);
});
test.afterAll(async () => {
  await app.close();
});

type Watched = typeof globalThis & { a31Moves?: Set<string>; a31Others?: Set<string> };

/** Every frame, what is on its way there: a fade is not a movement, anything that changes where or how large is. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as Watched;
    if (g.a31Moves) return;
    const moves = (g.a31Moves = new Set<string>());
    const others = (g.a31Others = new Set<string>());
    const MOVES =
      /^(transform|translate|scale|rotate|left|top|right|bottom|inset.*|width|height|margin.*|(max|min)(Width|Height)|padding.*|clipPath|offset(Path|Distance|Rotate|Anchor|Position)|backgroundPosition.*|strokeDash.*|gridTemplate.*|flex.*)$/u;
    const look = () => {
      for (const a of document.getAnimations()) {
        if (a.playState !== 'running' || !(a.effect instanceof KeyframeEffect)) continue;
        const { duration, iterations } = a.effect.getComputedTiming();
        if (typeof duration === 'number' && duration <= 1 && iterations !== Infinity) continue;
        const at = a.effect.target;
        // The show's own pictures move as the show does, in the window too.
        if (at?.closest('[data-a11y-picture], [data-testid="scene"]')) continue;
        // `offset`, `easing` and the like are a keyframe's own, not what it changes.
        const names = [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter(
          (n) => !['offset', 'computedOffset', 'easing', 'composite'].includes(n),
        );
        const what = names.filter((n) => MOVES.test(n));
        const where = `${at?.closest('[data-testid]')?.getAttribute('data-testid') ?? at?.tagName ?? '?'} ${(at?.getAttribute('class') ?? '').slice(0, 40)}`;
        const how = `${String(duration)} ms ${a instanceof CSSAnimation ? a.animationName : a.constructor.name}`;
        if (what.length > 0) moves.add(`${where} ${what.join(' ')} ${how}`);
        else others.add(`${where} ${names.join(' ')} ${how}`);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

const taken = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as Watched;
    if (!g.a31Moves || !g.a31Others) throw new Error('Nobody watched this page.');
    const all = { moves: [...g.a31Moves], others: [...g.a31Others] };
    g.a31Moves.clear();
    g.a31Others.clear();
    return all;
  });

/** What moved, and a thing of the test's own that moves is seen as well: else the watch's silence says nothing. */
async function moved(page: Page): Promise<{ moves: string[]; others: string[] }> {
  const all = await taken(page);
  await page.evaluate(async () => {
    const own = (name: string, frames: Keyframe[]) => {
      const thing = document.body.appendChild(document.createElement('i'));
      thing.dataset['testid'] = name;
      return thing.animate(frames, 200).finished.then(() => {
        thing.remove();
      });
    };
    await Promise.all([
      own('a31-moves', [{ transform: 'none' }, { transform: 'translateX(9px)' }]),
      own('a31-fades', [{ opacity: 0 }, { opacity: 1 }]),
    ]);
  });
  const own = await taken(page);
  const its = (all: string[]) => all.filter((m) => m.startsWith('a31-')).map((m) => m.split(' ')[0]);
  expect([its(own.moves), its(own.others)], 'the watch tells what moves from what fades').toEqual([
    ['a31-moves'],
    ['a31-fades'],
  ]);
  return all;
}

const wants = async (page: Page, reducedMotion: 'reduce' | 'no-preference') => {
  await page.emulateMedia({ reducedMotion });
  await expect
    .poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))
    .toBe(reducedMotion === 'reduce');
};

for (const [what, reducedMotion] of [
  ['it moves for whom it may', 'no-preference'],
  ['not for whom asked for less movement', 'reduce'],
] as const)
  test(`every place opened and left: ${what}`, async () => {
    await wants(win, reducedMotion);
    await letTimePass(win, 1000, 'what began before has ended');
    await moved(win);
    const seen: string[] = [];
    let [pointed, moves] = [0, 0];
    const keep = async (place: string, page: Page) => {
      const now = await moved(page);
      seen.push(place, ...now.moves.map((m) => `  moves: ${m}`), ...now.others.map((m) => `  other: ${m}`));
      moves += now.moves.length;
      if (reducedMotion === 'reduce') for (const m of now.moves) walk.bad(place, m);
    };
    const look = async ({ page, key }: Place) => {
      if (page !== win) {
        await wants(page, reducedMotion);
        await watch(page);
      }
      // Something in it is pointed at, each kind once: an answer to the pointer is a movement too.
      for (const kind of (await kindsOn(page, 'body')).slice(0, 8))
        await page
          .locator(`[data-a31-kind="${kind.n}"]`)
          .first()
          .hover({ timeout: 400 })
          .then(() => (pointed += 1))
          .catch(() => undefined);
      await keep(key, page);
    };
    const walk: Walk = new Walk(app, win, look, { left: ({ key }, page) => keep(`${key}, left`, page) });
    try {
      await walk.everywhere(reducedMotion, OUT);
    } finally {
      writeFileSync(join(OUT, `movements-${reducedMotion}.txt`), seen.join('\n'));
      console.log(`${String(pointed)} controls pointed at, ${String(moves)} movements`);
    }
    expect(pointed, 'controls pointed at').toBeGreaterThan(walk.met.length);
    if (reducedMotion !== 'reduce') expect(moves, 'movements').toBeGreaterThan(walk.met.length);
  });
