import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../src/renderer/src/operator/layout/columns/arrangement-columns';
import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { shortcutText } from '../../../src/shared/controls/keymap';
import type { PageGlobals } from '../helpers/helpers';
import { holdStill, openSection } from '../helpers/helpers';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from '../helpers/seeing/live-tools';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { settled } from '../helpers/a11y';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueReady, setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { hallContentsId, heldOnHall, pagesBack, type CuePages } from '../video-cue/cue-pages-back';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { resolve } from 'node:path';

const MOD_ENTER = process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter';
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
] as const;

/**
 * Actual native words/icons/keys inside the production buttons; no cloned or forced-visible content.
 *
 * alpha.29, Pro Mode (lead-approved, 16 Dec: "the arranged row is 1.6× Back by design"): the row is the Console
 * arrangement's Back · Next · Oops (`live-transport` in ArrangementLive's `arrangement-live`; 68105b6ba, d10581c36,
 * 2d2aa5976 ArrangementTransport), "a `1fr 1.6fr auto` grid" (design-zones/BUILD-SPEC.md:80). There each key lies out
 * of the flow over its button's icon, its box kept while it is see-through (90427b4a45, RC9, arrangement-live.css), so
 * an arranged key is read where it lies; Simple Mode's live column (alpha.28) is read exactly as before.
 */
const nextBackFit = (win: Page) =>
  win.evaluate(() => {
    const rect = (r: DOMRect) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
    const live = document
      .querySelector('[data-testid="show-next"]')
      ?.parentElement?.closest('[data-testid="arrangement-live"]');
    const arranged = live instanceof HTMLElement;
    const buttons = ['show-back', 'show-next'].map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!(el instanceof HTMLElement)) throw new Error(`Missing actual ${id}`);
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const innerLeft = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
      const innerRight = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
      const parts = [];
      for (const child of el.childNodes) {
        if (child instanceof Element) {
          if (child.getClientRects().length === 0) continue;
          const partStyle = getComputedStyle(child);
          if (partStyle.position === 'absolute' || partStyle.position === 'fixed') continue;
          parts.push({
            kind: child.tagName.toLowerCase(),
            text: child.textContent.trim(),
            rect: rect(child.getBoundingClientRect()),
            marginLeft: partStyle.marginLeft,
            marginRight: partStyle.marginRight,
          });
        } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
          const range = document.createRange();
          range.selectNodeContents(child);
          parts.push({
            kind: 'word',
            text: child.textContent.trim(),
            rect: rect(range.getBoundingClientRect()),
            marginLeft: '0px',
            marginRight: '0px',
          });
        }
      }
      if (parts.length === 0) throw new Error(`No actual content measured in ${id}`);
      const left = Math.min(...parts.map((p) => p.rect.x));
      const right = Math.max(...parts.map((p) => p.rect.x + p.rect.width));
      // Its words and chevron alone (alpha.27, item 2): their middle against the button's, its key's room or not.
      const seen = parts.filter((p) => p.kind !== 'kbd');
      const seenLeft = Math.min(...seen.map((p) => p.rect.x));
      const seenRight = Math.max(...seen.map((p) => p.rect.x + p.rect.width));
      // The arranged row's key (90427b4a45): its box drawn out of the flow, as the flow's key had its box before. Where
      // it lies, as live-keys.spec.ts pins it: inside its button's edge, over none of its words (by over 0.5 px).
      const key = el.querySelector(':scope > kbd');
      const k =
        arranged &&
        key !== null &&
        key.getClientRects().length > 0 &&
        ['absolute', 'fixed'].includes(getComputedStyle(key).position)
          ? key.getBoundingClientRect()
          : null;
      const keyFaults: string[] = [];
      if (k !== null) {
        const edge = {
          left: box.left + el.clientLeft,
          top: box.top + el.clientTop,
          right: box.left + el.clientLeft + el.clientWidth,
          bottom: box.top + el.clientTop + el.clientHeight,
        };
        if (
          k.left < edge.left - 0.5 ||
          k.right > edge.right + 0.5 ||
          k.top < edge.top - 0.5 ||
          k.bottom > edge.bottom + 0.5
        )
          keyFaults.push(`key ${JSON.stringify(rect(k))} outside the edge ${JSON.stringify(edge)}`);
        for (const word of parts.filter((p) => p.kind === 'word')) {
          const across = Math.min(k.right, word.rect.x + word.rect.width) - Math.max(k.left, word.rect.x);
          const down = Math.min(k.bottom, word.rect.y + word.rect.height) - Math.max(k.top, word.rect.y);
          if (across > 0.5 && down > 0.5)
            keyFaults.push(`key ${JSON.stringify(rect(k))} over “${word.text}” ${JSON.stringify(word.rect)}`);
        }
      }
      return {
        id,
        rect: rect(box),
        innerLeft,
        innerRight,
        paddingLeft: style.paddingLeft,
        paddingRight: style.paddingRight,
        gap: style.columnGap,
        requiredWidth: right - left + box.width - (innerRight - innerLeft),
        fitsPadding: left >= innerLeft - 0.5 && right <= innerRight + 0.5,
        wordsOffCentre: (seenLeft + seenRight) / 2 - (box.left + box.right) / 2,
        // Its key's box drawn: in the flow (alpha.28, Simple Mode), or out of it in the arranged row (90427b4a45).
        keyShown: parts.some((p) => p.kind === 'kbd') || k !== null,
        keyFaults,
        parts,
      };
    });
    const next = document.querySelector('[data-testid="show-next"]');
    const group = next?.parentElement;
    const picture = document.querySelector('[data-testid="next-up"]');
    if (!group || !picture) throw new Error('Missing actual Next/Back row or next picture');
    const style = getComputedStyle(group);
    // The arranged row's third track, Oops (BUILD-SPEC.md:80's `auto`: as wide as Oops itself), last in the row.
    const oops = arranged ? group.querySelector(':scope > [data-testid="show-oops"]') : null;
    if (arranged && !oops) throw new Error('Missing actual Oops in the arranged Back · Next · Oops row');
    const oopsBox = oops?.getBoundingClientRect() ?? null;
    // Use CSS Grid itself for its engine-specific fractional-track rounding, with the decided ratio and gap as
    // independent literals. The production row's track declaration is never copied into this oracle. Comparing both
    // resulting widths exactly catches a changed ratio even when its error is far below half a pixel. The arranged row
    // (Pro Mode, alpha.29): the design's 1 : 1.6 and 6 px gap (design-zones/BUILD-SPEC.md:80 `1fr 1.6fr auto`; the
    // approved mock's `.transport`, design-zones/mock.src.html:124, `gap: 6px`), its `auto` track Oops's own width.
    const oracle = document.createElement('div');
    const contentWidth =
      group.getBoundingClientRect().width -
      parseFloat(style.borderLeftWidth) -
      parseFloat(style.borderRightWidth) -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight);
    Object.assign(oracle.style, {
      position: 'fixed',
      visibility: 'hidden',
      pointerEvents: 'none',
      display: 'grid',
      gridTemplateColumns: oopsBox
        ? `minmax(0, 1fr) minmax(0, 1.6fr) ${String(oopsBox.width)}px`
        : 'minmax(0, 1fr) minmax(0, 1.8fr)',
      columnGap: style.columnGap,
      width: `${String(contentWidth)}px`,
      padding: '0',
      border: '0',
      boxSizing: 'content-box',
    });
    const expectedBack = document.createElement('div');
    const expectedNext = document.createElement('div');
    oracle.append(expectedBack, expectedNext);
    document.body.append(oracle);
    const expectedWidths = [
      expectedBack.getBoundingClientRect().width,
      expectedNext.getBoundingClientRect().width,
    ];
    oracle.remove();
    const card = picture.closest<HTMLElement>('[data-testid="up-next"]');
    const cardBox = card?.getBoundingClientRect();
    const cardStyle = card ? getComputedStyle(card) : null;
    return {
      upNextCard:
        card && cardBox && cardStyle
          ? {
              left: cardBox.left,
              pictureStart: cardBox.left + card.clientLeft + parseFloat(cardStyle.paddingLeft),
            }
          : null,
      expectedWidths,
      contentWidth: group.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      gap: style.columnGap,
      picture: rect(picture.getBoundingClientRect()),
      buttons,
      // Pro Mode's arranged LIVE (alpha.29): the row, its Oops, and LIVE's own sides (inside any edge it has).
      arranged,
      oops: oopsBox ? rect(oopsBox) : null,
      live:
        live instanceof HTMLElement
          ? {
              left: live.getBoundingClientRect().left + live.clientLeft,
              right: live.getBoundingClientRect().left + live.clientLeft + live.clientWidth,
            }
          : null,
    };
  });

