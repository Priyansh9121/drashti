import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { contrastRatio, luminance, over } from '../../../src/shared/words/contrast';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  chooseMenuItem,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { decodePng } from '../helpers/seeing/png-decode';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

const WITH_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const WITHOUT_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' };
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
];
interface FadeTrace {
  target: string;
  keys: string[];
  ms: number;
}
type Observed = typeof globalThis & {
  motionlooks: {
    lastShow: number;
    captures: number;
    questions: FadeTrace[];
    previews: FadeTrace[];
    running: Animation[];
  };
};

/** Observe actual live animations; hold only the question effect so a real pointer can land during it. */
async function observe(win: Page, hold = false): Promise<void> {
  await win.evaluate((hold) => {
    const state: Observed['motionlooks'] = {
      lastShow: performance.now(),
      captures: 0,
      questions: [],
      previews: [],
      running: [],
    };
    (globalThis as Observed).motionlooks = state;
    (globalThis as PageGlobals).drashti.engine.onMessage(() => {
      state.lastShow = performance.now();
    });
    Object.defineProperty(Document.prototype, 'startViewTransition', {
      configurable: true,
      value: () => {
        state.captures += 1;
        throw new Error('Document capture is forbidden');
      },
    });
    const animate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
      ?.value as Element['animate'];
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      if (this.matches('[data-what-is-this]')) {
        const effect = animation.effect as KeyframeEffect;
        state.questions.push({
          target: this.textContent.trim(),
          keys: [...new Set(effect.getKeyframes().flatMap(Object.keys))],
          ms: Number(effect.getTiming().duration),
        });
        state.running.push(animation);
        if (hold) {
          animation.pause();
          animation.currentTime = 16;
        }
      }
      return animation;
    };
    document.addEventListener('animationstart', (event) => {
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        !target.matches('[data-motion-preview-picture], [data-motion-preview-mark]')
      )
        return;
      for (const animation of target.getAnimations()) {
        const effect = animation.effect as KeyframeEffect;
        state.previews.push({
          target: target.closest('[data-motion-preview]')?.getAttribute('data-motion-preview') ?? '',
          keys: [...new Set(effect.getKeyframes().flatMap(Object.keys))],
          ms: Number(effect.getTiming().duration),
        });
      }
    });
  }, hold);
}

/** Follow actual engine messages rather than sleeping through a guessed quiet window. */
async function quiet(win: Page): Promise<void> {
  await expect
    .poll(() => win.evaluate(() => performance.now() - (globalThis as Observed).motionlooks.lastShow > 800))
    .toBe(true);
}

async function motion(win: Page, value: 'calm' | 'lively' | 'off'): Promise<void> {
  expect(
    await win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), value),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', value);
}

async function ready(app: ElectronApplication, chip: 'yes' | 'no'): Promise<Page> {
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  await expect(win.locator('html')).toHaveAttribute('data-chip', chip);
  return win;
}

async function noCapture(win: Page): Promise<void> {
  expect(
    await win.evaluate(() => ({
      calls: (globalThis as Observed).motionlooks.captures,
      names: [...document.querySelectorAll<HTMLElement>('*')].filter((el) => el.style.viewTransitionName)
        .length,
      overlays: document
        .getAnimations()
        .filter((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.includes('view-transition'))
        .length,
    })),
  ).toEqual({ calls: 0, names: 0, overlays: 0 });
}

const engine = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());

