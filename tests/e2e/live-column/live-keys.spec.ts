import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { helpOn } from '../helpers/help';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../src/renderer/src/operator/layout/columns/arrangement-columns';

/*
 * RC9 (SC-RUN1, SC-SPECS2 class (a)): Back's, Next's and Oops's keys in Pro Mode's arranged LIVE (alpha.29,
 * ArrangementTransport.tsx, arrangement-live.css). alpha.29 had them `display: none`, which took each key out of its
 * button's name and left Help on or Alt held nothing to show. Pinned here, as the alpha.24 contract has them
 * (help/help.css) and the arranged row's look keeps them:
 *
 * - each key in its button's name, Help on or off: "Back ←", "Next Space", "Oops F9";
 * - see-through while the keys are hidden, its button's icon in sight; with Help on or Alt held the key shows and the
 *   icon gives it its place (see-through, its box kept);
 * - nothing in the row moves as the keys come and go: each button's box and every part in its flow;
 * - at every width of the live column, the approved Console bounds (its splitter, every 4 px and both ends), with Help on: each key
 *   whole inside its button's edge, over none of its words.
 *
 * Placeholder content only.
 */

const LIVE = '[data-testid="arrangement-live"]';

const NAMES = [
  ['show-back', 'Back ←'],
  ['show-next', 'Next Space'],
  ['show-oops', 'Oops F9'],
] as const;

interface ButtonRead {
  id: string;
  /** The button's box and each part in its flow (its words and icons, not its key), to the hundredth of a pixel. */
  flow: string[];
  /** Its key drawn: a box, every box round it in sight and not see-through. */
  keyShown: boolean;
  /** Its icons see-through. */
  iconsHidden: boolean;
  /** What is wrong with where its key lies: outside the button's edge, or over one of its words (by more than 0.5 px). */
  faults: string[];
}

const read = (win: Page) =>
  win.evaluate(
    ({ live, ids }) =>
      ids.map((id): ButtonRead => {
        const button = document.querySelector(`${live} [data-testid="${id}"]`);
        if (!(button instanceof HTMLElement)) throw new Error(`no ${id} in the arranged LIVE`);
        const key = button.querySelector(':scope > kbd');
        if (!key) throw new Error(`${id} has no key`);
        const hundredth = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
        const at = (r: DOMRect) => [r.left, r.top, r.width, r.height].map(hundredth).join(' ');
        const box = button.getBoundingClientRect();
        const flow = [`${id} ${at(box)}`];
        const words: DOMRect[] = [];
        for (const part of button.childNodes) {
          if (part instanceof Element) {
            const position = getComputedStyle(part).position;
            if (part.getClientRects().length === 0 || position === 'absolute' || position === 'fixed')
              continue;
            flow.push(`${part.tagName.toLowerCase()} ${at(part.getBoundingClientRect())}`);
          } else if (part.nodeType === Node.TEXT_NODE && (part.nodeValue ?? '').trim() !== '') {
            const range = document.createRange();
            range.selectNodeContents(part);
            const r = range.getBoundingClientRect();
            flow.push(`“${(part.nodeValue ?? '').trim()}” ${at(r)}`);
          }
        }
        let keyShown = key.getBoundingClientRect().width > 1;
        for (let el: Element | null = key; el && keyShown; el = el.parentElement) {
          const style = getComputedStyle(el);
          if (style.visibility !== 'visible' || Number(style.opacity) < 0.05) keyShown = false;
        }
        // Console wraps the same words and icons in paint spans. Read their actual ink and effective visibility.
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          if (!(text.nodeValue ?? '').trim() || text.parentElement?.closest('kbd, svg, [aria-hidden="true"]'))
            continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          const rect = range.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) words.push(rect);
        }
        const icons = [...button.querySelectorAll(':scope > svg, :scope > [data-console-icon30] svg')];
        const iconsHidden =
          icons.length > 0 &&
          icons.every((svg) => {
            for (let el: Element | null = svg; el && el !== button; el = el.parentElement)
              if (Number(getComputedStyle(el).opacity) < 0.05) return true;
            return false;
          });
        const faults: string[] = [];
        const k = key.getBoundingClientRect();
        const inner = {
          left: box.left + button.clientLeft,
          top: box.top + button.clientTop,
          right: box.left + button.clientLeft + button.clientWidth,
          bottom: box.top + button.clientTop + button.clientHeight,
        };
        if (
          k.left < inner.left - 0.5 ||
          k.right > inner.right + 0.5 ||
          k.top < inner.top - 0.5 ||
          k.bottom > inner.bottom + 0.5
        )
          faults.push(
            `${id}: its key ${at(k)} outside its edge ${[inner.left, inner.top, inner.right, inner.bottom].map(hundredth).join(' ')}`,
          );
        for (const w of words) {
          const across = Math.min(k.right, w.right) - Math.max(k.left, w.left);
          const down = Math.min(k.bottom, w.bottom) - Math.max(k.top, w.top);
          if (across > 0.5 && down > 0.5) faults.push(`${id}: its key ${at(k)} over its words ${at(w)}`);
        }
        return { id, flow, keyShown, iconsHidden, faults };
      }),
    { live: LIVE, ids: NAMES.map(([id]) => id) },
  );