/**
 * Full supported width sweep in this owned new spec; the original native width guards remain read-only. Since alpha.28
 * (UI P5; the owner's "B, picture below", 11 Dec): Next 1.8 times as wide as Back, both keys at every width, the next
 * picture on the line under them from Back's left edge. Simple Mode keeps exactly that (its live column is alpha.28's:
 * CHANGES-29.md Layout §9, "Simple Mode: the alpha.28 layout").
 *
 * Pro Mode since alpha.29 (lead-approved, 16 Dec: "the arranged row is 1.6× Back by design, so update the width sweep
 * to that, equally strict"; the Console arrangement, 68105b6ba, d10581c36, with the arranged LIVE of 2d2aa5976): Back ·
 * Next · Oops on one row, "a `1fr 1.6fr auto` grid" (design-zones/BUILD-SPEC.md:80), so Back and Next take the design's
 * exact 1 : 1.6 shares of the row less Oops and its 6 px gaps, as exact as the 1 : 1.8 shares were; both keys at every
 * width, each where the arranged row puts it (90427b4a45: out of the flow over its icon, inside its edge, over none of
 * its words); the row's sides on LIVE's, 12 px in (arrangement-live.css `.arrangement-live-actions`, padding 4px 12px
 * 8px), to the sweep's half pixel; Up next's picture over the row (BUILD-SPEC.md:65 and :82: "program, Up next, LIVE's
 * warning lines, Back · Next · Oops"), still from Back's left edge (both 12 px in, as a28-ui-live-nextback's 77053ae96).
 */
async function sweepNextBackFit(win: Page, pro: boolean) {
  const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
  const viewport = await win.evaluate(() => innerWidth);
  const roomy = await win.evaluate(() => innerWidth >= 1200 && innerHeight >= 780);
  const inset = roomy ? 16 : 12;
  const approved = arrangementColumns(arrangementGrid('console', viewport), viewport).dividers.find(
    (d) => d.column === 'live',
  );
  if (!approved) throw new Error('Missing approved Console live bounds');
  const least = pro ? approved.min : 300;
  const most = pro ? approved.max : 620;
  await expect(splitter).toHaveAttribute('aria-valuemin', String(least));
  await expect(splitter).toHaveAttribute('aria-valuemax', String(most));
  const initial = Number(await splitter.getAttribute('aria-valuenow'));
  const box = await splitter.boundingBox();
  if (!box) throw new Error('Missing actual live-column splitter');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const records = [];
  await win.mouse.move(x, y);
  await win.mouse.down();
  try {
    for (let width = least; width <= most; width++) {
      await win.mouse.move(x + initial - width, y);
      await expect(splitter).toHaveAttribute('aria-valuenow', String(width));
      const fit = await nextBackFit(win);
      const [back, next] = fit.buttons;
      if (!back || !next) throw new Error('Both real navigation buttons must be measured');
      // Added: Pro Mode measured in the arranged LIVE, Simple Mode in its own live column.
      expect(
        fit.arranged,
        `${pro ? 'Pro' : 'Simple'} Mode's own Back and Next at column ${String(width)}`,
      ).toBe(pro);
      expect(back.keyShown, `Back's key at column ${String(width)}`).toBe(true);
      expect(next.keyShown, `Next's key at column ${String(width)}`).toBe(true);
      const share = pro ? '1:1.6' : '1:1.8';
      expect(back.rect.width, `Back's exact ${share} grid share at column ${String(width)}`).toBe(
        fit.expectedWidths[0],
      );
      expect(next.rect.width, `Next's exact ${share} grid share at column ${String(width)}`).toBe(
        fit.expectedWidths[1],
      );
      for (const button of fit.buttons) {
        expect(
          button.fitsPadding,
          `${button.id} contains every word/icon/key at column ${String(width)}`,
        ).toBe(true);
        // The owner's review of 8 Dec, item 2: the words and chevron in the button's middle, the key shown or not.
        expect(
          Math.abs(button.wordsOffCentre),
          `${button.id}'s words and chevron centred at column ${String(width)}: ${JSON.stringify(button)}`,
        ).toBeLessThanOrEqual(1);
        // The arranged row's key, out of the flow (90427b4a45): inside its button's edge, over none of its words.
        expect(
          button.keyFaults,
          `${button.id}'s key inside its edge, over no word, at column ${String(width)}`,
        ).toEqual([]);
      }
      // Back, then Next (alpha.28 UI P5; until then Back, the picture, Next, the pair centred under LIVE: alpha.27, the
      // owner's review of 8 Dec, item 2).
      expect(back.rect.x + back.rect.width).toBeLessThanOrEqual(next.rect.x);
      if (pro) {
        // Pro Mode (alpha.29, lead-approved, 16 Dec): Back · Next · Oops on one row (BUILD-SPEC.md:80, 2d2aa5976
        // ArrangementTransport), the row's sides on LIVE's, 12 px in (arrangement-live.css), to the sweep's half
        // pixel; Up next's picture over the row (BUILD-SPEC.md:65, :82), from Back's left edge as before.
        const { oops, live } = fit;
        expect(fit.gap, 'approved Console spacing').toBe(roomy ? '10px' : '8px');
        if (!oops || !live) throw new Error('Missing actual Oops or arranged LIVE');
        expect(
          next.rect.x + next.rect.width,
          `Next before Oops at column ${String(width)}`,
        ).toBeLessThanOrEqual(oops.x);
        expect(next.rect.y, `Next on Back's row at column ${String(width)}`).toBe(back.rect.y);
        expect(oops.y, `Oops on Back's row at column ${String(width)}`).toBe(back.rect.y);
        expect(
          Math.abs(back.rect.x - (live.left + inset)),
          `the row's approved${String(inset)}px start inset at column ${String(width)}`,
        ).toBeLessThanOrEqual(0.5);
        expect(
          Math.abs(oops.x + oops.width - (live.right - inset)),
          `the row's approved${String(inset)}px end inset at column ${String(width)}`,
        ).toBeLessThanOrEqual(0.5);
        expect(
          fit.picture.y + fit.picture.height,
          `Up next's picture over the row at column ${String(width)}`,
        ).toBeLessThanOrEqual(back.rect.y);
      } else {
        // Simple Mode (alpha.28 UI P5, unchanged): the next picture on the line under Back and Next.
        expect(fit.picture.y).toBeGreaterThanOrEqual(back.rect.y + back.rect.height);
      }
      if (pro) {
        if (!fit.upNextCard) throw new Error('Missing approved Up next card');
        expect(Math.abs(fit.upNextCard.left - back.rect.x), 'the card aligns with Back').toBeLessThanOrEqual(
          0.5,
        );
        expect(
          Math.abs(fit.picture.x - fit.upNextCard.pictureStart),
          'the picture respects its card padding',
        ).toBeLessThanOrEqual(0.5);
      } else expect(Math.abs(fit.picture.x - back.rect.x)).toBeLessThanOrEqual(0.5);
      records.push({ width, ...fit });
    }
  } finally {
    await win.mouse.up();
  }
  return records;
}

