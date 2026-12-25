import { DEFAULT_DARK, DEFAULT_LIGHT, activePaint } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { EngineSnapshotMessage } from '../../../src/shared/engine/protocol';
import type { EngineState } from '../../../src/shared/engine/state';
import { initialEngineState } from '../../../src/shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, letTimePass, OWN_APPEARANCE, operatorPage, operatorReady } from '../helpers/helpers';
import { filledAs } from '../helpers/seeing/panel-paints';
import { decodePng } from '../helpers/seeing/png-decode';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { columnsLaidOutFor } from '../helpers/seeing/window-size';

// Own new spec only. Snapshot fixtures reach the real operator renderer through its normal IPC subscription;
// they never enter the engine, audio player, audience, stage, phone or stream. No media or sound is played.
// Four layer clears: the ticker (F7) went after alpha.25 (s60-gate1), as in bottom-bar.spec.ts.
const LAYERS = ['slide', 'background', 'audio', 'messages'] as const;
/** Each clear's word, shown beside its icon while its layer is empty (alpha.27, the owner: "full name rather than just
 * symbols"; alpha.24-rc5 showed the icon alone in a 32 px frame). */
const WORDS: Record<string, string> = {
  slide: 'Slide',
  background: 'Background',
  audio: 'Audio',
  messages: 'Messages',
};
const WIDTHS = [1008, 1024, 1280, 1410] as const;
const HEIGHTS = [645, 720, 900] as const;
// Follow draws the first approved dark or light palette. A named dark row remains in the forced-colours test,
// independently of the computer preference; every geometry, paint and forced-colours assertion stays the same.
const LOOKS = ['depth-light', 'depth-dark'] as const;
const NAMED = DEFAULT_DARK.id;
/**
 * The bar itself: LayerBar's own section, Pro Mode's `layer-bar` or Simple Mode's `simple-buttons`, each
 * data-zone="bar" as before. alpha.29's arrangement grid (6883eeb92 "Add the eight-arrangement grid scaffold and
 * choice", ArrangementGrid.tsx) marks the Pro slot holding it data-zone="bar" too, so that alone now finds two.
 */
const BAR = ':is([data-testid="layer-bar"], [data-testid="simple-buttons"])[data-zone="bar"]';
// Binary gzip stays outside the HTML report's inline JSON, with every exact record retained. Even an inline
// base64 fallback stays at most 48 MiB for all 48 contexts repeated three times.
const MAX_GEOMETRY_EVIDENCE_BYTES = 256 * 1024;
type Look = string;

function fixture(mask: number, covers: number, putBack = false): EngineState {
  const state = initialEngineState();
  state.blackout = (covers & 1) !== 0;
  state.wallpaper = (covers & 2) !== 0;
  state.canPutBack = putBack;
  if ((mask & 1) !== 0)
    state.layers.slide = {
      presentationId: 'placeholder-geometry',
      slideIndex: 0,
      shownAt: 0,
      notes: '',
      slide: { id: 'placeholder-geometry', width: 1920, height: 1080, background: '#000000', elements: [] },
    };
  if ((mask & 2) !== 0) state.layers.background = { kind: 'color', color: '#123456' };
  if ((mask & 4) !== 0)
    state.layers.audio = {
      id: 'placeholder-silent',
      title: 'Placeholder silent geometry',
      mediaId: null,
      volume: 0,
      loop: false,
      startedAt: 0,
      pausedAtMs: 0,
    };
  if ((mask & 8) !== 0) state.layers.messages = [{ id: 'placeholder-message', text: 'Placeholder message' }];
  return state;
}

async function sendState(
  app: ElectronApplication,
  win: Page,
  state: EngineState,
  rev: number,
): Promise<void> {
  const message: EngineSnapshotMessage = {
    kind: 'snapshot',
    version: state.version,
    state,
    rev,
    sentAt: Date.now(),
    session: 'placeholder-bar-geometry',
  };
  await app.evaluate(
    ({ BrowserWindow }, { url, message }) => {
      const target = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url);
      if (!target) throw new Error('The operator window is missing');
      target.webContents.send('engine:message', message);
    },
    { url: win.url(), message },
  );
  await win.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

async function appearance(app: ElectronApplication, win: Page, look: Look): Promise<void> {
  const depth = look.startsWith('depth-');
  expect(
    await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
      depth ? 'follow' : look,
    ),
  ).toMatchObject({ ok: true });
  if (depth)
    await app.evaluate(({ nativeTheme }, dark) => {
      nativeTheme.themeSource = dark ? 'dark' : 'light';
    }, look === 'depth-dark');
  await expect(win.locator('html')).toHaveAttribute(
    'data-appearance',
    depth ? (look === 'depth-dark' ? DEFAULT_DARK.id : DEFAULT_LIGHT.id) : look,
  );
  // Depth-all (s60-ui1-depth): every built-in appearance draws Depth, so the named Black and White do too, as
  // appearance-service.test.ts pins ("Black, White and other named choices keep Depth").
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
}

/**
 * How far each clear's line stands from the bar just outside it, as the picture shows them, in the middle of its two long
 * sides. (On a screen of one pixel to a px the short ones can lie half way between two, as the words' widths have it, and
 * are then two pixels of half the strength.)
 */