for (const kind of ['calm', 'lively'] as const) {
  test(`${kind}: live Help questions fade in; a real Next press and Black-out key arrive once and cancel the effect`, async () => {
    const { app } = await launchApp(WITH_CHIP);
    try {
      const win = await ready(app, 'yes');
      await motion(win, kind);
      await observe(win, true);
      await setUpScreen(win);
      const output = await outputPage(app);
      await outputReady(output);
      const root = output.getByTestId('output-root');
      // Beside the show, in small lots while nobody presses (alpha.33).
      await expect(root).toHaveAttribute('data-warm-up', 'done', { timeout: 90_000 });
      await expect(root.locator('[data-warm-up]')).toHaveCount(0);
      const id = await makeSlides(
        win,
        'Placeholder motion safety',
        [{ words: 'Placeholder one' }, { words: 'Placeholder two' }, { words: 'Placeholder three' }],
        { kind: 'cut', durationMs: 0 },
      );
      await win.bringToFront();
      // Next follows the slide grid's selection; direct engine goLive does not select the new deck.
      const library = await openLibrary(win);
      const presentation = library
        .getByTestId('presentation-row')
        .filter({ hasText: 'Placeholder motion safety' });
      await presentation.click();
      await expect(presentation).toHaveAttribute('aria-current', 'true');
      await expect(win.getByTestId('slide-grid')).toHaveAttribute('data-presentation-id', id);
      await win.getByTestId('library-close').click();
      await expect(library).toHaveCount(0);
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        await goLive(win, id, 0);
        await expect(output.getByTestId('scene')).toContainText('Placeholder one');
        await quiet(win);
        const help = win.getByTestId('help-toggle');
        await expect(help).toHaveAttribute('aria-pressed', 'false');
        const before = await win.getByTestId('show-next').boundingBox();
        await win.evaluate(() => {
          (globalThis as Observed).motionlooks.questions = [];
          (globalThis as Observed).motionlooks.running = [];
        });
        await help.click();
        await expect
          .poll(() => win.evaluate(() => (globalThis as Observed).motionlooks.questions.length))
          .toBeGreaterThan(0);
        const records = await win.evaluate(() => (globalThis as Observed).motionlooks.questions);
        for (const record of records) {
          expect(record.target).toBe('?');
          expect(record.ms).toBe(160);
          expect(
            record.keys.filter(
              (key) => !['opacity', 'offset', 'computedOffset', 'easing', 'composite'].includes(key),
            ),
          ).toEqual([]);
          expect(record.keys).toContain('opacity');
        }
        for (const frame of [0, 16, 32, 80, 159]) {
          await win.evaluate((time) => {
            for (const a of (globalThis as Observed).motionlooks.running) a.currentTime = time;
          }, frame);
          expect(await win.getByTestId('show-next').boundingBox()).toEqual(before);
          expect(
            await win.getByTestId('show-next').evaluate((el) => el.getAnimations({ subtree: true }).length),
          ).toBe(0);
        }
        const start = await engine(win);
        expect(start.state.live).toMatchObject({ presentationId: id, slideIndex: 0 });
        const box = await win.getByTestId('show-next').boundingBox();
        if (!box) throw new Error('Next has no pointer target');
        // Native pointer input while the effect is active, without locator animation waiting or synthetic clicks.
        await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect.poll(async () => (await engine(win)).state.live.slideIndex).toBe(1);
        expect((await engine(win)).state.live.presentationId).toBe(id);
        expect((await engine(win)).rev).toBe(start.rev + 1);
        await expect(output.getByTestId('scene')).toContainText('Placeholder two');
        await expect
          .poll(() =>
            win.evaluate(() =>
              (globalThis as Observed).motionlooks.running.every((a) => a.playState === 'idle'),
            ),
          )
          .toBe(true);
        const beforeKey = await engine(win);
        await win.keyboard.press('b');
        await expect(output.getByTestId('blackout')).toHaveCount(1);
        expect((await engine(win)).rev).toBe(beforeKey.rev + 1);
        await win.keyboard.press('b');
        await expect(output.getByTestId('blackout')).toHaveCount(0);
        await help.click();
        await expect(win.locator('[data-what-is-this]')).toHaveCount(0);
        await expect(win.locator('[data-leaving-host] [data-what-is-this]')).toHaveCount(0);
        await noCapture(win);
      }
    } finally {
      await app.close();
    }
  });
}

interface Paint {
  hex: string;
  alpha: number;
}
/** A word of the top bar in one frame of a colour's change. */
interface BarWord {
  what: string;
  /** The colour the window says it has in that frame. */
  look: string;
  ink: Paint;
  /** What is painted behind it, the furthest first: a fill, a gradient's stops, or none for the silk itself. */
  behind: Paint[][];
  opacity: number;
}

/**
 * Every word of the top bar in every frame until the window has had the colour `want` for twenty. A bar of glass is seen
 * through, over the still silk (styles/glass-material.css), and so are the ends of its groove: each paint is given with
 * how much of it there is. What cannot be read ends the reading at once, with its words.
 */
