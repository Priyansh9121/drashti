import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../../helpers/helpers';
import { setMovement } from '../../helpers/shows/placeholder-slides';

/*
 * An alpha.29 motion's overlay is never clipped to its band (A024, A031): tab-pop-slide's tab-bound perimeter and seam
 * sit left of the band (authored x -46..-12), and tab-flip's takeover face turns about the tab's hinge. On a real
 * screen, every overlay node that draws must lie inside every ancestor that clips (overflow, clip-path, paint
 * containment) between the overlay and the page, in the still and all through tab-flip's takeover of tab-pop-slide.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const inputOf = (animation: string, n: number) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation,
  }),
  id: `lt-unclipped-${String(n)}`,
});

interface Reach {
  /** Overlay nodes with a drawn box. */
  readonly nodes: number;
  /** Of those, how many reach outside the band. */
  readonly outside: number;
  /** A node an ancestor clips, or an overlay that clips its own nodes. */
  readonly problems: readonly string[];
}

/** Every drawn overlay node of one lower third against every clipping ancestor of its overlay. */
const reach = (out: Page, id: string): Promise<Reach> =>
  out.evaluate((id) => {
    const layer = document.querySelector(`[data-lt-id="${id}"]`);
    const svg = layer?.querySelector('svg[data-lt-motion29]');
    const band = layer?.querySelector('[data-lt-band]');
    if (!svg || !band) return { nodes: 0, outside: 0, problems: ['no overlay'] };
    const problems: string[] = [];
    const own = getComputedStyle(svg);
    if (own.overflowX !== 'visible' || own.overflowY !== 'visible')
      problems.push(`the overlay clips its own nodes (overflow ${own.overflowX} ${own.overflowY})`);
    const clips: { name: string; box: DOMRect }[] = [];
    for (let element = svg.parentElement; element && element !== document.documentElement;) {
      const style = getComputedStyle(element);
      const why = [
        style.overflowX !== 'visible' ? `overflow-x ${style.overflowX}` : '',
        style.overflowY !== 'visible' ? `overflow-y ${style.overflowY}` : '',
        style.clipPath !== 'none' ? `clip-path ${style.clipPath}` : '',
        /paint|strict|content/u.test(style.contain) ? `contain ${style.contain}` : '',
      ].filter(Boolean);
      if (why.length > 0) {
        const tag = element.getAttribute('data-testid') ?? element.tagName.toLowerCase();
        clips.push({ name: `${tag} (${why.join(', ')})`, box: element.getBoundingClientRect() });
      }
      element = element.parentElement;
    }
    const edge = band.getBoundingClientRect();
    const beyond = (r: DOMRect, b: DOMRect) =>
      r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
    let nodes = 0;
    let outside = 0;
    for (const node of svg.querySelectorAll('[data-lt29-node]')) {
      const r = node.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) continue;
      nodes += 1;
      if (beyond(r, edge)) outside += 1;
      for (const clip of clips)
        if (beyond(r, clip.box))
          problems.push(`${node.getAttribute('data-lt29-node') ?? '?'} cut by ${clip.name}`);
    }
    return { nodes, outside, problems };
  }, id);

test('an alpha.29 overlay is never clipped to its band: tab-pop-slide’s tab and tab-flip’s turning face', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    await setMovement(app, 'bold');

    // tab-pop-slide landed: its tab-bound nodes reach left of the band, and nothing cuts them.
    await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf('tab-pop-slide', 0) });
    const slide = out.locator('[data-lt-id="lt-unclipped-0"]');
    await expect(slide).toHaveAttribute('data-lt-phase', 'still', { timeout: 10_000 });
    const landed = await reach(out, 'lt-unclipped-0');
    expect(landed.nodes, 'tab-pop-slide: its overlay draws').toBeGreaterThan(0);
    expect(landed.outside, 'tab-pop-slide: its tab reaches left of the band').toBeGreaterThan(0);
    expect(landed.problems, 'tab-pop-slide landed').toEqual([]);

    // tab-flip takes it over (its own takeover): its turning face, every frame read until it lands.
    await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf('tab-flip', 1) });
    await expect(out.locator('[data-lt-replacement-role="to"]')).toHaveCount(1, { timeout: 5_000 });
    const during: Reach[] = [];
    while ((await out.locator('[data-lt-replacement-role="to"]').count()) > 0 && during.length < 200)
      during.push(await reach(out, 'lt-unclipped-1'));
    expect(during.length, 'tab-flip: read during its takeover').toBeGreaterThan(2);
    expect(
      during.flatMap((r) => r.problems),
      'tab-flip takeover',
    ).toEqual([]);
    expect(
      Math.max(...during.map((r) => r.nodes)),
      'tab-flip: its overlay draws in the takeover',
    ).toBeGreaterThan(0);
    await expect(out.locator('[data-lt-id="lt-unclipped-1"]')).toHaveAttribute('data-lt-phase', 'still', {
      timeout: 10_000,
    });
    const flip = await reach(out, 'lt-unclipped-1');
    expect(flip.nodes, 'tab-flip: its overlay draws').toBeGreaterThan(0);
    expect(flip.problems, 'tab-flip landed').toEqual([]);
    console.info(
      `LT29-UNCLIPPED ${JSON.stringify({ landed, flip, during: { reads: during.length, outside: Math.max(...during.map((r) => r.outside)) } })}`,
    );
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 10_000 });
  } finally {
    await app.close();
  }
});