for (const { name, contentWidth } of [
  {
    name: 'Alt hint diagnosis: native Alt reveals Next at 1024 × 645 after quick-bar and Undo setup',
    contentWidth: null,
  },
  {
    name: 'Windows width diagnosis: native Alt reveals Next with the retained 330px effective content width',
    contentWidth: 330,
  },
] as const) {
  test(name, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_UNDO_LINE: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      expect(
        (
          await win.evaluate(() =>
            (globalThis as PageGlobals).drashti.quickBar.set([
              { kind: 'message', templateId: 'placeholder-message-1', label: 'Placeholder hello' },
              { kind: 'message', templateId: 'placeholder-message-2', label: 'Placeholder thanks' },
            ]),
          )
        ).ok,
      ).toBe(true);
      await expect(win.getByTestId('quick-bar').getByRole('button')).toHaveCount(2);
      expect(
        (
          await win.evaluate(
            (look) =>
              (globalThis as PageGlobals).drashti.lowerThirds.save(null, {
                lines: ['Placeholder one', 'Placeholder title', ''],
                look,
                where: 'hall',
                animation: 'fade-quick',
              }),
            DEFAULT_LOWER_THIRD_LOOK,
          )
        ).ok,
      ).toBe(true);
      await openSection(win, 'lower-thirds');
      await win.getByTestId('lower-thirds-panel').getByTestId('lower-third-delete').click();
      await expect(win.getByTestId('undo-removal')).toContainText('Deleted “Placeholder one”');
      // Match the failed test's viewport request, rather than changing its column or native-window geometry.
      await win.setViewportSize(SIZES[0]);
      await expect
        .poll(() => win.evaluate(() => [window.innerWidth, window.innerHeight]))
        .toEqual([1024, 645]);
      const help = win.getByTestId('help-toggle');
      await expect(help).toHaveAttribute('aria-pressed', 'false');
      const read = () =>
        win.evaluate(() => {
          const rect = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          };
          const key = (selector: string) => {
            const el = document.querySelector(selector);
            if (!el) throw new Error(`Missing real key: ${selector}`);
            const style = getComputedStyle(el);
            const ancestors = [];
            for (let at: Element | null = el; at; at = at.parentElement) {
              const s = getComputedStyle(at);
              ancestors.push({ tag: at.tagName, visibility: s.visibility, opacity: s.opacity });
            }
            return {
              rect: rect(el),
              display: style.display,
              visibility: style.visibility,
              opacity: style.opacity,
              className: el.getAttribute('class'),
              seen:
                el.getBoundingClientRect().width > 1 &&
                ancestors.every((a) => a.visibility === 'visible' && Number(a.opacity) >= 0.05),
            };
          };
          const next = document.querySelector('[data-testid="show-next"]');
          const group = next?.parentElement;
          if (!next || !group) throw new Error('Missing real Next group');
          const groupStyle = getComputedStyle(group);
          return {
            viewport: [window.innerWidth, window.innerHeight],
            focused: document.hasFocus(),
            keysHidden: document.documentElement.hasAttribute('data-keys-hidden'),
            rootFontSize: getComputedStyle(document.documentElement).fontSize,
            next: key('[data-testid="show-next"] kbd'),
            undo: key('[data-testid="undo-removal"] kbd'),
            group: {
              rect: rect(group),
              computedWidth: groupStyle.width,
              contentWidth:
                group.clientWidth - parseFloat(groupStyle.paddingLeft) - parseFloat(groupStyle.paddingRight),
              containerName: groupStyle.containerName,
              containerType: groupStyle.containerType,
              paddingLeft: groupStyle.paddingLeft,
              paddingRight: groupStyle.paddingRight,
            },
            controls: [
              ...document.querySelectorAll(
                '[data-zone="bar"] button, [data-testid="quick-bar"] button, [data-testid="show-back"], [data-testid="show-next"], [data-testid="show-oops"], [data-testid="undo-removal"] button',
              ),
            ]
              .filter((el) => el.getClientRects().length > 0 && !el.matches('[data-what-is-this]'))
              .map((el) => ({
                name:
                  el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent.trim(),
                rect: rect(el),
              })),
          };
        });
      const settleControls = async () => {
        let last = '';
        let since = Date.now();
        await expect
          .poll(async () => {
            const controls = JSON.stringify((await read()).controls);
            if (controls !== last) {
              last = controls;
              since = Date.now();
            }
            return Date.now() - since >= 600;
          })
          .toBe(true);
      };
      await settleControls();
      // The separate default case keeps the original 1024px Alt/Help and fixed-geometry checks.
      // The approved rail/middle budget leaves335.25px of LIVE at1040, below this target's354.25px.
      // Retain exact330px content and real pointer input at the approved1280px fixture instead.
      if (contentWidth !== null) {
        await sizeOperatorWindow(app, win, { width: 1280, height: 645 });
        await settleControls();
        expect((await read()).viewport).toEqual([1280, 645]);
        const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
        const before = Number(await splitter.getAttribute('aria-valuenow'));
        const delta = (await read()).group.contentWidth - contentWidth;
        const maximum = Number(await splitter.getAttribute('aria-valuemax'));
        expect(
          maximum,
          'the exact 330px pointer target is reachable in the fixed viewport',
        ).toBeGreaterThanOrEqual(before - delta);
        console.log(
          'ui3-330-pointer-reachability',
          JSON.stringify({ before, maximum, delta, requested: before - delta, contentWidth }),
        );
        const box = await splitter.boundingBox();
        if (!box) throw new Error('Missing real live-column splitter');
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await win.mouse.move(x, y);
        await win.mouse.down();
        await win.mouse.move(x + delta, y);
        await win.mouse.up();
        // A drag lands on whole pixels (ui/panels/Splitter.tsx: its clamp rounds, as it always has). alpha.28's live column
        // was a whole 380 px here; the Console arrangement's (68105b6ba, d10581c36) defaults to the 1024-to-1280
        // interpolation, 302.5 px at 1040 (arrangement-grid.ts DEFINITIONS.console [300, 340], 6883eeb92; BUILD-SPEC.md
        // §2: "between those, interpolate linearly"), so the drag's whole pixels are that sum rounded as it rounds it.
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.round(before - delta)));
        await expect.poll(async () => (await read()).group.contentWidth).toBe(contentWidth);
        await settleControls();
      }
      const atRest = await read();
      const fitAtRest = await nextBackFit(win);
      expect(atRest.keysHidden).toBe(true);
      expect(atRest.next.seen).toBe(false);
      expect(atRest.undo.seen).toBe(false);
      const hallBefore = await snapshot(win);
      await win.keyboard.down('Alt');
      await expect.poll(async () => (await read()).keysHidden).toBe(false);
      await expect.poll(async () => (await read()).undo.seen).toBe(true);
      await holdStill(
        async () => (await read()).undo.seen,
        600,
        'native Alt is held and an independent, non-width-gated real key remains visible',
      );
      const alt = await read();
      expect(alt.controls).toEqual(atRest.controls);
      expect(await nextBackFit(win)).toEqual(fitAtRest);
      await win.keyboard.up('Alt');
      await expect.poll(async () => (await read()).keysHidden).toBe(true);
      const released = await read();
      await help.click();
      await expect(help).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => (await read()).undo.seen).toBe(true);
      const helpOn = await read();
      expect(helpOn.controls).toEqual(atRest.controls);
      expect(await nextBackFit(win)).toEqual(fitAtRest);
      await help.click();
      await expect(help).toHaveAttribute('aria-pressed', 'false');
      expect(await snapshot(win)).toEqual(hallBefore);
      const evidence = { atRest, alt, released, helpOn, fitAtRest };
      console.log('ui3-alt-hint-diagnosis', JSON.stringify(evidence));
      await test.info().attach('ui3-alt-hint-diagnosis.json', {
        body: Buffer.from(JSON.stringify(evidence)),
        contentType: 'application/json',
      });
      // Retain the existing test's unconditional visibility verdict and its normal 20-second polling limit.
      await win.keyboard.down('Alt');
      await expect
        .poll(async () => (await read()).next.seen, {
          message:
            contentWidth === null
              ? "Pro Mode at 1024 × 645: Next's key shown with Alt (same verdict as help-switch:319)"
              : 'Pro Mode at 1280 × 645: Next’s key shown with Alt at exactly 330px effective content',
        })
        .toBe(true);
      await win.keyboard.up('Alt');
      if (contentWidth === null) {
        await help.click();
        await expect(help).toHaveAttribute('aria-pressed', 'true');
        await sizeOperatorWindow(app, win, { width: 1280, height: 800 });
        const pro = await sweepNextBackFit(win, true);
        await chooseMenuItem(app, 'switch-mode');
        await expect(win.getByTestId('simple-mode')).toBeVisible();
        const simple = await sweepNextBackFit(win, false);
        const json = JSON.stringify({ pro, simple });
        const packed = gzipSync(Buffer.from(json));
        expect(packed.length, 'lossless full sweep evidence stays within the report bound').toBeLessThan(
          262_144,
        );
        expect(gunzipSync(packed).toString()).toBe(json);
        await test.info().attach('ui3-nextback-full-width-sweep.json.gz', {
          body: packed,
          contentType: 'application/gzip',
        });
        const sampleWidths = [300, 320, 326, 328, 330, 332, 336, 340, 346, 356, 364, 380, 620];
        console.log(
          'ui3-nextback-full-width-sweep',
          JSON.stringify({ pro: pro.length, simple: simple.length }),
        );
        console.log(
          'ui3-nextback-fit-samples',
          JSON.stringify({
            pro: pro.filter((r) => sampleWidths.includes(r.width)),
            simple: simple.filter((r) => sampleWidths.includes(r.width)),
          }),
        );
      }
    } finally {
      await app.close();
    }
  });
}