const barWords = (win: Page, want: string) =>
  win.evaluate(
    (want) =>
      new Promise<BarWord[]>((resolve, reject) => {
        const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
        const known = new Map<string, Paint>();
        const read = (colour: string): Paint => {
          const before = known.get(colour);
          if (before) return before;
          if (!pen || !CSS.supports('color', colour)) throw new Error(`No colour to be read: ${colour}`);
          pen.clearRect(0, 0, 1, 1);
          pen.fillStyle = colour;
          pen.fillRect(0, 0, 1, 1);
          const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data;
          const paint = {
            hex: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
            alpha: a / 255,
          };
          known.set(colour, paint);
          return paint;
        };
        /** A box's own paints, its fill first: of its pictures the first named lies on top. */
        const paintsOf = (el: Element): Paint[][] => {
          const { backgroundColor, backgroundImage } = getComputedStyle(el);
          const pictures =
            backgroundImage === 'none' ? [] : backgroundImage.split(/, (?=(?:url|[a-z-]*gradient)\()/u);
          return [
            [read(backgroundColor)],
            ...pictures.reverse().map((picture) => {
              if (picture.startsWith('url(') && el.matches('[data-light-ground]')) return [];
              const stops = picture.match(/(?:rgba?|hsla?|oklch|oklab|color)\([^()]*\)/gu) ?? [];
              if (stops.length === 0) throw new Error(`A ground that cannot be read: ${picture}`);
              return stops.map(read);
            }),
          ];
        };
        const seen: BarWord[] = [];
        let frames = 0;
        const sample = () => {
          const look = document.documentElement.dataset['appearance'] ?? '';
          const header = document.querySelector('[data-header]');
          if (!header) throw new Error('No header');
          for (const el of header.querySelectorAll<HTMLElement>("[data-variant='ghost']")) {
            if (el.getBoundingClientRect().width === 0 || el.matches(':hover, :disabled')) continue;
            const { color } = getComputedStyle(el);
            const behind: Paint[][] = [];
            let opacity = 1;
            for (let at: Element | null = el; at; at = at.parentElement) {
              opacity *= Number(getComputedStyle(at).opacity);
              if (behind[0]?.length === 1 && behind[0][0]?.alpha === 1) continue;
              behind.unshift(...paintsOf(at));
            }
            // Pro / Simple's words stand in a groove of its own (buttons.css 9), not on the bar.
            const place = el.closest('.console-mode-group') ? 'the groove' : 'the bar';
            seen.push({
              what: `${el.getAttribute('aria-label') ?? el.textContent}, ${color} on ${place} of ${look}`,
              look,
              ink: read(color),
              behind,
              opacity,
            });
          }
          if (look === want) frames += 1;
          if (frames === 20) resolve(seen);
          else requestAnimationFrame(next);
        };
        const next = () => {
          try {
            sample();
          } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        };
        requestAnimationFrame(next);
      }),
    want,
  );

/** The darkest and the lightest of several paints. */
const ends = (paints: readonly Paint[]): Paint[] => {
  const byLight = [...paints].sort((a, b) => luminance(a.hex) - luminance(b.hex));
  return [...byLight.slice(0, 1), ...byLight.slice(-1)];
};

/** The darkest and the lightest of what the window's ground has under the bar, in a picture with nothing over it. */
async function groundUnderBar(win: Page): Promise<Paint[]> {
  const clip = await win.locator('[data-header]').boundingBox();
  if (!clip) throw new Error('No header');
  const { rgba } = decodePng(
    await win.screenshot({
      clip,
      scale: 'css',
      animations: 'disabled',
      style: '[data-light-ground] > * { opacity: 0 !important; }',
    }),
  );
  const seen = new Set<string>();
  for (let at = 0; at < rgba.length; at += 4) seen.add(rgba.subarray(at, at + 3).join());
  return ends(
    [...seen].map((rgb) => ({
      hex: `#${rgb
        .split(',')
        .map((v) => Number(v).toString(16).padStart(2, '0'))
        .join('')}`,
      alpha: 1,
    })),
  );
}

/** The faintest a word is, from the darkest to the lightest its ground can be: every paint laid over what is behind it. */
function faintest({ what, look, ink, behind }: BarWord, silk: ReadonlyMap<string, Paint[]>): number {
  let grounds: Paint[] = [];
  for (const paint of behind) {
    const stops = paint.length > 0 ? paint : (silk.get(look) ?? []);
    grounds = ends(
      stops.flatMap((stop) =>
        stop.alpha === 1
          ? [stop]
          : grounds.map((ground) => ({ hex: over(stop.hex, stop.alpha, ground.hex), alpha: 1 })),
      ),
    );
  }
  const [dark, light] = grounds;
  if (!dark || !light) throw new Error(`Nothing solid behind ${what}`);
  const words = [dark, light].map((ground) => over(ink.hex, ink.alpha, ground.hex));
  // A word as light as some part of its ground is not seen there.
  if (words.some((word) => luminance(word) >= luminance(dark.hex) && luminance(word) <= luminance(light.hex)))
    return 1;
  return Math.min(...[dark, light].map((ground, i) => contrastRatio(words[i] ?? '', ground.hex)));
}

const shownLook = async (win: Page) => (await win.locator('html').getAttribute('data-appearance')) ?? '';

test('chip-enabled dark/light appearance changes keep header words at 4.5:1 in every sampled frame; modes change without capture', async () => {
  const { app } = await launchApp(WITH_CHIP, undefined, {}, PLAIN_COLOURS);
  try {
    const win = await ready(app, 'yes');
    await motion(win, 'lively');
    await observe(win);
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      // The silk of each colour as it lies under the bar at this size: in a change's first frames, of the one before.
      const silk = new Map([[await shownLook(win), await groundUnderBar(win)]]);
      for (const look of [DEFAULT_DARK.id, DEFAULT_LIGHT.id, DEFAULT_DARK.id]) {
        // The mode change before this has ended: its word turns light as the knob slides off it (buttons.css, 200 ms).
        // What is read here is the colour's change alone.
        await expect
          .poll(() =>
            win.locator('.console-mode-group').evaluate((el) => el.getAnimations({ subtree: true }).length),
          )
          .toBe(0);
        // Start before the preload draws; do not wait for animations to finish before reading contrast.
        const samples = barWords(win, look);
        const [readings] = await Promise.all([
          samples,
          chooseMenuItem(app, `appearance-${look}`).then(() =>
            expect(win.locator('html')).toHaveAttribute('data-appearance', look),
          ),
        ]);
        if (!silk.has(look)) silk.set(look, await groundUnderBar(win));
        for (const place of ['the groove', 'the bar'])
          expect(
            readings.filter((reading) => reading.look === look && reading.what.includes(place)).length,
            `the words on ${place}`,
          ).toBeGreaterThan(0);
        for (const reading of readings) {
          expect(faintest(reading, silk), reading.what).toBeGreaterThanOrEqual(4.5);
          expect(reading.opacity, reading.what).toBe(1);
        }
        await noCapture(win);
      }
      await win.getByRole('button', { name: 'Simple Mode', exact: true }).dblclick();
      await expect(win.getByTestId('simple-mode')).toBeVisible();
      await noCapture(win);
      await win.getByRole('button', { name: 'Pro Mode', exact: true }).dblclick();
      await expect(win.getByTestId('simple-mode')).toHaveCount(0);
      await noCapture(win);
    }
    expect(await win.evaluate(() => (globalThis as Observed).motionlooks.questions)).toEqual([]);
  } finally {
    await app.close();
  }
});