async function linesAgainstTheBar(win: Page) {
  const { width, rgba } = decodePng(await win.screenshot({ scale: 'css', animations: 'disabled' }));
  const at = (x: number, y: number) =>
    [0, 1, 2].map((i) => rgba[(Math.floor(y) * width + Math.floor(x)) * 4 + i] ?? 0) as [
      number,
      number,
      number,
    ];
  const hex = (c: readonly number[]) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const lines = [];
  for (const room of await win.locator('[data-clear-room]').all()) {
    const box = await room.locator('button').boundingBox();
    if (!box) throw new Error('No room for a clear');
    const x = box.x + box.width / 2;
    const [top, foot] = [Math.round(box.y), Math.round(box.y + box.height)];
    for (const [side, on, beside] of [
      // Inside the key's own border, which is clear here.
      ['top', top + 1, top - 3],
      ['foot', foot - 2, foot + 2],
    ] as const) {
      const [mark, bar] = [hex(at(x, on)), hex(at(x, beside))];
      lines.push({
        layer: await room.getAttribute('data-clear-room'),
        side,
        mark,
        bar,
        against: contrastRatio(mark, bar),
      });
    }
  }
  expect(lines.length).toBeGreaterThanOrEqual(6);
  return lines;
}

async function helpState(win: Page, on: boolean, alt = false): Promise<void> {
  const toggle = win.getByTestId('help-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== String(on)) await toggle.dispatchEvent('click');
  await expect(toggle).toHaveAttribute('aria-pressed', String(on));
  if (alt) await win.keyboard.down('Alt');
  else await win.keyboard.up('Alt');
  if (on || alt) await expect(win.locator('html')).not.toHaveAttribute('data-keys-hidden');
  else await expect(win.locator('html')).toHaveAttribute('data-keys-hidden', '');
}

const layout = (win: Page) =>
  win.locator(BAR).evaluate((bar) => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button[data-show-control]')];
    const controls = buttons.map((button) => {
      const room = button.closest('[data-clear-room], [data-bar-room]') ?? button;
      const layer = room.getAttribute('data-clear-room');
      const id = layer ?? room.getAttribute('data-bar-room') ?? button.dataset['testid'] ?? '';
      return {
        id,
        button: box(button),
        room: box(room),
        lit: button.hasAttribute('data-lit'),
        disabled: button.disabled || button.getAttribute('aria-disabled') === 'true',
        dimmed:
          layer && !button.hasAttribute('data-lit')
            ? { words: button.innerText.trim(), cut: button.scrollWidth > button.clientWidth + 1 }
            : null,
      };
    });
    const help = bar.querySelector('[data-what-is-this]');
    const clipping: string[] = [];
    for (const button of [...buttons, ...(help ? [help] : [])]) {
      const r = button.getBoundingClientRect();
      if (r.left - 4 < 0 || r.right + 4 > innerWidth || r.top - 4 < 0 || r.bottom + 4 > innerHeight)
        clipping.push(`${button.getAttribute('aria-label') ?? button.textContent}: ring outside viewport`);
      for (let parent = button.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        const p = parent.getBoundingClientRect();
        if (
          style.overflowX !== 'visible' &&
          (r.left - 4 < p.left + parent.clientLeft ||
            r.right + 4 > p.left + parent.clientLeft + parent.clientWidth)
        )
          clipping.push(
            `${button.getAttribute('aria-label') ?? button.textContent}: horizontal ring clipped by ${parent.tagName}`,
          );
        if (
          style.overflowY !== 'visible' &&
          (r.top - 4 < p.top + parent.clientTop ||
            r.bottom + 4 > p.top + parent.clientTop + parent.clientHeight)
        )
          clipping.push(
            `${button.getAttribute('aria-label') ?? button.textContent}: vertical ring clipped by ${parent.tagName}`,
          );
      }
    }
    return {
      controls,
      help: help ? box(help) : null,
      bar: box(bar),
      overflow: bar.scrollWidth > bar.clientWidth || document.documentElement.scrollWidth > innerWidth,
      clipping,
    };
  });