test('native Mod+Enter goes only the ready manual cue, with Help, motion and window changes; Space keeps Next', async () => {
  const { app, win, ids } = await setupVideoCue();
  try {
    const mediaId = ids[0] ?? '';
    const presentationId = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
    );
    expect((await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).ok).toBe(true);
    expect((await dispatch(win, { type: 'cueVideo', mediaId })).ok).toBe(true);
    await cueReady(win);
    const go = win.getByRole('button', { name: 'Go cued video', exact: true });
    await go.focus();
    await win.keyboard.press('Space');
    await expect.poll(async () => (await snapshot(win)).live.slideIndex).toBe(1);
    expect((await snapshot(win)).layers.background).toBeNull();
    // A field and a modal retain their own Enter combinations.
    expect((await dispatch(win, { type: 'cueVideo', mediaId })).ok).toBe(true);
    await cueReady(win);
    const guardedId = (await snapshot(win)).videoCue?.id;
    await openLibrary(win);
    await win.getByTestId('library-search').focus();
    await win.keyboard.press(MOD_ENTER);
    expect((await snapshot(win)).videoCue?.id).toBe(guardedId);
    await closeLibrary(win);
    await chooseMenuItem(app, 'keyboard-shortcuts');
    await expect(win.getByTestId('keys-sheet')).toBeVisible();
    await win.keyboard.press(MOD_ENTER);
    expect((await snapshot(win)).videoCue?.id).toBe(guardedId);
    await win.keyboard.press('Escape');
    await expect(win.getByTestId('keys-sheet')).toHaveCount(0);
    for (const [i, size] of SIZES.entries()) {
      await sizeOperatorWindow(app, win, size);
      await win.emulateMedia({ reducedMotion: i === 2 ? 'reduce' : 'no-preference' });
      expect(
        await win.evaluate(
          (calm) => (globalThis as PageGlobals).drashti.appearance.setMotion(calm ? 'calm' : 'off'),
          i === 1,
        ),
      ).toEqual({ ok: true });
      for (const help of [false, true]) {
        const toggle = win.getByTestId('help-toggle');
        if ((await toggle.getAttribute('aria-pressed')) !== String(help)) await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', String(help));
        if (!(await snapshot(win)).videoCue) {
          await expect.poll(async () => (await snapshot(win)).videoStart ?? null).toBeNull();
          expect((await dispatch(win, { type: 'cueVideo', mediaId })).ok).toBe(true);
          await cueReady(win);
        }
        const id = (await snapshot(win)).videoCue?.id;
        await expect(go).toHaveAttribute(
          'aria-keyshortcuts',
          process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter',
        );
        await expect(go).toHaveAttribute(
          'title',
          `Go cued video (${shortcutText('goVideoCue', process.platform)})`,
        );
        // Keyboard focus and mouse focus both use the same operator key listener.
        if (help) await go.focus();
        else await win.getByTestId('live-preview').click();
        await win.keyboard.press(MOD_ENTER);
        await expect
          .poll(async () => {
            const state = await snapshot(win);
            const bg = state.layers.background;
            return { cue: state.videoCue ?? null, id: bg?.kind === 'media' ? bg.cueId : null };
          })
          .toEqual({ cue: null, id });
      }
    }
  } finally {
    await app.close();
  }
});

test('native Go in practice never starts the hall pending cue, and Simple Mode never offers the binding', async () => {
  const { app, win, ids } = await setupVideoCue();
  try {
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const first = (await d.library.listPresentations())[0];
      if (!first) throw new Error('No placeholder presentation');
      const created = await d.playlists.create('Placeholder key practice', null, false);
      if (!created.ok) throw new Error(created.message);
      const result = await d.playlists.addItems(created.ids[0] ?? '', null, [
        { kind: 'presentation', presentationId: first.id },
      ]);
      if (!result.ok) throw new Error(result.message);
    });
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder key practice' }).click();
    await expect(win.getByTestId('open-playlist').getByTestId('playlist-item')).toHaveCount(1);
    expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[0] ?? '' })).ok).toBe(true);
    await cueReady(win);
    const before = await snapshot(win);
    await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
    await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
    await expect(win.getByTestId('practice-banner')).toBeVisible();
    await win.keyboard.press(MOD_ENTER);
    await win.keyboard.press('ArrowRight');
    await expect(win.getByTestId('practice-thumb').first()).toHaveAttribute('aria-current', 'true');
    const after = await snapshot(win);
    expect(after.videoCue).toEqual(before.videoCue);
    expect(after.layers).toEqual(before.layers);
    expect(after.videoStart ?? null).toBeNull();
    await expect(win.getByTestId('video-cue')).toHaveCount(0);
    await win.getByTestId('practice-leave').click();
    await expect(win.getByTestId('video-cue')).toBeVisible();
    await chooseMenuItem(app, 'switch-mode');
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    const simple = await snapshot(win);
    await win.keyboard.press(MOD_ENTER);
    await chooseMenuItem(app, 'keyboard-shortcuts');
    await expect(win.getByTestId('keys-sheet')).not.toContainText('Go cued video');
    expect((await snapshot(win)).layers).toEqual(simple.layers);
    expect((await snapshot(win)).videoCue).toEqual(simple.videoCue);
  } finally {
    await app.close();
  }
});