for (const hold of ['off', 'reduced', 'forced', 'chipless'] as const) {
  test(`${hold}: appearance, mode, Help and decorative previews start no retained fade in Pro and Simple`, async () => {
    const { app } = await launchApp(hold === 'chipless' ? WITHOUT_CHIP : WITH_CHIP);
    try {
      const win = await ready(app, hold === 'chipless' ? 'no' : 'yes');
      // Reduced over Lively, as a new install is: Calm would have less to hold.
      await motion(win, hold === 'off' ? 'off' : hold === 'reduced' ? 'lively' : 'calm');
      await observe(win);
      if (hold === 'reduced') {
        // With movement allowed the same watch sees both fade.
        const seen = () =>
          win.evaluate(() => {
            const { questions, previews } = (globalThis as Observed).motionlooks;
            return { questions: questions.length > 0, previews: previews.length > 0 };
          });
        await win.getByTestId('help-toggle').click();
        await expect.poll(seen).toEqual({ questions: true, previews: false });
        await win.getByTestId('help-toggle').click();
        await expect(win.locator('[data-what-is-this]')).toHaveCount(0);
        await chooseMenuItem(app, 'appearance-window');
        await win.locator('[data-motion-choice="calm"]').hover();
        await expect.poll(seen).toEqual({ questions: true, previews: true });
        await win.mouse.move(1, 1);
        await win.keyboard.press('Escape');
        await expect(win.getByTestId('appearance-dialog')).toHaveCount(0);
      }
      await win.emulateMedia({
        reducedMotion: hold === 'reduced' ? 'reduce' : 'no-preference',
        forcedColors: hold === 'forced' ? 'active' : 'none',
      });
      if (hold === 'reduced') await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
      await win.evaluate(() => {
        Object.assign((globalThis as Observed).motionlooks, { questions: [], previews: [], running: [] });
      });
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        for (const mode of ['pro', 'simple'] as const) {
          expect(
            await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode),
          ).toMatchObject({ ok: true });
          await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
          const result = await win.evaluate(
            (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
            DEFAULT_LIGHT.id,
          );
          expect(result.ok).toBe(mode === 'pro');
          await win.getByTestId('help-toggle').click();
          await win.getByTestId('help-toggle').click();
          await expect(win.locator('[data-what-is-this]')).toHaveCount(0);
          await noCapture(win);
        }
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
        await expect(win.getByTestId('simple-mode')).toHaveCount(0);
      }
      await chooseMenuItem(app, 'appearance-window');
      await expect(win.getByTestId('appearance-dialog')).toBeVisible();
      await expect(win.locator('[data-motion-preview]')).toHaveCount(3);
      for (const preview of await win.locator('[data-motion-preview]').all()) {
        await expect(preview).toHaveAttribute('aria-hidden', 'true');
        const choice = win.locator(
          `[data-motion-choice="${await preview.getAttribute('data-motion-preview')}"]`,
        );
        await choice.hover();
        expect(await preview.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      }
      expect(
        await win.evaluate(() => ({
          questions: (globalThis as Observed).motionlooks.questions,
          previews: (globalThis as Observed).motionlooks.previews,
        })),
      ).toEqual({ questions: [], previews: [] });
      if (hold === 'off') await expectNoSeriousA11yIssues(win, 'motion looks in Appearance');
    } finally {
      await app.close();
    }
  });
}

