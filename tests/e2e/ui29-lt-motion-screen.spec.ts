import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../src/shared/lt-motion-29';
import type { LtMotion29 } from '../../src/shared/lt-motion-29/contract';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { setMovement } from './placeholder-slides';

/*
 * The alpha.29 lower-third motions (src/shared/lt-motion-29) on a real screen: each registered item, shown under its
 * reviewed-48 id (the saved animation), draws its overlay (svg[data-lt-motion29]) over the band on the screens' one
 * frame loop: its in moves the nodes, it settles, its on-air loop moves them, its out plays, and the layer goes.
 * Placeholder words only. Ids: LT29_MOTION_IDS (a comma list), else every registered item. Failures name id and phase.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Seen {
  /** The view's phase (in, still, out) or 'none' once the layer is gone. */
  phase: string;
  /** The overlay's own opacity ('' = shown). */
  shown: string;
  /** Every node's paint (geometry attributes and style), in scene order. */
  nodes: string;
  /** The native faces' paint (words, accent, flare, panel). */
  native: string;
  /** The layer's words. */
  words: string;
}

/** What the screen paints each frame for this long. */
const watch = (out: Page, ms: number): Promise<Seen[]> =>
  out.evaluate(async (span) => {
    const seen: Seen[] = [];
    const end = performance.now() + span;
    const paint = (e: Element) => e.getAttribute('style') ?? '';
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      const root = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
      const svg = root?.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
      if (!root) {
        seen.push({ phase: 'none', shown: '', nodes: '', native: '', words: '' });
        continue;
      }
      const nodes = svg
        ? [...svg.querySelectorAll('[data-lt29-node]')]
            .map((n) =>
              [...n.attributes]
                .filter((a) => a.name !== 'data-lt29-part')
                .map((a) => `${a.name}=${a.value}`)
                .join(' '),
            )
            .join(' | ')
        : 'no-overlay';
      const native = [
        ...root.querySelectorAll(
          '[data-lt-band], [data-lt-reviewed-words], [data-lt-reviewed-accent], [data-lt-reviewed-flare], [data-lt-design-panel]',
        ),
      ]
        .map(paint)
        .join(' | ');
      seen.push({
        phase: root.dataset['ltPhase'] ?? '',
        shown: svg?.style.opacity ?? 'no-overlay',
        nodes,
        native,
        words: root.textContent,
      });
    }
    return seen;
  }, ms);

/** A takeover frame by frame: the pictures drawn, the incoming overlay's paint and the outgoing words' opacity. */
const watchTakeover = (out: Page, ms: number) =>
  out.evaluate(async (span) => {
    const seen: { layers: number; roles: string; incoming: string; outgoingWords: string }[] = [];
    const end = performance.now() + span;
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      const roots = [...document.querySelectorAll<HTMLElement>('[data-testid="lower-third-layer"]')];
      const to = roots.find((r) => r.dataset['ltReplacementRole'] === 'to');
      const from = roots.find((r) => r.dataset['ltReplacementRole'] === 'from');
      seen.push({
        layers: roots.length,
        roles: roots
          .map((r) => r.dataset['ltReplacementRole'] ?? '')
          .filter(Boolean)
          .join(','),
        incoming: [...(to?.querySelectorAll('svg[data-lt-motion29] [data-lt29-node]') ?? [])]
          .map((n) => [...n.attributes].map((a) => `${a.name}=${a.value}`).join(' '))
          .join(' | '),
        outgoingWords: [...(from?.querySelectorAll<HTMLElement>('[data-lt-word-face]') ?? [])]
          .map((w) => w.style.opacity)
          .join(','),
      });
    }
    return seen;
  }, ms);

const inputOf = (id: string, n: number) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation: id,
  }),
  id: `lt-motion-${String(n)}`,
});