// Read-only evidence for item55's currently claimed source, plus Middle's retained full title and held Help room.
test('Library tabs and Middle title: measure ordinary/long names, search and Help at 1024 × 645 for the owning builders', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZES[0]);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.library.setExtras(true));
    const id = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id ?? '',
    );
    const evidence: unknown[] = [];
    for (const name of [
      'Placeholder title',
      'Placeholder title with a deliberately long presentation name for the full accessible heading',
    ]) {
      expect(
        (
          await win.evaluate(
            ({ id, name }) => (globalThis as PageGlobals).drashti.library.renamePresentation(id, name),
            { id, name },
          )
        ).ok,
      ).toBe(true);
      const sheet = await openLibrary(win);
      await sheet.getByRole('tab', { name: 'Presentations', exact: true }).click();
      await win.getByTestId('library-search').fill('');
      await sheet.getByTestId('presentation-row').filter({ hasText: name }).click();
      await closeLibrary(win);
      const heading = win.getByTestId('slide-grid').getByRole('heading', { level: 2 });
      await expect(heading).toHaveAccessibleName(name);
      await expect(heading.locator('[title]')).toHaveAttribute('title', name);
      for (const help of [false, true]) {
        const toggle = win.getByTestId('help-toggle');
        if ((await toggle.getAttribute('aria-pressed')) !== String(help)) await toggle.dispatchEvent('click');
        await settled(win);
        const middle = await heading.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const text = el.querySelector('span')?.getBoundingClientRect();
          return {
            width: box.width,
            top: box.top,
            height: box.height,
            textHeight: text?.height,
            lineHeight: getComputedStyle(el.querySelector('span') ?? el).lineHeight,
            gap: getComputedStyle(el.parentElement ?? el).columnGap,
            parts: [...(el.parentElement?.children ?? [])].map((part) => ({
              tag: part.tagName,
              name: part.getAttribute('aria-label') ?? part.textContent.trim().slice(0, 40),
              width: part.getBoundingClientRect().width,
            })),
          };
        });
        expect(middle.textHeight).toBeLessThanOrEqual(parseFloat(middle.lineHeight) + 1);
        evidence.push({ name, help, middle });
      }
      await openLibrary(win);
      for (const tab of ['Presentations', 'Media', 'Books']) {
        await sheet.getByRole('tab', { name: tab, exact: true }).click();
        const search =
          tab === 'Books' ? win.getByTestId('shastra-search') : win.getByTestId('library-search');
        for (const query of ['', 'Placeholder']) {
          await search.fill(query);
          for (const help of [false, true]) {
            const toggle = win.getByTestId('help-toggle');
            if ((await toggle.getAttribute('aria-pressed')) !== String(help))
              await toggle.dispatchEvent('click');
            await settled(win);
            const box = await search.boundingBox();
            expect(box?.width).toBeGreaterThan(100);
            const reference =
              tab === 'Books' ? await win.getByTestId('shastra-reference').boundingBox() : null;
            evidence.push({ name, tab, query, help, search: box, reference });
          }
        }
      }
      await closeLibrary(win);
    }
    console.log('ui3-library-title-owner-evidence', JSON.stringify(evidence));
    await test.info().attach('ui3-library-title-owner-evidence.json', {
      body: Buffer.from(JSON.stringify(evidence)),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});

for (const tool of EXPECTED_LIVE_TOOLS)
  test(`measure stacked long notices around a ready Go for the LIVE layout owner (${tool.name} selected)`, async () => {
    const { app, win, ids } = await setupVideoCue();
    try {
      await sizeOperatorWindow(app, win, SIZES[0]);
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
      await selectLiveTool(win, tool.id);
      expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[0] ?? '' })).ok).toBe(true);
      await cueReady(win);
      const id = (await snapshot(win)).videoCue?.id;
      const evidence: unknown[] = [];
      for (const long of [false, true]) {
        await app.evaluate(({ BrowserWindow }, long) => {
          const win = BrowserWindow.getAllWindows().find((w) =>
            w.webContents.getURL().includes('index.html'),
          );
          const text = long
            ? 'Placeholder notice with a deliberately long explanation for the operator. '.repeat(12)
            : 'Placeholder notice';
          win?.webContents.send('app:notice', { text });
          if (long)
            win?.webContents.send('library:automatic-import-notice', {
              refused: [1, 2, 3, 4].map((n) => ({
                name: `Placeholder missing file ${String(n)}`,
                reason: 'Placeholder import could not be read',
              })),
            });
        }, long);
        await expect(win.getByTestId('operator-notice')).toBeVisible();
        if (long) await expect(win.getByTestId('import-notice-stack')).toBeVisible();
        await win.getByRole('complementary', { name: 'Live', exact: true }).evaluate((root) => {
          for (const node of [
            root,
            ...root.querySelectorAll('[data-testid="live-scroll"], [data-testid="live-rest"]'),
          ])
            node.scrollTop = 0;
        });
        await settled(win);
        const measured = await win
          .getByRole('button', { name: 'Go cued video', exact: true })
          .evaluate((go) => {
            const rect = (node: Element | null) => {
              const r = node?.getBoundingClientRect();
              return r ? { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom } : null;
            };
            const g = go.getBoundingClientRect();
            const hit = document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2);
            return {
              go: rect(go),
              scroll: rect(document.querySelector('[data-testid="live-scroll"]')),
              notices: rect(document.querySelector('[data-testid="notice-area"]')),
              hit: hit?.closest('[data-testid]')?.getAttribute('data-testid'),
              centreReceivesPointer: !!hit && go.contains(hit),
              viewport: { width: innerWidth, height: innerHeight },
            };
          });
        evidence.push({ long, ...measured });
        expect((await snapshot(win)).videoCue?.id).toBe(id);
      }
      console.log('ui3-stacked-notice-owner-evidence', JSON.stringify(evidence));
      await test.info().attach('ui3-stacked-notice-owner-evidence.json', {
        body: Buffer.from(JSON.stringify(evidence)),
        contentType: 'application/json',
      });
    } finally {
      await app.close();
    }
  });

/*
 * Pro Mode's LIVE and its notices since alpha.29 (lead-approved, 16 Dec: ARR-CONSOLE tests rewritten to the Console
 * layout, equally strict; the accepted "LIVE stands" equal of SC-SPECS2B-REPORT.md). Pro Mode opens in the Console
 * arrangement (68105b6ba) and mounts no LiveColumn (d10581c36; Simple Mode's alone), so there is no `live-column` with
 * its `live-scroll` and notice place: LIVE is the arranged LIVE in the grid's live slot, which hides what overflows it
 * and never scrolls (arrangement-grid.css; 2d2aa5976), with Go in LIVE's details (ArrangementLiveTools.tsx,
 * VideoCueStrip under PlayingBars); the notices are ArrangementNotices' own place, `notice-place`, in the grid's tool
 * slot after the open tool (eb8aa9072, the tool slot's `{body}{notices}`; ArrangementNotices.tsx: at most
 * max(72px, 40%) tall, scrolling in itself), as notices.spec.ts, import-notices.spec.ts and operator-fit.spec.ts
 * (422ddf330) read it.
 */
const LIVE_SLOT = '[data-arrangement-slot="live"]';
const TOOL_SLOT = '[data-arrangement-slot="tool"]';

/** What stands as notices come (the accepted equal): the arranged LIVE, its picture, Back and Next, and the desk. */
const STANDING = [
  // The live slot's own box too: a notice that squeezed LIVE's room fails (lead-approved, 16 Dec).
  LIVE_SLOT,
  `${LIVE_SLOT} [data-testid="arrangement-live"]`,
  `${LIVE_SLOT} [data-testid="live-preview"]`,
  `${LIVE_SLOT} [data-testid="show-back"]`,
  `${LIVE_SLOT} [data-testid="show-next"]`,
  '[data-arrangement-slot="desk"]',
] as const;

/** Where each of STANDING is, to the hundredth of a pixel, named by its selector. */
const standingBoxes = (win: Page) =>
  win.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error(`no ${selector}`);
        const r = el.getBoundingClientRect();
        return `${selector}: ${r.x.toFixed(2)},${r.y.toFixed(2)} ${r.width.toFixed(2)}×${r.height.toFixed(2)}`;
      }),
    [...STANDING],
  );