test('Pro Mode’s arranged LIVE: Back’s, Next’s and Oops’s keys in their names, shown with Help on or Alt held in their icons’ place, nothing moving, and at every width of the live column each key inside its button and over none of its words', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 800 });
    const live = win.locator(LIVE);
    await expect(live.getByTestId('live-transport')).toBeVisible();
    const help = win.getByTestId('help-toggle');
    await expect(help).toHaveAttribute('aria-pressed', 'false');

    // In their names all the while (a11y.spec.ts reads Back's and Oops's; Next's is its aria-label).
    for (const [id, name] of NAMES) await expect(live.getByTestId(id), id).toHaveAccessibleName(name);

    // At rest: every key see-through, every icon in sight.
    const rest = await read(win);
    for (const b of rest) {
      expect(b.keyShown, `${b.id}: its key hidden at rest`).toBe(false);
      expect(b.iconsHidden, `${b.id}: its icon in sight at rest`).toBe(false);
    }
    const flowAtRest = rest.map((b) => b.flow);

    // Alt held for a look: the keys show in their icons' place, nothing moves.
    await win.keyboard.down('Alt');
    await expect
      .poll(async () => (await read(win)).every((b) => b.keyShown), { message: 'the keys with Alt' })
      .toBe(true);
    const alt = await read(win);
    for (const b of alt)
      expect(b.iconsHidden, `${b.id}: its icon gives its key its place with Alt`).toBe(true);
    expect(
      alt.map((b) => b.flow),
      'Alt held: nothing in the row moved',
    ).toEqual(flowAtRest);
    expect(
      alt.flatMap((b) => b.faults),
      'Alt held: each key inside its button, over no word',
    ).toEqual([]);
    await win.keyboard.up('Alt');
    await expect
      .poll(async () => (await read(win)).some((b) => b.keyShown), { message: 'the keys hidden again' })
      .toBe(false);

    // Help on: the same, and still in their names.
    await helpOn(win);
    await expect
      .poll(async () => (await read(win)).every((b) => b.keyShown), { message: 'the keys with Help on' })
      .toBe(true);
    expect(
      (await read(win)).map((b) => b.flow),
      'Help on: nothing in the row moved',
    ).toEqual(flowAtRest);
    for (const [id, name] of NAMES)
      await expect(live.getByTestId(id), `${id}, Help on`).toHaveAccessibleName(name);

    // The live column from its least to its most by its splitter, Help on: each key inside its button, over no word.
    const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
    const columns = arrangementColumns(arrangementGrid('console', 1280), 1280);
    const bounds = columns.dividers.find((divider) => divider.column === 'live');
    if (!bounds) throw new Error('Missing Console live bounds');
    await expect(splitter).toHaveAttribute('aria-valuemin', String(bounds.min));
    await expect(splitter).toHaveAttribute('aria-valuemax', String(bounds.max));
    const initial = Number(await splitter.getAttribute('aria-valuenow'));
    const grip = await splitter.boundingBox();
    if (!grip) throw new Error('no live-column splitter');
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    const widths = [bounds.min];
    for (let width = bounds.min + 4; width < bounds.max; width += 4) widths.push(width);
    widths.push(bounds.max);
    const faults: string[] = [];
    await win.mouse.move(x, y);
    await win.mouse.down();
    try {
      for (const width of widths) {
        await win.mouse.move(x + initial - width, y);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(width));
        const now = await read(win);
        for (const b of now) {
          if (!b.keyShown) faults.push(`${b.id}: its key not shown at ${String(width)} px`);
          faults.push(...b.faults.map((f) => `${f} at ${String(width)} px`));
        }
      }
    } finally {
      await win.mouse.up();
    }
    expect(faults, 'at every width of the live column').toEqual([]);
  } finally {
    await app.close();
  }
});
