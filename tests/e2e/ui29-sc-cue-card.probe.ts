import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PageGlobals } from './helpers';
import { importAndGetIds } from './helpers';
import { makeTestVideo } from './test-media';
import { dispatch, snapshot } from './time-bar-helpers';
import { cueReady, setupVideoCue } from './video-cue-helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/**
 * CUE-CARD-ROWS (alpha.29 full run, shard 3): the cued video's card at alpha.29's 300 px LIVE. An opt-in probe, never
 * in the default run (tests/ui29-sc-cue-card.playwright.config.ts). For an English and a Gujarati name, in each state
 * (preparing, ready, the first-frame error), cued from a playlist so the card carries the item's own name, it reads the
 * card at its real width and then at every width of its own box from 240 to 480 px. Each width records whether the
 * card is one row about its Go (as video-cue-still.spec.ts asks: no taller than Go + 18.5 px), whether the state words,
 * Go and Cancel are whole and clear of one another, and whether the name is shortened with its whole words in its
 * title. From 28 rem (448 px) the card is alpha.28's wide one, a 72 × 40 first frame beside two lines; the first-frame
 * error has a row of its own below 28 rem: both are reported, not counted as a wrap. Go's and Cancel's focus rings are
 * read against every box that clips them. UI29_SC_CUE_OUT names a folder for the JSON.
 */

interface Hold {
  cueProbePending?: { loads: number; release: () => void };
}

const goButton = (win: Page) => win.getByRole('button', { name: 'Go cued video', exact: true });
const cancelButton = (win: Page) => win.getByRole('button', { name: 'Cancel video cue', exact: true });
const splitter = (win: Page) => win.getByRole('separator', { name: 'Resize the live column', exact: true });

const slidesUp = (win: Page) =>
  win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    if (!p) throw new Error('no placeholder presentation');
    await d.engine.dispatch({ type: 'goLive', presentationId: p.id, slideIndex: 0 });
    await d.engine.dispatch({ type: 'goLive', presentationId: p.id, slideIndex: 1 });
  });

/** One width's reading: [width, card height, Go height, faults, the name's shown width, name shortened]. */
type Reading = [number | 'real', number, number, string, number, boolean];
/** A reading at a set width. */
type Swept = [number, number, number, string, number, boolean];

/** The card at its real width, then with its own box (the cue container) set to each width from 240 to 480 px. */
const sweep = (win: Page) =>
  win.getByTestId('video-cue').evaluate((card) => {
    const wrapper = card.parentElement;
    if (!wrapper) throw new Error('no cue container');
    const read = (at: number | 'real'): Reading => {
      const faults: string[] = [];
      const status = card.querySelector('[role="status"]');
      const state = status?.lastElementChild;
      const name = card.querySelector<HTMLElement>('div[title]');
      const buttons = [...card.querySelectorAll('button')];
      if (!status || !state || !name || buttons.length !== 2) throw new Error('no cue parts');
      const inside = (r: DOMRect, box: DOMRect) =>
        r.left >= box.left - 0.5 &&
        r.right <= box.right + 0.5 &&
        r.top >= box.top - 0.5 &&
        r.bottom <= box.bottom + 0.5;
      const overlap = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      const box = card.getBoundingClientRect();
      const information = status.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(state);
      for (const r of words.getClientRects()) {
        if (!inside(r, information)) faults.push('state words outside their box');
        if (!inside(r, box)) faults.push('state words outside the card');
        for (const button of buttons)
          if (overlap(r, button.getBoundingClientRect()))
            faults.push(`state words over ${button.textContent}`);
      }
      const nameBox = name.getBoundingClientRect();
      if (nameBox.width > 0 && !inside(nameBox, box)) faults.push('name outside the card');
      for (const button of buttons) {
        const b = button.getBoundingClientRect();
        if (!inside(b, box)) faults.push(`${button.textContent} outside the card`);
        if (nameBox.width > 0 && overlap(nameBox, b)) faults.push(`name over ${button.textContent}`);
        const content = document.createRange();
        content.selectNodeContents(button);
        const style = getComputedStyle(button);
        for (const r of content.getClientRects())
          if (
            !inside(r, b) ||
            r.left < b.left + parseFloat(style.paddingLeft) - 0.5 ||
            r.right > b.right - parseFloat(style.paddingRight) + 0.5
          )
            faults.push(`${button.textContent} not whole`);
      }
      if (nameBox.width > 0 && overlap(nameBox, information)) faults.push('name over the state words');
      if (name.title !== name.textContent) faults.push('the title is not the whole name');
      const go = buttons[0]?.getBoundingClientRect();
      return [
        at,
        Math.round(box.height * 100) / 100,
        Math.round((go?.height ?? 0) * 100) / 100,
        [...new Set(faults)].join('; '),
        Math.round(name.clientWidth * 100) / 100,
        name.scrollWidth > name.clientWidth,
      ];
    };
    const natural = wrapper.getBoundingClientRect().width;
    const out: Reading[] = [read('real')];
    for (let w = 240; w <= 480; w += 1) {
      wrapper.style.width = `${String(w)}px`;
      out.push(read(w));
    }
    wrapper.style.width = '';
    return { natural, readings: out };
  });