/*
 * A cue's pages as Main lists them, followed from cue time (the lead's O43 ruling, 17 Dec). Since K1 and F1 (alpha.29)
 * a cue's `required` and `ready` follow its pages (cue-participants.ts): a hall screen the watchdog gives up on is left
 * out, and one loaded again says its first frame again. On CI's loaded Mac VM a hall screen did so while notices were
 * read (QM 49871413732: picture:5 left out and listed again, and loaded again), and the whole cue compared failed. Other
 * pages may come and go, each change logged as one A25-853-RELIST line; the stream's page may not. It stays listed and
 * ready from cue time to Go (U4's guard: its take-back of an early ready refused the one Go, FINAL 49832364033 Mac 1).
 * Every videoCue Main sends the operator window is kept, so a ready taken back and said again between reads is seen.
 */

/** The stream's page as a cue names it: `picture:` and its webContents' id. */
const streamParticipant = async (app: ElectronApplication) =>
  `picture:${String(
    await app.evaluate(
      ({ webContents }) =>
        webContents.getAllWebContents().find((w) => /\/stream\.html(?:[?#]|$)/u.test(w.getURL()))?.id ?? -1,
    ),
  )}`;

/** From now on, every videoCue Main sends this window, kept as its pages (each call starts afresh). */
const followCuePages = (win: Page) =>
  win.evaluate(async () => {
    type Seen = { id: string; required: string[]; ready: string[] } | null;
    const g = globalThis as PageGlobals & { a25CuePages?: Seen[]; a25CuePagesStop?: () => void };
    g.a25CuePagesStop?.();
    const seen: Seen[] = [];
    g.a25CuePages = seen;
    let cue: unknown;
    let seeded = false;
    const keep = () => {
      const c = cue as Seen;
      seen.push(c ? { id: c.id, required: [...c.required], ready: [...c.ready] } : null);
    };
    // As shared/engine/patch.ts applies a patch: each op replaces the value at its path (plain objects only).
    const setAt = (target: unknown, path: readonly string[], value: unknown): unknown => {
      const [head, ...rest] = path;
      if (head === undefined) return value;
      const base =
        typeof target === 'object' && target !== null && !Array.isArray(target)
          ? (target as Record<string, unknown>)
          : {};
      return { ...base, [head]: setAt(base[head], rest, value) };
    };
    g.a25CuePagesStop = g.drashti.engine.onMessage((message) => {
      if (message.kind === 'snapshot') {
        cue = message.state.videoCue;
        seeded = true;
        keep();
        return;
      }
      if (!seeded) return;
      let changed = false;
      for (const op of message.ops) {
        if (op.path.length === 0) cue = (op.value as { videoCue?: unknown } | null)?.videoCue ?? null;
        else if (op.path[0] === 'videoCue') cue = setAt(cue, op.path.slice(1), op.value);
        else continue;
        changed = true;
      }
      if (changed) keep();
    });
    cue = (await g.drashti.engine.snapshot()).state.videoCue;
    seeded = true;
    keep();
  });

/**
 * Every cue seen since followCuePages, and `now`, against `cue` at cue time: any page come or gone is logged as one line,
 * and the stream's page is as it was then, listed and ready, in each of them (U4's guard).
 */
async function cuePagesKept(
  win: Page,
  cue: CuePages,
  stream: string,
  variant: string,
  now: CuePages | null | undefined,
): Promise<void> {
  const seen = [
    ...(await win.evaluate(() => (globalThis as { a25CuePages?: (CuePages | null)[] }).a25CuePages ?? [])),
    now ?? null,
  ];
  const lists = (key: 'required' | 'ready') => {
    const each = seen.map((c) => c?.[key] ?? []);
    const came = [...new Set(each.flat())].filter((p) => !cue[key].includes(p));
    const went = cue[key].filter((p) => each.some((list) => !list.includes(p)));
    return { came, went, line: `${key} +[${came.join(', ')}] -[${went.join(', ')}]` };
  };
  const required = lists('required');
  const ready = lists('ready');
  const other = seen.some((c) => c?.id !== cue.id);
  if (other || [required, ready].some((l) => l.came.length + l.went.length > 0))
    console.log(
      `A25-853-RELIST ${variant}: ${required.line}; ${ready.line}${other ? '; the cue itself changed' : ''}`,
    );
  const word = (c: CuePages | null) =>
    c?.id === cue.id ? { listed: c.required.includes(stream), ready: c.ready.includes(stream) } : null;
  for (const c of seen)
    expect(
      word(c),
      `the stream's page listed and ready from cue time, as at cue time (U4's guard): ${variant}`,
    ).toEqual(word(cue));
}