// alpha.27 (the owner on 9 Dec: "give full name rather than just symbols. T for slide then full Slide, and for all"):
// a dimmed clear shows its icon and its word, where alpha.24-rc5 drew its icon alone in a 32 px frame (the historical
// pre-B and A/B measurements here were of that frame). Its button fills the room its lit look holds (approved B's,
// unchanged, so the bar is no wider), its word whole inside it, from Windows' smallest window (1008) up, in both modes.
// alpha.29: in Pro Mode's arranged strip a clear's identity dot stands in its icon's place, the glyph hidden
// (BUILD-SPEC.md §1, the bottom strip: "Slide · Background · Audio · Messages · Lower Thirds: each has a 1 px
// --clear-<slug>-edge and a dot"; 6d21cc92d "Arrange the bottom strip while preserving show actions",
// arrangement-bottom.css: "The inherited dot is the layer mark in the compact strip; its complete word stays visible";
// the approved mocks design-zones/dir-A-1024x645.png and dir-A-1280x720.png). Simple Mode keeps alpha.28's bar and its
// icons (CHANGES-29.md, Layout §9).
test('dimmed clears show their icon (Pro’s arranged strip: their dot) and word, whole, in the room their lit look holds, at 1008, 1024, 1280 and 1410', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const measure = () =>
      win.locator(BAR).evaluate((bar) => {
        const numberBox = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        };
        const rooms = [...bar.querySelectorAll<HTMLElement>('[data-clear-room]')].map((room) => {
          const button = room.querySelector('button');
          const heldLit = room.querySelector('span[aria-hidden="true"]');
          if (!button || !heldLit) throw new Error('A clear room or its held lit look is missing');
          const icon = button.querySelector('svg');
          const dot = button.querySelector(':scope > [data-clear-identity-dot]');
          const word = button.querySelector(':scope > span:not([aria-hidden])');
          return {
            layer: room.dataset['clearRoom'] ?? '',
            lit: button.hasAttribute('data-lit'),
            room: numberBox(room),
            button: numberBox(button),
            heldLitWidth: heldLit.getBoundingClientRect().width,
            words: button.innerText.trim(),
            cut: button.scrollWidth > button.clientWidth + 1,
            icon: icon && getComputedStyle(icon).display !== 'none' ? numberBox(icon) : null,
            // Its identity dot, drawn (alpha.29).
            dot:
              dot && getComputedStyle(dot).display !== 'none' && dot.getBoundingClientRect().width > 0
                ? numberBox(dot)
                : null,
            word: word ? numberBox(word) : null,
          };
        });
        // The room left between what is on the left of the bar and its ?'s place (pushed to the far end, ml-auto):
        // what is spare.
        const children = [...bar.children];
        const helpAt = children.findIndex((el) => el.classList.contains('ml-auto'));
        const leftEnd = Math.max(
          ...children.slice(0, Math.max(helpAt, 0)).map((el) => el.getBoundingClientRect().right),
        );
        return {
          rooms,
          spare: helpAt > 0 ? (children[helpAt]?.getBoundingClientRect().left ?? 0) - leftEnd : null,
          overflow: bar.scrollWidth > bar.clientWidth,
        };
      });
    const measured = [];
    let rev = 1_000_000;
    for (const simple of [false, true]) {
      if (simple) {
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
        ).toMatchObject({ ok: true });
        await expect(win.getByTestId('simple-buttons')).toBeVisible();
      }
      const layers = simple ? LAYERS.slice(0, 3) : LAYERS;
      for (const width of WIDTHS) {
        await win.setViewportSize({ width, height: 645 });
        // Read once the operator's columns are laid out for this width (window-size.ts, columnsLaidOutFor), as after
        // every resize below: Pro's grid and Simple's columns take the width from the resize event, which a slow Mac
        // brings late, and Clear all's room is the first column's (a27-bar-centre :85 on GitHub's Mac read 1024's at
        // 1920 with Help off, the new one with Help on). The dimmed and lit reads compare boxes, so both see one layout.
        await columnsLaidOutFor(win, width);
        await sendState(app, win, fixture(0, 0), rev++);
        const dimmed = await measure();
        await sendState(app, win, fixture(simple ? 7 : 15, 3), rev++);
        const lit = await measure();
        const at = `${simple ? 'Simple' : 'Pro'}, ${width}`;
        measured.push({ mode: simple ? 'simple' : 'pro', width, dimmed, lit });
        expect(
          dimmed.rooms.map((r) => r.layer),
          at,
        ).toEqual([...layers]);
        expect(dimmed.overflow, `${at}: the bar does not scroll`).toBe(false);
        expect(lit.overflow, `${at}, all lit: the bar does not scroll`).toBe(false);
        for (const [i, room] of dimmed.rooms.entries()) {
          const where = `${at}: ${room.layer}`;
          expect(room.lit, where).toBe(false);
          // Its icon and its word, whole, nothing else (its key in its tooltip); in Pro's arranged strip its dot in
          // the icon's place, no glyph (above).
          expect(room.words, where).toBe(WORDS[room.layer]);
          expect(room.cut, `${where}: its word whole`).toBe(false);
          if (!simple) expect(room.icon, `${where}: no glyph, its dot instead`).toBeNull();
          const mark = simple ? room.icon : room.dot;
          const markName = simple ? 'icon' : 'dot';
          expect(mark, `${where}: its ${markName}`).not.toBeNull();
          expect(room.word, `${where}: its word`).not.toBeNull();
          if (mark && room.word) {
            expect(room.word.x, `${where}: its word after its ${markName}`).toBeGreaterThanOrEqual(
              mark.x + mark.width,
            );
            expect(room.word.x + room.word.width, `${where}: its word inside its button`).toBeLessThanOrEqual(
              room.button.x + room.button.width,
            );
          }
          // Its button fills its room, 32 px tall, the room the lit look holds (no wider than before).
          expect(room.button, where).toEqual(room.room);
          expect(room.room.height, where).toBe(32);
          expect(room.room.width, `${where}: the lit look's room`).toBe(room.heldLitWidth);
          // Lit, the very same box: nothing moves.
          expect(lit.rooms[i]?.lit, where).toBe(true);
          expect(lit.rooms[i]?.room, `${where}: lit, the same room`).toEqual(room.room);
        }
      }
    }
    console.log(
      `A27_LABELS_MEASURED ${JSON.stringify(measured.map(({ mode, width, dimmed }) => ({ mode, width, spare: dimmed.spare, rooms: dimmed.rooms.map((r) => [r.layer, r.room.width]) })))}`,
    );
    await test.info().attach('a27-dimmed-clear-words.json', {
      body: JSON.stringify(measured, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});

// alpha.27 (the owner on 9 Dec: "give full name rather than just symbols"; option A): Picture in Picture and Lower
// Thirds show their words at every width, below 1280 px on two lines in small type with no icon ("Picture in /
// Picture", "Lower / Thirds"), from 1280 px their icon and one line (their icon alone below 1440 px before; from 1440
// until a-opener1280, when at 1280 to 1439 px they stood on two lines beside ~190 px of empty bar: one line takes
// 176 px more, so at 1280 with Help on the bar keeps ~20, more than 1008's 15; under 1280 nothing changed). With
// nothing up and with every clear lit and both covers on, Help off and on (its ? too: the bar at its widest), the bar
// is one row, nothing on it cut or scrolling, from Windows' smallest window (1008) up. alpha.28 (the owner on 10 Dec):
// at 1024 px and narrower a short name on one line, a word of its name ("Thirds"), its name for screen readers whole
// and its tooltip starting with it; from 1025 to 1279 px the two lines, and from 1280 (1920 too) the name as before.
// alpha.28 P7: Picture in Picture left the bar (the top bar's alone, opening its own window), and Lower Thirds is
// marked as an opener, its ↗ after its words at every width, inside its edges.
// alpha.29: Pro Mode's arranged strip (6d21cc92d "Arrange the bottom strip while preserving show actions";
// LayerBar.tsx LowerThirdsOpener `arranged`) gives Lower Thirds its whole name on one line at every width, in the
// strip's 12 px type (arrangement-bottom.css: `[data-arrangement-bottom='true'] button { font-size: 12px }`), with its
// identity dot as each clear has and no glyph, its ↗ after its words as before. Evidence: BUILD-SPEC.md §1, the
// bottom strip ("Slide · Background · Audio · Messages · Lower Thirds: each has a 1 px --clear-<slug>-edge and a dot");
// the approved mocks design-zones/dir-A-1024x645.png and dir-A-1280x720.png ("Lower Thirds" whole, with its dot, on
// one line at both; mock.src.html `.clear { font-size: 12px }`); build/ui29-bottom.md ("Complete labels remain in the
// arranged branch"). alpha.28's short "Thirds", two lines and icon stay the legacy bar's (the practice show's: App.tsx
// `arranged={!practising}`); Simple Mode has no Lower Thirds.
test('Lower Thirds shows its words and ↗ at every width: its whole name and its dot on one line in the arranged strip, from 1008 px to 1920; no Picture in Picture in the bar; the bar whole from 1008 px', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const measure = () =>
      win.locator(BAR).evaluate((bar) => {
        const openers = ['bar-lower-thirds'].map((id) => {
          const button = bar.querySelector<HTMLElement>(`[data-testid="${id}"]`);
          const words = button?.querySelector<HTMLElement>(':scope > span:not([aria-hidden])');
          if (!button || !words) throw new Error(`${id} or its words are missing`);
          const box = button.getBoundingClientRect();
          const said = words.getBoundingClientRect();
          const icon = button.querySelector('svg');
          const arrow = button.querySelector<SVGElement>('svg[data-opens-window]');
          const arrowBox = arrow?.getBoundingClientRect();
          const dotBox = button.querySelector(':scope > [data-clear-identity-dot]')?.getBoundingClientRect();
          // The lines drawn: the tops of its words' line boxes (a hidden line has none). The arranged strip's words
          // are one text, not a span a line as the legacy bar's, so their line boxes are read, not their children.
          const drawn = document.createRange();
          drawn.selectNodeContents(words);
          const lineTops = [...drawn.getClientRects()]
            .filter((r) => r.width > 0)
            .map((r) => Math.round(r.top));
          return {
            id,
            name: button.getAttribute('aria-label') ?? '',
            words: words.innerText.replace(/\s+/gu, ' ').trim(),
            lines: new Set(lineTops).size,
            size: getComputedStyle(words).fontSize,
            icon: icon !== null && icon !== arrow && getComputedStyle(icon).display !== 'none',
            // Its identity dot, drawn before its words (alpha.29).
            dot: dotBox !== undefined && dotBox.width > 0 && dotBox.right <= said.left,
            // Its ↗, shown, after its words and inside its edges.
            arrow:
              arrowBox !== undefined &&
              arrowBox.width > 0 &&
              arrowBox.left >= said.right &&
              arrowBox.right <= box.right - 1,
            height: box.height,
            width: box.width,
            // Its words inside its edges, whole.
            inside:
              said.left >= box.left + 1 &&
              said.right <= box.right - 1 &&
              said.top >= box.top + 1 &&
              said.bottom <= box.bottom - 1,
            cut: button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1,
          };
        });
        // Picture in Picture is not in the bar (alpha.28 P7): no button, room or name of it.
        const pip = [...bar.querySelectorAll<HTMLElement>('button, [data-bar-room]')].filter(
          (el) =>
            el.dataset['testid'] === 'bar-pip' ||
            el.dataset['barRoom'] === 'pip' ||
            (el.getAttribute('aria-label') ?? el.innerText).includes('Picture in Picture'),
        ).length;
        const buttons = [...bar.querySelectorAll<HTMLElement>('button')].filter(
          (b) => b.offsetParent !== null && !b.getAttribute('aria-label')?.startsWith('What is this?'),
        );
        const tops = buttons.map((b) => Math.round(b.getBoundingClientRect().top));
        const children = [...bar.children];
        const helpAt = children.findIndex((el) => el.classList.contains('ml-auto'));
        const leftEnd = Math.max(
          ...children.slice(0, Math.max(helpAt, 0)).map((el) => el.getBoundingClientRect().right),
        );
        return {
          openers,
          pip,
          rows: Math.max(...tops) - Math.min(...tops),
          cut: buttons
            .filter((b) => b.scrollWidth > b.clientWidth + 1)
            .map((b) => b.getAttribute('aria-label') ?? b.innerText),
          overflow: bar.scrollWidth > bar.clientWidth,
          spare: helpAt > 0 ? (children[helpAt]?.getBoundingClientRect().left ?? 0) - leftEnd : null,
        };
      });
    const measured = [];
    let rev = 2_000_000;
    for (const width of [1008, 1024, 1025, 1279, 1280, 1439, 1440, 1600, 1920] as const) {
      await win.setViewportSize({ width, height: 645 });
      await columnsLaidOutFor(win, width);
      // Help on too: the bar's ? beside the covers then, the bar at its widest (its keys hold their room either way).
      for (const [what, mask, covers, help] of [
        ['nothing up', 0, 0, false],
        ['every clear lit, both covers on', 15, 3, false],
        ['nothing up, Help on', 0, 0, true],
        ['every clear lit, both covers on, Help on', 15, 3, true],
      ] as const) {
        await helpState(win, help);
        await sendState(app, win, fixture(mask, covers), rev++);
        const now = await measure();
        const at = `${String(width)}, ${what}`;
        measured.push({ width, what, ...now });
        expect(now.overflow, `${at}: the bar does not scroll`).toBe(false);
        expect(now.rows, `${at}: one row`).toBeLessThanOrEqual(2);
        expect(now.cut, `${at}: no button cut`).toEqual([]);
        expect(now.spare ?? -1, `${at}: room to spare before the ?`).toBeGreaterThanOrEqual(0);
        expect(now.pip, `${at}: no Picture in Picture in the bar`).toBe(0);
        for (const opener of now.openers) {
          const where = `${at}: ${opener.id}`;
          // The arranged strip: its whole name at every width (above).
          expect(opener.words, where).toBe('Lower Thirds');
          // Its name, whole at every width, holds the words seen (WCAG 2.5.3).
          expect(opener.name, `${where}: its name`).toBe('Lower Thirds');
          expect(opener.name.split(' '), `${where}: the words seen in its name`).toEqual(
            expect.arrayContaining(opener.words.split(' ')),
          );
          expect(opener.lines, `${where}: its lines`).toBe(1);
          expect(opener.size, `${where}: its type`).toBe('12px');
          expect(opener.icon, `${where}: no glyph`).toBe(false);
          expect(opener.dot, `${where}: its dot before its words`).toBe(true);
          expect(opener.arrow, `${where}: its ↗ after its words, inside its edges`).toBe(true);
          expect(opener.height, `${where}: the bar's 32 px`).toBe(32);
          expect(opener.inside, `${where}: its words inside its edges`).toBe(true);
          expect(opener.cut, `${where}: not cut`).toBe(false);
        }
      }
    }
    // At 1024 × 645 the tooltip still starts with the whole name.
    await win.setViewportSize({ width: 1024, height: 645 });
    await columnsLaidOutFor(win, 1024);
    await helpState(win, false);
    await sendState(app, win, fixture(0, 0), rev++);
    for (const [id, name] of [['bar-lower-thirds', 'Lower Thirds']] as const) {
      await win.mouse.move(0, 0);
      await win.getByTestId(id).hover();
      // Its tooltip is aria-hidden (describes={false}: its name already says it), so found by its role attribute.
      const tip = win.locator('[role="tooltip"]').filter({ hasText: name });
      await expect(tip, `${id}'s tooltip at 1024`).toBeVisible();
      expect((await tip.innerText()).startsWith(name), `${id}'s tooltip starts with its whole name`).toBe(
        true,
      );
    }
    await win.mouse.move(0, 0);
    console.log(
      `A27_OPENERS_MEASURED ${JSON.stringify(measured.map(({ width, what, spare, openers }) => ({ width, what, spare, openers: openers.map((o) => [o.id, o.width]) })))}`,
    );
    await test.info().attach('a27-opener-words.json', {
      body: JSON.stringify(measured, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});

for (const simple of [false, true])
  for (const look of LOOKS)
    for (const width of WIDTHS)
      for (const height of HEIGHTS)
        test(`exact bottom-bar boxes: ${simple ? 'Simple' : 'Pro'}, ${look}, ${width} x ${height}, every layer/cover/Help/key combination`, async () => {
          const { app } = await launchApp(OWN_APPEARANCE);
          try {
            const win = await operatorPage(app);
            await win.setViewportSize({ width, height });
            await operatorReady(win);
            await win.evaluate(() => document.fonts.ready.then(() => undefined));
            await columnsLaidOutFor(win, width);
            await appearance(app, win, look);
            if (simple) {
              expect(
                await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
              ).toMatchObject({ ok: true });
              await expect(win.getByTestId('simple-buttons')).toBeVisible();
            }
            let rev = 1_000_000;
            const records: {
              mask: number;
              covers: number;
              putBack: boolean;
              help: string;
              layout: Awaited<ReturnType<typeof layout>>;
            }[] = [];
            const differences: string[] = [];
            await sendState(app, win, fixture(0, 0), rev++);
            await helpState(win, false);
            const baseline = await layout(win);
            let helpBox: Awaited<ReturnType<typeof layout>>['help'] = null;
            for (const hints of simple
              ? (['hidden', 'Alt', 'Help'] as const)
              : (['hidden', 'Alt', 'Help', 'card'] as const)) {
              await helpState(win, hints === 'Help' || hints === 'card', hints === 'Alt');
              if (hints === 'card') {
                await win.getByTestId('what-is-this-controls').dispatchEvent('click');
                await expect(win.getByTestId('what-is-this')).toBeVisible();
              }
              for (let covers = 0; covers < 4; covers++) {
                const masks = Array.from({ length: simple ? 8 : 16 }, (_, n) => n ^ (n >> 1));
                for (const mask of [...masks, -2, -1]) {
                  const putBack = mask === -1;
                  const shown = fixture(mask < 0 ? 0 : mask, covers, putBack);
                  // A lower third alone enables Clear all while every layer-clear remains dimmed.
                  if (mask === -2)
                    shown.layers.lowerThird = {
                      id: 'placeholder-dimmed-clears',
                      lines: ['Placeholder lower third'],
                      look: DEFAULT_LOWER_THIRD_LOOK,
                      where: 'hall',
                      animation: 'fade-quick',
                      shownAt: 0,
                    };
                  await sendState(app, win, shown, rev++);
                  const now = await layout(win);
                  records.push({ mask, covers, putBack, help: hints, layout: now });
                  const state = `${hints}, covers=${covers}, layers=${mask}, putBack=${String(putBack)}`;
                  if (
                    !putBack &&
                    now.controls.find((control) => control.id === 'clear-all')?.disabled !== (mask === 0)
                  )
                    throw new Error(`${state}: fixture did not draw Clear all's enabled/disabled state`);
                  if (now.controls.length !== baseline.controls.length)
                    differences.push(`${state}: control count changed`);
                  for (const control of now.controls) {
                    const was = baseline.controls.find((c) => c.id === control.id);
                    // Exact floating-point DOM geometry, not rounded values or a pixel tolerance.
                    if (!was || JSON.stringify(control.button) !== JSON.stringify(was.button))
                      differences.push(
                        `${state}: ${control.id} button ${JSON.stringify(control.button)} != ${JSON.stringify(was?.button)}`,
                      );
                    if (!was || JSON.stringify(control.room) !== JSON.stringify(was.room))
                      differences.push(`${state}: ${control.id} room moved`);
                    if (control.dimmed && (control.dimmed.words !== WORDS[control.id] || control.dimmed.cut))
                      differences.push(
                        `${state}: ${control.id} dimmed without its whole word ${JSON.stringify(control.dimmed)}`,
                      );
                    if (LAYERS.includes(control.id as (typeof LAYERS)[number])) {
                      const index = LAYERS.indexOf(control.id as (typeof LAYERS)[number]);
                      if (control.lit !== (mask >= 0 && (mask & (1 << index)) !== 0))
                        throw new Error(`${state}: fixture did not draw ${control.id}`);
                    }
                  }
                  if (now.help) {
                    helpBox ??= now.help;
                    if (JSON.stringify(now.help) !== JSON.stringify(helpBox))
                      differences.push(`${state}: Help button moved`);
                  }
                  if (now.overflow || now.clipping.length > 0)
                    differences.push(`${state}: overflow/ring ${JSON.stringify(now.clipping)}`);
                }
              }
              if (hints === 'card') {
                await expect(win.getByRole('button', { name: 'Got it', exact: true })).toBeFocused();
                await win.keyboard.press('Escape');
                await expect(win.getByTestId('what-is-this')).toHaveCount(0);
                await expect(win.getByTestId('what-is-this-controls')).toBeFocused();
              }
            }
            await win.keyboard.up('Alt');
            const plainEvidence = JSON.stringify({ baseline, records, differences }, null, 2);
            const evidence = gzipSync(Buffer.from(plainEvidence));
            expect(
              evidence.byteLength,
              'Lossless geometry evidence must fit the HTML report through three complete native matrices',
            ).toBeLessThanOrEqual(MAX_GEOMETRY_EVIDENCE_BYTES);
            expect(
              gunzipSync(evidence).toString('utf8'),
              'Every exact geometry record survives packing',
            ).toBe(plainEvidence);
            await test.info().attach('all-control-boxes.json.gz', {
              body: evidence,
              contentType: 'application/gzip',
            });
            expect(
              differences.length,
              'Every exact button/room box, including pressable Clear all, Put it back, mixed clears, covers and Help/keys: ' +
                differences.slice(0, 12).join('\n'),
            ).toBe(0);
          } finally {
            await app.close();
          }
        });

for (const simple of [false, true])
  for (const look of simple ? LOOKS : [...LOOKS, NAMED])
    test(`dimmed clear paint in forced colours: ${simple ? 'Simple' : 'Pro'}, ${look}`, async () => {
      const { app } = await launchApp(OWN_APPEARANCE);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await win.evaluate(() => document.fonts.ready.then(() => undefined));
        await appearance(app, win, look);
        if (simple) {
          expect(
            await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
          ).toMatchObject({ ok: true });
          await expect(win.getByTestId('simple-buttons')).toBeVisible();
        }
        let rev = 1_000_000;
        const paintDefects: string[] = [];
        const records = [];
        for (const width of [1024, 1280]) {
          await win.setViewportSize({ width, height: 720 });
          await columnsLaidOutFor(win, width);
          for (const forcedColors of ['none', 'active'] as const) {
            await win.emulateMedia({ forcedColors });
            expect(await win.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(
              forcedColors === 'active',
            );
            await sendState(app, win, fixture(0, 0), rev++);
            const baseline = await layout(win);
            const boxes = (value: typeof baseline) =>
              value.controls.map(({ id, button, room }) => ({ id, button, room }));
            for (const state of [fixture(15, 3), fixture(0, 0, true), fixture(0, 0)]) {
              await sendState(app, win, state, rev++);
              const current = await layout(win);
              expect(boxes(current), `${width}, ${forcedColors}: exact button and room boxes`).toEqual(
                boxes(baseline),
              );
              expect(current.overflow).toBe(false);
              expect(current.clipping).toEqual([]);
              for (const control of current.controls.filter((c) =>
                LAYERS.includes(c.id as (typeof LAYERS)[number]),
              )) {
                expect(control.button).toEqual(control.room);
                if (control.dimmed) expect(control.dimmed).toEqual({ words: WORDS[control.id], cut: false });
              }
            }
            const paint = await win.locator('[data-clear-room]').evaluateAll((rooms) => {
              const visibleColour = (colour: string) =>
                colour !== 'transparent' && !/^rgba\(.+,\s*0(?:\.0+)?\)$/.test(colour);
              const borders = (element: Element) => {
                const style = getComputedStyle(element);
                return ['top', 'right', 'bottom', 'left'].map((side) => ({
                  side,
                  width: Number.parseFloat(style.getPropertyValue(`border-${side}-width`)),
                  style: style.getPropertyValue(`border-${side}-style`),
                  visibleColour: visibleColour(style.getPropertyValue(`border-${side}-color`)),
                }));
              };
              return rooms.map((room) => {
                const button = room.querySelector('button');
                if (!button) throw new Error('Missing dimmed clear');
                return {
                  layer: room.getAttribute('data-clear-room'),
                  edges: borders(button),
                  outerFill: visibleColour(getComputedStyle(button).backgroundColor),
                  outerFillColour: getComputedStyle(button).backgroundColor,
                  outerShadow: getComputedStyle(button).boxShadow,
                  // No frame inside it any more (alpha.24-rc5's 32 px square round the icon alone).
                  innerFrames: [...button.querySelectorAll('*')].filter((el) =>
                    borders(el).some((edge) => edge.width > 0 && edge.style !== 'none'),
                  ).length,
                };
              });
            });
            records.push({ width, forcedColors, paint });
            const { mu } = activePaint(look === 'depth-light' ? DEFAULT_LIGHT.id : DEFAULT_DARK.id);
            const line = await filledAs(
              win,
              `color-mix(in srgb, ${mu} ${look === 'depth-light' ? '60%' : '54%'}, transparent)`,
            );
            if (forcedColors === 'none') {
              // The keyboard's ring, still round the first of them from the width before, lies where the bar is read.
              await win.evaluate(() => {
                if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
              });
              await letTimePass(win, 300, 'a state sent a moment ago has faded in');
              expect(
                (await linesAgainstTheBar(win)).filter(({ against }) => against < 3),
                `${width}: each waiting clear's line at 3 to 1 against the bar beside it`,
              ).toEqual([]);
            }
            for (const frame of paint) {
              if ((forcedColors === 'active' && frame.outerFill) || frame.innerFrames > 0)
                paintDefects.push(`${width}, ${forcedColors}: ${JSON.stringify(frame)}`);
              // Its own edge, the whole room's, 1 px all round, drawn in forced colours too (alpha.27).
              expect(frame.edges).toEqual(
                ['top', 'right', 'bottom', 'left'].map((side) => ({
                  side,
                  width: 1,
                  style: 'solid',
                  visibleColour: forcedColors === 'active',
                })),
              );
              if (forcedColors === 'none') {
                // alpha.31 (the owner's 3D keys, 22 Dec 2026): what cannot be pressed is no key. It lies flat in the bar,
                // no fill of its own, inside one line, painted inset (no physical outline). In a colour of glass, as these
                // are since 25 Dec 2026, that line is the quiet words' own, clear enough to find the place by (below).
                expect(frame.outerFillColour).toBe('rgba(0, 0, 0, 0)');
                expect(frame.outerShadow).toContain(`${line} 0px 0px 0px 1px inset`);
              }
            }
            // Pro's empty clears are native-disabled. Simple's remain keyboard stops with their ring.
            if (!simple) await sendState(app, win, fixture(15, 3), rev++);
            const clear = win.locator('[data-clear-room="slide"] button');
            await win.keyboard.press('Tab');
            await clear.focus();
            await expect(clear).toBeFocused();
            expect(
              await clear.evaluate((button) => ({
                focusVisible: button.matches(':focus-visible'),
                width: getComputedStyle(button).outlineWidth,
                style: getComputedStyle(button).outlineStyle,
              })),
            ).toEqual({ focusVisible: true, width: '2px', style: 'solid' });
          }
        }
        await test.info().attach('dimmed-forced-colour-paint.json', {
          body: JSON.stringify({ records, paintDefects }, null, 2),
          contentType: 'application/json',
        });
        expect(
          paintDefects,
          'Console clears lie flat in the bar inside their line; forced colours keep native edges with no fill; neither has an inner frame',
        ).toEqual([]);
      } finally {
        await app.close();
      }
    });

// Approved B (alpha.25): a held lit room carries its words and key, no decorative icon, so from 1280 px, where the bar
// drew one, each room was 21 px narrower (15 px icon, 6 px gap). alpha.29: Pro Mode's arranged strip draws no glyph in
// a clear's room at any width, its identity dot instead (6d21cc92d, arrangement-bottom.css: `[data-arrangement-bottom=
// 'true'] [data-clear-room] svg { display: none }`, "The inherited dot is the layer mark in the compact strip";
// BUILD-SPEC.md §1, each clear "has ... a dot"; build/ui29-bottom.md "decorative dimmed glyphs yield to those dots"),
// so a decorative icon put back in a held look takes no room there at any width: 0 px at every width.
test('approved B: each held layer room gives a decorative icon no room in the arranged strip at any width (its dot instead), with words and shortcuts intact', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    await sendState(app, win, fixture(15, 3), 1_000_000);
    for (const width of WIDTHS) {
      await win.setViewportSize({ width, height: 720 });
      await columnsLaidOutFor(win, width);
      const geometry = await win.locator(BAR).evaluate((bar) => {
        const rooms = [...bar.querySelectorAll<HTMLElement>('[data-clear-room]')];
        const current = rooms.map((room) => room.getBoundingClientRect().width);
        const litIcons = rooms.map(
          (room) =>
            [...room.querySelectorAll('button svg')].filter(
              (icon) => getComputedStyle(icon).display !== 'none',
            ).length,
        );
        const clone = bar.cloneNode(true) as HTMLElement;
        clone.style.position = 'fixed';
        clone.style.left = '0';
        clone.style.top = '0';
        clone.style.width = `${innerWidth}px`;
        clone.style.visibility = 'hidden';
        document.body.append(clone);
        try {
          for (const room of clone.querySelectorAll<HTMLElement>('[data-clear-room]')) {
            const held = room.querySelector('span[aria-hidden="true"]');
            if (!held) throw new Error('Missing held words and key');
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '15');
            svg.setAttribute('height', '15');
            svg.setAttribute('class', 'hidden shrink-0 min-[1280px]:block');
            held.prepend(svg);
          }
          const legacy = [...clone.querySelectorAll('[data-clear-room]')].map(
            (room) => room.getBoundingClientRect().width,
          );
          return { current, legacy, saved: current.map((w, i) => (legacy[i] ?? 0) - w), litIcons };
        } finally {
          clone.remove();
        }
      });
      expect(geometry.litIcons, `${width}: words and keys replace decorative lit icons`).toEqual([
        0, 0, 0, 0,
      ]);
      expect(
        geometry.saved,
        `${width}: the old decorative icon and gap take no room in the arranged strip, at any width`,
      ).toEqual(Array<number>(4).fill(0));
      for (const [index, layer] of LAYERS.entries()) {
        const button = win.locator(`[data-clear-room="${layer}"] button`);
        await expect(button).toHaveAccessibleName(`Clear ${layer} (on screen)`);
        await expect(button).toHaveAttribute('aria-keyshortcuts', ['F2', 'F3', 'F5', 'F6'][index] ?? '');
        await expect(button.locator('kbd')).toHaveText(['F2', 'F3', 'F5', 'F6'][index] ?? '');
      }
      console.log(`A25_UI2_APPROVED_B ${JSON.stringify({ width, ...geometry })}`);
    }
  } finally {
    await app.close();
  }
});