const ids = (): string[] => {
  const asked = (process.env['LT29_MOTION_IDS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const registered = ltMotionIds29();
  for (const id of asked) if (!registered.includes(id)) throw new Error(`${id}: no LtMotion29 is registered`);
  return asked.length > 0 ? asked : [...registered];
};

const distinct = (frames: Seen[], key: 'nodes' | 'native') => new Set(frames.map((f) => f[key])).size;

test('every alpha.29 lower-third motion comes in, settles, loops on air and goes out on a screen (Bold), one in Calm, and (LT29_MOTION_TAKEOVER=1) a takeover', async () => {
  const list = ids();
  test.setTimeout(60_000 + list.length * 20_000);
  const motions = list.map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
    return motion;
  });
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
    let n = 0;
    const run = async (motion: LtMotion29, movement: 'bold' | 'calm') => {
      const what = (phase: string) => `${motion.id} (${movement}), ${phase}`;
      await setMovement(app, movement);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
      const inMs = movement === 'calm' ? 250 : motion.owns.includes('in') ? motion.inMs : 1200;
      const outMs = movement === 'calm' ? 180 : motion.owns.includes('out') ? motion.outMs : 1200;
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(motion.id, n++) });
      const coming = await watch(out, inMs + 900);
      const ins = coming.filter((f) => f.phase === 'in');
      const overlay = coming.filter((f) => f.nodes !== 'no-overlay' && f.nodes !== '');
      expect(overlay.length, what('the overlay svg[data-lt-motion29] is drawn')).toBeGreaterThan(0);
      expect(
        ins.length,
        what(
          `in frames (${coming
            .slice(0, 3)
            .map((f) => f.phase)
            .join(' / ')})`,
        ),
      ).toBeGreaterThan(2);
      if (movement === 'bold') {
        if (motion.owns.includes('in'))
          expect(distinct(ins, 'nodes'), what('in: the nodes move as it comes in')).toBeGreaterThan(2);
        else
          expect(
            distinct(ins, 'native'),
            what('in (native): the reviewed faces move as it comes in'),
          ).toBeGreaterThan(2);
      } else expect(distinct(ins, 'native'), what('in: it fades in')).toBeGreaterThan(1);
      const last = coming.at(-1);
      expect(last?.phase, what(`settles to hold (last ${last?.phase ?? ''})`)).toBe('still');
      expect(last?.words ?? '', what('the words are on screen')).toContain('Placeholder name');
      await expect(out.getByTestId('lower-third-layer'), what('Placeholder name visible')).toContainText(
        'Placeholder name',
      );
      if (motion.owns.includes('still')) {
        expect(last?.shown, what('still: the overlay is shown on air')).toBe('');
        if (movement === 'bold' && motion.loopMs > 0) {
          // A loop may move overlay nodes or only the native faces it owns (plate-breath swells only the native accent).
          const stills = (await watch(out, 1500)).filter((f) => f.phase === 'still');
          expect(
            Math.max(distinct(stills, 'nodes'), distinct(stills, 'native')),
            what('still: its on-air loop moves the picture over 1.5 s'),
          ).toBeGreaterThan(1);
        }
      }

      await dispatch(win, { type: 'hideLowerThird' });
      const going = await watch(out, outMs + 900);
      const outs = going.filter((f) => f.phase === 'out');
      expect(
        outs.length,
        what(
          `out frames (${going
            .slice(0, 3)
            .map((f) => f.phase)
            .join(' / ')})`,
        ),
      ).toBeGreaterThan(1);
      // An owned out may move overlay nodes or only the native faces (tab-pop-slide contracts panel + accent).
      if (movement === 'bold' && motion.owns.includes('out'))
        expect(
          Math.max(distinct(outs, 'nodes'), distinct(outs, 'native')),
          what('out: the picture moves as it goes'),
        ).toBeGreaterThan(1);
      expect(going.at(-1)?.phase, what('out: the layer is gone')).toBe('none');
      await expect(out.locator('svg[data-lt-motion29]'), what('the overlay is gone')).toHaveCount(0);
    };
    for (const motion of motions) await run(motion, 'bold');
    // A takeover (the existing Take: a second one shown while one is up), for the first item that draws its own.
    // Only with LT29_MOTION_TAKEOVER=1: today no screen passes state.lowerThirdTakeover to LowerThirdView (Scene.tsx),
    // so on a screen A goes at once and B plays its in (HANDOVER §10b). Turn it on once that is wired.
    const taking =
      process.env['LT29_MOTION_TAKEOVER'] === '1'
        ? motions.find((m) => m.owns.includes('takeover'))
        : undefined;
    if (taking) {
      const what = (phase: string) => `${taking.id} (bold), ${phase}`;
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(taking.id, n++) });
      await expect(out.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 5_000,
      });
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(taking.id, n++) });
      const frames = await watchTakeover(out, taking.takeoverMs + 900);
      const both = frames.filter((f) => f.roles === 'from,to');
      expect(
        both.length,
        what(
          `takeover: both drawn (${frames
            .slice(0, 3)
            .map((f) => f.roles)
            .join(' / ')})`,
        ),
      ).toBeGreaterThan(2);
      expect(
        new Set(both.map((f) => f.incoming)).size,
        what('takeover: the incoming nodes move'),
      ).toBeGreaterThan(2);
      expect(
        new Set(both.map((f) => f.outgoingWords)).size,
        what('takeover: the outgoing words go'),
      ).toBeGreaterThan(1);
      const settled = frames.at(-1);
      expect(settled?.roles, what('takeover: one is left')).toBe('');
      expect(settled?.layers, what('takeover: one is left')).toBe(1);
      await expect(out.getByTestId('lower-third-layer'), what('takeover: Placeholder name')).toContainText(
        'Placeholder name',
      );
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer'), what('takeover: then out')).toHaveCount(0, {
        timeout: 5_000,
      });
    }
    const calm = motions[0];
    if (calm) await run(calm, 'calm');
  } finally {
    await app.close();
  }
});