test('chip-enabled Appearance samples fade decoration unconditionally on hover, with words and geometry unchanged', async () => {
  const { app } = await launchApp(WITH_CHIP);
  try {
    const win = await ready(app, 'yes');
    await motion(win, 'calm');
    await observe(win);
    await chooseMenuItem(app, 'appearance-window');
    await expect(win.getByTestId('appearance-dialog')).toBeVisible();
    await settled(win);
    for (const motion of ['calm', 'lively'] as const) {
      const choice = win.locator(`[data-motion-choice="${motion}"]`);
      const preview = choice.locator('[data-motion-preview]');
      await choice.scrollIntoViewIfNeeded();
      await win.mouse.move(1, 1);
      const before = await preview.boundingBox();
      await choice.hover();
      await expect
        .poll(() =>
          win.evaluate(
            (id) => (globalThis as Observed).motionlooks.previews.some((record) => record.target === id),
            motion,
          ),
        )
        .toBe(true);
      expect(await preview.boundingBox()).toEqual(before);
      expect(await choice.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
      await win.mouse.down();
      expect(await choice.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
      await win.mouse.up();
    }
    for (const record of await win.evaluate(() => (globalThis as Observed).motionlooks.previews)) {
      expect(record.keys).toContain('opacity');
      expect(
        record.keys.filter((key) => /transform|translate|scale|width|height|top|left/iu.test(key)),
      ).toEqual([]);
    }
    await noCapture(win);
  } finally {
    await app.close();
  }
});