for (const tool of EXPECTED_LIVE_TOOLS)
  test(`stacked long notices keep Go fixed and reachable by pointer and keyboard, with usable LIVE and every notice reachable (${tool.name} selected)`, async () => {
    const { app, win, hall, ids } = await setupVideoCue();
    const stream = await streamParticipant(app);
    // Once the watchdog crashes the hall's renderer and loads it again (K1/F1), Playwright keeps its page crashed for good:
    // the same page is then read through Main's handle of its window (O73).
    const hallId = await hallContentsId(app);
    const hallPage = { crashed: false };
    hall.on('crash', () => {
      hallPage.crashed = true;
    });
    const longNotice = 'Placeholder notice with a deliberately long explanation for the operator. '.repeat(
      12,
    );
    const refused = [1, 2, 3, 4].map((n) => ({
      name: `Placeholder missing file ${String(n)}`,
      reason: 'Placeholder import could not be read',
    }));
    const evidence: unknown[] = [];
    try {
      for (const [i, size] of SIZES.entries()) {
        await sizeOperatorWindow(app, win, size);
        await win.emulateMedia({ reducedMotion: i === 2 ? 'reduce' : 'no-preference' });
        expect(
          await win.evaluate(
            (calm) => (globalThis as PageGlobals).drashti.appearance.setMotion(calm ? 'calm' : 'off'),
            i === 1,
          ),
        ).toEqual({ ok: true });
        await selectLiveTool(win, tool.id);
        for (const input of ['pointer', 'keyboard'] as const) {
          const toggle = win.getByTestId('help-toggle');
          const help = input === 'keyboard';
          if ((await toggle.getAttribute('aria-pressed')) !== String(help)) await toggle.click();
          expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[i % 2] ?? '' })).ok).toBe(true);
          await cueReady(win);
          const before = await snapshot(win);
          const cue = before.videoCue;
          if (!cue) throw new Error('No ready manual cue');
          expect(cue.required, "the stream's page takes part in the cue").toContain(stream);
          const variant = `${tool.name}, ${String(size.width)}x${String(size.height)}, ${input}`;
          await followCuePages(win);
          const go = win.getByRole('button', { name: 'Go cued video', exact: true });
          // alpha.29 (above): LIVE is the grid's live slot, the notices' place the tool slot's own.
          const grid = win.getByTestId('arrangement-grid');
          const live = grid.locator(LIVE_SLOT);
          const place = grid.locator(TOOL_SLOT).getByTestId('notice-place');
          await app.evaluate(({ BrowserWindow }) => {
            BrowserWindow.getAllWindows()
              .find((w) => w.webContents.getURL().includes('index.html'))
              ?.webContents.send('app:notice', { text: 'Placeholder notice' });
          });
          await expect(place.getByTestId('operator-notice')).toHaveText('Placeholder noticeReport this…');
          // LIVE from its top, as `live-scroll` was: the live slot and the arranged LIVE in it.
          await live.evaluate((slot) => {
            for (const part of [slot, ...slot.querySelectorAll('[data-testid="arrangement-live"]')])
              part.scrollTop = 0;
          });
          await settled(win);
          const fixed = await go.boundingBox();
          if (!fixed) throw new Error('No Go box');
          const standing = await standingBoxes(win);
          await app.evaluate(
            ({ BrowserWindow }, { text, refused }) => {
              const operator = BrowserWindow.getAllWindows().find((w) =>
                w.webContents.getURL().includes('index.html'),
              );
              operator?.webContents.send('app:notice', { text });
              operator?.webContents.send('library:automatic-import-notice', { refused });
            },
            { text: longNotice, refused },
          );
          await expect(place.getByTestId('import-notice')).toHaveCount(4);
          const notice = place.getByTestId('operator-notice');
          expect(await notice.locator('p').textContent()).toBe(longNotice);
          for (const item of refused) {
            await expect(place.getByTestId('import-notice').filter({ hasText: item.name })).toContainText(
              item.reason,
            );
          }
          await settled(win);
          const geometry = async () =>
            go.evaluate((button) => {
              const rect = (node: Element | null) => {
                const r = node?.getBoundingClientRect();
                if (!r) throw new Error('Missing LIVE allocation');
                return { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom };
              };
              const g = button.getBoundingClientRect();
              const hit = document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2);
              // LIVE's room (alpha.29): the live slot, where `live-scroll` was; the notices in the tool slot's place.
              const scroll = document.querySelector('[data-arrangement-slot="live"]');
              const arranged = scroll?.querySelector('[data-testid="arrangement-live"]');
              return {
                go: rect(button),
                scroll: rect(scroll),
                notices: rect(
                  document.querySelector('[data-arrangement-slot="tool"] [data-testid="notice-place"]'),
                ),
                scrollTop: scroll?.scrollTop,
                liveScrollTop: arranged?.scrollTop,
                whole: !!scroll && scroll.scrollHeight <= scroll.clientHeight,
                goInLive: !!scroll && scroll.contains(button),
                receivesPointer: !!hit && button.contains(hit),
              };
            });
          const measured = await geometry();
          evidence.push({ size, input, ...measured });
          expect(measured.receivesPointer, 'the long notice stack leaves Go under the pointer').toBe(true);
          expect(await go.boundingBox(), 'notices do not move or resize Go').toEqual(fixed);
          expect(measured.scrollTop, 'LIVE stays at its top').toBe(0);
          expect(measured.liveScrollTop, 'LIVE stays at its top: the arranged LIVE in its slot').toBe(0);
          // "LIVE retains usable space" (alpha.28: `live-scroll` at least 280 px tall). Pro Mode's LIVE is a slot of its
          // own content's height, no scroll room (lead-approved, 16 Dec, the accepted equal): the live slot whole,
          // nothing of LIVE past its room, LIVE's picture in sight, and LIVE and the desk standing as the notices come.
          // No note gives a Console value for the 280 px least (the slot measured 277 px tall at 1024 × 645, SC-SPECS2);
          // the lead kept that number (16 Dec): at least 277 px at 1024 × 645, and the slot's box unchanged by the stack
          // at every size (STANDING).
          expect(measured.whole, 'LIVE retains usable space: the live slot whole').toBe(true);
          if (size.width === 1024) {
            expect(measured.scroll.height, 'LIVE retains usable space: the live slot').toBeGreaterThanOrEqual(
              277,
            );
          }
          await expect(live.getByTestId('live-preview'), "LIVE's picture in sight").toBeInViewport({
            ratio: 1,
          });
          expect(await standingBoxes(win), 'notices move nothing in LIVE nor the desk').toEqual(standing);
          expect(measured.goInLive, 'Go in LIVE (added)').toBe(true);
          expect(measured.go.y).toBeGreaterThanOrEqual(measured.scroll.y);
          expect(measured.go.bottom).toBeLessThanOrEqual(measured.scroll.bottom);

          // All five cards' actions remain whole inside the notice scroller, including keyboard focus there.
          const dismisses = place.getByRole('button', { name: /^Dismiss/u });
          await expect(dismisses).toHaveCount(5);
          for (const dismiss of await dismisses.all()) {
            await dismiss.scrollIntoViewIfNeeded();
            await dismiss.focus();
            await expect(dismiss).toBeFocused();
            expect(
              await dismiss.evaluate((button) => {
                const p = button.closest('[data-testid="notice-place"]')?.getBoundingClientRect();
                const b = button.getBoundingClientRect();
                const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
                return !!p && b.top >= p.top && b.bottom <= p.bottom && !!hit && button.contains(hit);
              }),
              'each Dismiss can be seen and pointed at inside its allocation',
            ).toBe(true);
          }
          // The long card's first and last words can each be scrolled into sight; none are hidden or truncated.
          for (const end of [false, true]) {
            expect(
              await notice.locator('p').evaluate((p, end) => {
                const text = p.firstChild;
                const place = p.closest('[data-testid="notice-place"]');
                const clip = place?.getBoundingClientRect();
                if (!text || !place || !clip) return false;
                const range = document.createRange();
                const offset = end ? (text.textContent?.trimEnd().length ?? 1) - 1 : 0;
                range.setStart(text, offset);
                range.setEnd(text, offset + 1);
                const before = range.getBoundingClientRect();
                place.scrollTop += end ? before.bottom - clip.bottom : before.top - clip.top;
                const r = range.getBoundingClientRect();
                return r.top >= clip.top && r.bottom <= clip.bottom;
              }, end),
              `the long notice's ${end ? 'last' : 'first'} words are reachable`,
            ).toBe(true);
          }
          expect(await go.boundingBox(), 'reading notices leaves Go fixed').toEqual(fixed);
          expect(await standingBoxes(win), 'reading notices moves nothing in LIVE nor the desk').toEqual(
            standing,
          );
          expect((await geometry()).receivesPointer).toBe(true);
          const unchanged = await snapshot(win);
          // Reading notices changes nothing of the cue. Its pages may change on their own (K1/F1, above): logged, and
          // never the stream's page (the lead's O43 ruling, 17 Dec).
          await cuePagesKept(win, cue, stream, `${variant}, reading notices`, unchanged.videoCue);
          expect({ ...unchanged.videoCue, required: cue.required, ready: cue.ready }).toEqual(cue);
          expect(unchanged.layers, 'reading notices never changes the hall').toEqual(before.layers);
          // A hall screen loaded again meanwhile (K1/F1) answers nothing until it has the cue's video once more: its held
          // video is looked at once the cue lists every page it had at cue time again, each ready (O73; GA29m's Mac,
          // "Received: undefined" through this check's 20 s). At once when no page changed.
          await expect
            .poll(async () => pagesBack(cue, (await snapshot(win)).videoCue), {
              message: `every page of the cue at cue time listed and ready again: ${variant}`,
            })
            .toBe(true);
          // The pending video remains held on the actual hall page until this deliberate Go.
          if (hallPage.crashed) {
            console.log(
              `A25-853-HALL-RELOADED ${variant}: the hall's page read through Main's handle of its window`,
            );
            await expect
              .poll(async () => (await heldOnHall(app, hallId, cue.id))?.count ?? null, {
                message: `the hall's page holds the cue's video: ${variant}`,
              })
              .toBe(1);
            expect((await heldOnHall(app, hallId, cue.id))?.paused).toEqual([true]);
          } else {
            await expect(hall.locator(`video[data-cue-id="${cue.id}"]`)).toHaveCount(1);
            expect(
              await hall
                .locator(`video[data-cue-id="${cue.id}"]`)
                .evaluate((video) => (video as HTMLVideoElement).paused),
            ).toBe(true);
          }
          // The one Go given once every page has the cue's first frame again (a hall screen loaded again says it again),
          // the stream's page ready throughout (the lead's O43 ruling).
          await cueReady(win);
          await cuePagesKept(win, cue, stream, `${variant}, before Go`, (await snapshot(win)).videoCue);
          if (input === 'pointer')
            await win.mouse.click(fixed.x + fixed.width / 2, fixed.y + fixed.height / 2);
          else {
            await go.focus();
            await expect(go).toBeFocused();
            // Added (lead-approved, 16 Dec: "reachable by ... keyboard (Tab reaches it)"): from the Tab stop before Go,
            // Tab lands on Go in LIVE, and LIVE does not move for it.
            await win.keyboard.press('Shift+Tab');
            await expect(go).not.toBeFocused();
            await win.keyboard.press('Tab');
            await expect(go).toBeFocused();
            expect(await go.boundingBox(), 'Tab to Go leaves it fixed').toEqual(fixed);
            await win.keyboard.press(MOD_ENTER);
          }
          await expect
            .poll(async () => {
              const state = await snapshot(win);
              const bg = state.layers.background;
              return { cue: state.videoCue ?? null, id: bg?.kind === 'media' ? bg.cueId : null };
            })
            .toEqual({ cue: null, id: cue.id });
          await place
            .getByRole('button', { name: /^Dismiss/u })
            .first()
            .click();
          while ((await place.getByTestId('import-notice').count()) > 0)
            await place
              .getByTestId('import-notice')
              .first()
              .getByRole('button', { name: /^Dismiss/u })
              .click();
          await expect.poll(async () => (await snapshot(win)).videoStart ?? null).toBeNull();
        }
      }
    } finally {
      console.log('ui3-stacked-notice-regression', JSON.stringify(evidence));
      await test.info().attach('ui3-stacked-notice-regression.json', {
        body: Buffer.from(JSON.stringify(evidence)),
        contentType: 'application/json',
      });
      await app.close();
    }
  });