/** The focused control's ring (outline width + offset round its box) against every ancestor that clips. */
const ringClips = (win: Page) =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return 'nothing focused';
    if (!el.matches(':focus-visible')) return `${el.textContent} focused without its ring`;
    const style = getComputedStyle(el);
    const reach = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const b = el.getBoundingClientRect();
    const ring = {
      left: b.left - reach,
      right: b.right + reach,
      top: b.top - reach,
      bottom: b.bottom + reach,
    };
    const cut: string[] = [];
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const r = a.getBoundingClientRect();
      const clip = {
        left: r.left + a.clientLeft,
        top: r.top + a.clientTop,
        right: r.left + a.clientLeft + a.clientWidth,
        bottom: r.top + a.clientTop + a.clientHeight,
      };
      const by = (
        [
          ['left', clip.left - ring.left],
          ['right', ring.right - clip.right],
          ['top', clip.top - ring.top],
          ['bottom', ring.bottom - clip.bottom],
        ] as const
      ).filter(([, d]) => d > 0.5);
      if (by.length)
        cut.push(
          `${a.getAttribute('data-testid') ?? a.className.slice(0, 40)}: ${by.map(([e, d]) => `${e} ${d.toFixed(1)}`).join(', ')}`,
        );
    }
    return `${el.getAttribute('aria-label') ?? ''} ring ${String(reach)} px${cut.length ? `, clipped by ${cut.join(' | ')}` : ', whole'}`;
  });

