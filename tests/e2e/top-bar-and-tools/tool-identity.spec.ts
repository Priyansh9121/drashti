import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import { contrastRatio } from '../../../src/shared/words/contrast';
import type { CombinationToolId } from '../../../src/shared/appearance/combinations/combination-contract';
import { fixtureToolHue } from './tool-identity-fixture';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { activePaint } from '../helpers/seeing/approved-appearance-axis';
import {
  importAndGetIds,
  RUN_APPEARANCE,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { chooseView } from '../helpers/seeing/playlist-view';
import { expectTopBarFold } from './top-bar-fold';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';

// This task forbids new pictures and captures, including failure artifacts.
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const TOOLS = [
  ['audio', 'Audio'],
  ['stage', 'Stage screen'],
  ['messages', 'Messages'],
  ['chat', 'Chat'],
  ['timers', 'Timers'],
  ['lower-thirds', 'Lower Thirds'],
  ['video-inputs', 'Video inputs'],
  ['picture-in-picture', 'Picture in Picture'],
  ['qr-code', 'QR code'],
  ['midi', 'MIDI controller'],
  ['osc', 'OSC control'],
] as const;

const hex = (rgb: string): string => {
  const channels =
    rgb
      .match(/[\d.]+/gu)
      ?.slice(0, 3)
      .map(Number) ?? [];
  expect(channels, `opaque colour: ${rgb}`).toHaveLength(3);
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
};

// A minimal, explicit contract fixture from the canonical shared palette. It exercises component inheritance;
// it is never a catalogue, a saved appearance, a complete combination or the global application owned by piece4.

/** What is really behind a part's own marks, or (`under`) behind the part: every ground from the window up, each drawn
 * over the one below it, so a key of smoked glass on a metal bar is read as it is seen, in sRGB. */
const groundOf = async (part: Locator, under = false): Promise<string> =>
  hex(
    await part.evaluate((node, below) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const dot = canvas.getContext('2d');
      if (!dot) throw new Error('No canvas to read colours with');
      const grounds: string[] = [];
      for (let at = below ? node.parentElement : node; at; at = at.parentElement)
        grounds.unshift(getComputedStyle(at).backgroundColor);
      for (const ground of grounds) {
        dot.fillStyle = ground;
        dot.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0, a = 0] = dot.getImageData(0, 0, 1, 1).data;
      if (a !== 255) throw new Error('No opaque fixture surface');
      return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
    }, under),
  );

const fixtureHue = (id: CombinationToolId, ground: string): string => {
  const hue = fixtureToolHue(id, ground);
  expect(contrastRatio(hue, ground), `fixture ${id}`).toBeGreaterThanOrEqual(3);
  return hue;
};

async function fixtureVars(part: Locator, vars: Record<string, string>): Promise<void> {
  await part.evaluate((node, values) => {
    for (const [key, value] of Object.entries(values)) (node as HTMLElement).style.setProperty(key, value);
  }, vars);
}