test('item42: the actual visible cue strip cannot Go or Cancel the hall cue by pointer or Enter while practising', async () => {
  // App normally unmounts the strip for Practice. Mount the real production component separately to exercise its
  // event boundary too, with the actual pending hall cue and real bridge. No app hook, copied handler or decoder.
  // Vite is already installed; this in-memory test entry instruments only the bridge call to count and forward it.
  const { build } = await import('vite');
  const source = (file: string) =>
    JSON.stringify(resolve(__dirname, '../../../src/renderer/src', file).replaceAll('\\', '/'));
  const entry = `
    import { createElement } from 'react';
    import { createRoot } from 'react-dom/client';
    import { VideoCueStrip } from ${source('operator/live/VideoCueStrip.tsx')};
    import { useEngine } from ${source('engine/engine-store.ts')};
    import { useMode } from ${source('operator/top-bar/mode-store.ts')};
    import { startPractice } from ${source('practice/practice-store.ts')};
    import { runInTurn } from ${source('operator/actions.ts')};
    const bridge = globalThis.drashti;
    const commands = [];
    globalThis.__ui3CueSend = (command) => { commands.push(command); return bridge.engine.dispatch(command); };
    globalThis.__ui3CueProbe = {
      commands,
      settled: () => runInTurn(async () => {}),
      async mount() {
        const snapshot = await bridge.engine.snapshot();
        useEngine.setState({ state: snapshot.state, rev: snapshot.rev });
        useMode.setState({ mode: 'pro' });
        startPractice();
        const host = document.createElement('section');
        host.dataset.testid = 'ui3-cue-practice-harness';
        host.style.cssText = 'position:fixed;right:12px;top:220px;width:356px;z-index:10000';
        document.body.append(host);
        createRoot(host).render(createElement(VideoCueStrip));
      }
    };
  `;
  const built = await build({
    configFile: false,
    logLevel: 'error',
    cacheDir: test.info().outputPath('cue-vite-cache'),
    define: { 'window.drashti.engine.dispatch': 'globalThis.__ui3CueSend' },
    plugins: [
      {
        name: 'ui3-real-cue-practice-test',
        resolveId: (id) => (id === 'virtual:ui3-cue-practice' ? '\0ui3-cue-practice' : undefined),
        load: (id) => (id === '\0ui3-cue-practice' ? entry : undefined),
      },
    ],
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input: 'virtual:ui3-cue-practice',
        output: { format: 'iife', inlineDynamicImports: true },
      },
    },
  });
  if (Array.isArray(built) || !('output' in built)) throw new Error('No native cue component bundle');
  const script = built.output.find((part) => part.type === 'chunk' && part.isEntry);
  if (script?.type !== 'chunk') throw new Error('No native cue component entry');
  type ProbeGlobals = typeof globalThis & {
    __ui3CueProbe: { commands: unknown[]; mount: () => Promise<void>; settled: () => Promise<void> };
  };
  const { app, win, ids } = await setupVideoCue();
  try {
    expect((await dispatch(win, { type: 'cueVideo', mediaId: ids[0] ?? '' })).ok).toBe(true);
    await cueReady(win);
    // Start real Practice through its supported UI, retaining a real, ready show cue in the main process.
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const first = (await d.library.listPresentations())[0];
      if (!first) throw new Error('No placeholder presentation');
      const created = await d.playlists.create('Placeholder pointer practice', null, false);
      if (!created.ok) throw new Error(created.message);
      const added = await d.playlists.addItems(created.ids[0] ?? '', null, [
        { kind: 'presentation', presentationId: first.id },
      ]);
      if (!added.ok) throw new Error(added.message);
    });
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder pointer practice' }).click();
    await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
    await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
    await expect(win.getByTestId('practice-banner')).toBeVisible();
    // The cued video's sound settles a moment after the cue is ready: the sound pass measures the file, and Main sets
    // the engine's sound (its even gain) in the same step, one patch 150–180 ms on. Under load it came after the
    // baseline (rev 9, then 10 at the Go), so the baseline waits for it, by state (a28-fix-cue-rev).
    const cued = ids[0] ?? '';
    const measured = async () =>
      (await win.evaluate((id) => (globalThis as PageGlobals).drashti.sound.file(id), cued))?.measured;
    await expect
      .poll(measured, {
        timeout: 30_000,
        message: 'the cued video’s sound is measured, the engine’s sound with it',
      })
      .toBe(true);
    const before = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
    expect(before.state.videoCue?.id).toBeTruthy();
    await win.evaluate(script.code);
    await win.evaluate(() => (globalThis as ProbeGlobals).__ui3CueProbe.mount());
    const strip = win.getByTestId('ui3-cue-practice-harness').getByTestId('video-cue');
    await expect(strip).toBeVisible();
    const fixed = await strip.boundingBox();
    for (const name of ['Go cued video', 'Cancel video cue'])
      for (const input of ['pointer', 'keyboard']) {
        const button = strip.getByRole('button', { name, exact: true });
        await expect(button).toBeEnabled();
        if (input === 'pointer') await button.click();
        else {
          await button.focus();
          await win.keyboard.press('Enter');
        }
        await win.evaluate(() => (globalThis as ProbeGlobals).__ui3CueProbe.settled());
        const after = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
        const commands = await win.evaluate(() => (globalThis as ProbeGlobals).__ui3CueProbe.commands);
        expect(commands, `${input} ${name} sends no show command during Practice`).toEqual([]);
        expect(after.rev).toBe(before.rev);
        expect(after.state.videoCue).toEqual(before.state.videoCue);
        expect(after.state.videoStart ?? null).toBeNull();
        expect(after.state.layers).toEqual(before.state.layers);
        expect(await strip.boundingBox(), 'guarding an activation does not move the strip').toEqual(fixed);
      }
    await win.keyboard.press(MOD_ENTER);
    await expect(win.getByTestId('practice-banner')).toBeVisible();
    expect((await snapshot(win)).videoCue).toEqual(before.state.videoCue);
  } finally {
    await app.close();
  }
});