test('CUE-CARD-ROWS: the cued video card at every width from LIVE’s 300 px up', async () => {
  test.setTimeout(10 * 60_000);
  const { app, win, hall, ids, dir } = await setupVideoCue();
  const record: Record<string, unknown> = {};
  try {
    const gujarati = await makeTestVideo(win, join(dir, 'સાંજની આરતી અને ભજન.webm'), {
      seconds: 4,
      hue: 120,
      tone: 660,
    });
    const [gujaratiId = ''] = await importAndGetIds(win, [gujarati]);
    // Cued from a playlist, the card says the item's name (a bare cue is called "Video").
    const made = await win.evaluate(
      async (media) => {
        const d = (globalThis as PageGlobals).drashti;
        const created = await d.playlists.create('Placeholder cue names', null, false);
        if (!created.ok) throw new Error(created.message);
        const id = created.ids[0] ?? '';
        const added = await d.playlists.addItems(
          id,
          null,
          media.map((mediaId) => ({ kind: 'media', mediaId })),
        );
        if (!added.ok) throw new Error(added.message);
        return { id, items: added.ids };
      },
      [ids[1] ?? '', gujaratiId],
    );
    await slidesUp(win);
    // LIVE's own width at each size before the splitter is touched: is the wide card (from a 448 px box) ever there?
    for (const size of [{ width: 1410, height: 900 }, { width: 1280, height: 720 }, CI_WINDOW]) {
      await sizeOperatorWindow(app, win, size);
      record[`LIVE at ${String(size.width)} x ${String(size.height)}, as it opens`] = (
        await win.getByTestId('column-right').boundingBox()
      )?.width;
    }
    record['LIVE splitter at 1024 x 645, min-max'] =
      `${String(await splitter(win).getAttribute('aria-valuemin'))}-${String(await splitter(win).getAttribute('aria-valuemax'))}`;
    await splitter(win).focus();
    await splitter(win).press('Home');
    await expect(splitter(win)).toHaveAttribute('aria-valuenow', '300');
    await expect.poll(async () => (await win.getByTestId('column-right').boundingBox())?.width).toBe(300);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const names = [
      ['English', ids[1] ?? '', made.items[0] ?? ''],
      ['Gujarati', gujaratiId, made.items[1] ?? ''],
    ] as const;
    for (const [lang, mediaId, itemId] of names) {
      await hall.evaluate((id) => {
        const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
        if (!source?.set) throw new Error('no media source setter');
        const queued = new Map<HTMLVideoElement, string>();
        let held = true;
        const pending = {
          loads: 0,
          release: () => {
            held = false;
            for (const [video, value] of queued) source.set?.call(video, value);
          },
        };
        (globalThis as Hold).cueProbePending = pending;
        Object.defineProperty(HTMLMediaElement.prototype, 'src', {
          ...source,
          set(this: HTMLMediaElement, value: string) {
            if (held && this instanceof HTMLVideoElement && this.dataset['mediaId'] === id) {
              queued.set(this, value);
              pending.loads += 1;
              return;
            }
            source.set?.call(this, value);
          },
        });
      }, mediaId);
      expect(
        (await dispatch(win, { type: 'cueVideo', mediaId, playlist: { playlistId: made.id, itemId } })).ok,
      ).toBe(true);
      await expect
        .poll(() => hall.evaluate(() => (globalThis as Hold).cueProbePending?.loads ?? 0))
        .toBeGreaterThan(0);
      const status = win.getByTestId('video-cue').getByRole('status');
      await expect(status).toContainText('Preparing first frame…');
      const cue = (await snapshot(win)).videoCue;
      if (!cue) throw new Error('no cue');
      record[`${lang} label`] = cue.label;
      record[`${lang} preparing`] = await sweep(win);
      await cancelButton(win).focus();
      await win.keyboard.press('Shift+Tab');
      await win.keyboard.press('Tab');
      record[`${lang} preparing, Cancel's ring`] = await ringClips(win);
      await hall.evaluate(() => (globalThis as Hold).cueProbePending?.release());
      await cueReady(win);
      await expect(status).toContainText('Cue ready');
      await expect(goButton(win)).toBeEnabled();
      record[`${lang} ready`] = await sweep(win);
      await cancelButton(win).focus();
      await win.keyboard.press('Shift+Tab');
      record[`${lang} ready, Go's ring`] = await ringClips(win);
      await win.keyboard.press('Tab');
      record[`${lang} ready, Cancel's ring`] = await ringClips(win);
      await hall.evaluate(
        (id) => (globalThis as PageGlobals).drashti.engine.videoCueReady(id, 'picture', false),
        cue.id,
      );
      await expect(status).toContainText('could not load its first frame');
      record[`${lang} error`] = await sweep(win);
      await cancelButton(win).click();
      await expect(win.getByTestId('video-cue')).toHaveCount(0);
    }
  } finally {
    const out = process.env['UI29_SC_CUE_OUT'];
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'cue-card-sweep.json'), JSON.stringify(record, null, 1));
    }
    await app.close();
  }
  // What the probe found, in short: the narrowest real box (300 px LIVE) less a classic 11 px scrollbar, and up.
  const lines: string[] = [];
  const faultsFrom: string[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (typeof value !== 'object' || value === null) {
      lines.push(`${key}: ${String(value)}`);
      continue;
    }
    const { natural, readings } = value as { natural: number; readings: Reading[] };
    const from = Math.floor(natural - 11);
    const real = readings[0];
    const swept = readings.filter((r): r is Swept => typeof r[0] === 'number' && r[0] >= from);
    // Below 28 rem: alpha.29's narrow card. From it: alpha.28's wide card (two lines beside a 40 px first frame).
    const narrow = swept.filter((r) => r[0] < 448);
    const wide = [...new Set(swept.filter((r) => r[0] >= 448).map((r) => r[1]))].join('/');
    const tall = narrow.filter((r) => r[1] > r[2] + 18.5).map((r) => r[0]);
    const faulty = swept.filter((r) => r[3] !== '');
    const heights = [...new Set(narrow.map((r) => r[1]))].join('/');
    lines.push(
      `${key}: box ${natural.toFixed(2)} px, real card ${String(real?.[1])} px (Go ${String(real?.[2])}), name ${String(real?.[4])} px${real?.[5] ? ' shortened' : ''}${real?.[3] ? `, FAULTS ${real[3]}` : ''}; boxes ${String(from)}-447: heights ${heights}, taller than one row at ${tall.length ? `${String(tall[0])}-${String(tall.at(-1))} (${String(tall.length)})` : 'none'}; wide card (448-480) ${wide} px; faults at ${
        faulty.length
          ? faulty
              .map((r) => `${String(r[0])} ${r[3]}`)
              .slice(0, 4)
              .join(' | ')
          : 'none'
      }`,
    );
    if (!key.endsWith('error') && tall.length)
      faultsFrom.push(`${key}: more than one row at ${String(tall[0])}`);
    if (faulty.length) faultsFrom.push(`${key}: ${String(faulty.length)} widths with faults`);
    if (real?.[3]) faultsFrom.push(`${key} at its real width: ${real[3]}`);
  }
  for (const [key, value] of Object.entries(record))
    if (key.endsWith('ring') && typeof value === 'string' && !value.endsWith('whole'))
      faultsFrom.push(`${key}: ${value}`);
  console.log(lines.join('\n'));
  expect(faultsFrom, 'one row, whole words and controls, rings unclipped').toEqual([]);
});