for (const size of [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
]) {
  test(`tool, playlist and group identities retain words and show state at ${size.width} × ${size.height}`, async () => {
    // An explicit data folder is retained; this spec never removes any file.
    const dir = mkdtempSync(join(tmpdir(), 'ui29-colours-'));
    const { app } = await launchApp({}, join(dir, 'data'));
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const appearance = RUN_APPEARANCE;
      if (appearance) {
        await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance);
        expect(
          await win.evaluate(
            async () => (await (globalThis as PageGlobals).drashti.appearance.view()).choice,
          ),
          'CI fixture is an explicit choice, not an ignored retired name falling back to Follow',
        ).toBe(appearance);
      }
      await sizeOperatorWindow(app, win, size);
      // The tools the top bar folds into More here, as it measures the room its live status needs (./top-bar-fold.ts).
      const inMore = await expectTopBarFold(win, `${String(size.width)} × ${String(size.height)}`);
      const rail = win.getByRole('toolbar', { name: 'Tools', exact: true });
      const more = win.getByTestId('tool-more');
      const moreMenu = win.getByTestId('tool-more-menu');
      for (const [id, name] of TOOLS) {
        const button = win.getByTestId(id === 'picture-in-picture' ? 'open-pip' : `tool-rail-${id}`);
        // The top bar folds its last tools into its More menu as it measures no room for them, each its own menuitem
        // there (top-bar-fold.ts; the lead's rulings of 16 Dec 2026, in place of 0f80bde1a's 1280 px). Such a tool is
        // read in the open menu, its colours supplied on itself (the open menu is drawn outside the toolbar), with every
        // check as a chip's.
        const folded = id !== 'picture-in-picture' && (await button.getAttribute('role')) === 'menuitem';
        expect(folded, `${name} in More`).toBe(inMore.includes(id));
        if (folded) {
          await more.click();
          await expect(moreMenu).toBeVisible();
        }
        // alpha.31 (the owner's approved picture, 22 Dec 2026): in the rail every icon is drawn in the colour's own metal
        // straight on its key, with no disc of its own. The top bar's and the More menu's take what is supplied.
        const inRail = id !== 'picture-in-picture' && !folded;
        const chip = fixtureHue(id, await groundOf(button));
        const glyph =
          contrastRatio('#ffffff', chip) >= contrastRatio('#121316', chip) ? '#ffffff' : '#121316';
        if (!inRail)
          await fixtureVars(button, {
            [`--tool-${id}-chrome`]: chip,
            [`--tool-${id}-on-chrome`]: glyph,
          });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toHaveAccessibleName(name);
        const icon = button.locator(
          id === 'picture-in-picture'
            ? ':scope > :is(svg, [data-console-icon30]):first-child'
            : `[data-tool-icon="${id}"]`,
        );
        await expect(icon).toBeVisible();
        await expect(icon).toHaveAttribute('aria-hidden', 'true');
        const drawn = await icon.evaluate((node) => {
          const s = getComputedStyle(node);
          return { fill: s.backgroundColor, glyph: s.color };
        });
        if (inRail) {
          expect(drawn.fill, `${name}: no disc`).toBe('rgba(0, 0, 0, 0)');
          const opened = await win.locator('html').getAttribute('data-appearance');
          expect(hex(drawn.glyph), `${name} in the colour's metal`).toBe(activePaint(opened ?? '').ic);
        } else {
          expect(hex(drawn.fill), `${name} supplied chip`).toBe(chip);
          expect(hex(drawn.glyph), `${name} supplied glyph`).toBe(glyph);
          expect(contrastRatio(hex(drawn.fill), await groundOf(icon, true)), name).toBeGreaterThanOrEqual(3);
        }
        expect(
          contrastRatio(hex(drawn.glyph), inRail ? await groundOf(icon) : hex(drawn.fill)),
          name,
        ).toBeGreaterThanOrEqual(4.5);
        expect((await cutOff(button)).width, name).toBe(0);
        if (folded) {
          await more.click();
          await expect(moreMenu).toBeHidden();
        }
      }
      await expect(rail.locator('button[tabindex="0"]')).toHaveCount(1);

      const file = join(dir, 'Placeholder group colour.pro6');
      writeFileSync(
        file,
        pp6Presentation({
          groups: [
            {
              name: 'Chorus',
              color: '0 0.5 1 1',
              slides: ['Placeholder first', 'Placeholder second'].map((text) => ({
                text: [{ rtf: cocoaRtf([[text, 72, [255, 255, 255]]]) }],
              })),
            },
          ],
        }),
      );
      const [presentationId = ''] = await importAndGetIds(win, [file]);
      expect(presentationId).not.toBe('');
      const made = await win.evaluate(async (id) => {
        const d = (globalThis as PageGlobals).drashti;
        const list = await d.playlists.create('Placeholder colour identities', null, false);
        if (!list.ok || !list.ids[0]) throw new Error('No playlist made');
        const added = await d.playlists.addItems(list.ids[0], null, [
          { kind: 'presentation', presentationId: id },
        ]);
        if (!added.ok) throw new Error(added.message);
        return { id: list.ids[0], before: await d.library.getPresentation(id) };
      }, presentationId);
      expect(made.before?.groups[0]?.color).toBe('#0080ff');
      await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder colour identities' }).click();
      const open = win.getByTestId('open-playlist');
      await fixtureVars(open, { '--tool-messages-list': fixtureHue('messages', await groundOf(open)) });
      await expect(open.locator('[data-playlist-identity]')).toHaveCount(1);
      const slides = open.getByTestId('slide-thumb');
      await expect(slides).toHaveCount(2);
      await chooseView(open, 'grid');
      await expect(slides.first().getByTestId('slide-group')).toHaveText('Chorus');
      // In words alone: no coloured line by a slide or on its picture (the owner, 23 Dec 2026).
      await expect(open.locator('[data-testid="group-color"], [data-group-colour-bar]')).toHaveCount(0);
      await slides.first().click();
      await expect(slides.first()).toHaveAttribute('aria-current', 'true');
      const bar = win.getByTestId('layer-bar');
      const barGround = await groundOf(bar);
      const neutral =
        contrastRatio('#ffffff', barGround) >= contrastRatio('#121316', barGround) ? '#ffffff' : '#121316';
      await fixtureVars(bar, { '--clear-slide-edge': neutral });
      const clear = win.getByRole('button', { name: 'Clear slide (on screen)', exact: true });
      await expect(clear).toHaveAttribute('data-clear-identity', 'slide');
      await expect(clear).toBeEnabled();
      // The owner replaced outlined bottom controls with solid buttons (third-look approval).
      // The current layer identity is its visible dot, not the retired outside border.
      const clearDot = clear.locator('[data-clear-identity-dot]');
      await expect(clearDot).toBeVisible();
      await expect(clearDot).toHaveAttribute('aria-hidden', 'true');
      expect(
        contrastRatio(
          hex(await clearDot.evaluate((node) => getComputedStyle(node).backgroundColor)),
          await groundOf(clear),
        ),
        'the active layer identity stays at least3:1 on its actual solid button',
      ).toBeGreaterThanOrEqual(3);
      await clear.click();
      await expect(slides.first()).not.toHaveAttribute('aria-current');
      await expect(win.getByRole('button', { name: 'Clear slide', exact: true })).toBeDisabled();
      expect(
        await win.evaluate(
          async (id) => (globalThis as PageGlobals).drashti.library.getPresentation(id),
          presentationId,
        ),
      ).toEqual(made.before);
      await expectNoSeriousA11yIssues(win, 'UI29 colour identities');
    } finally {
      await app.close();
    }
  });
}
