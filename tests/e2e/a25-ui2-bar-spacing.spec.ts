import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { EngineSnapshotMessage } from '../../src/shared/engine/protocol';
import type { EngineState } from '../../src/shared/engine/state';
import { initialEngineState } from '../../src/shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../src/shared/lower-thirds';
import type { PageGlobals } from './helpers';
import { launchApp, OWN_APPEARANCE, operatorPage, operatorReady } from './helpers';

// Own new spec only. Snapshot fixtures reach the real operator renderer through its normal IPC subscription;
// they never enter the engine, audio player, audience, stage, phone or stream. No media or sound is played.
// Four layer clears: the ticker (F7) went after alpha.25 (s60-gate1), as in bottom-bar.spec.ts.
const LAYERS = ['slide', 'background', 'audio', 'messages'] as const;
const WIDTHS = [1008, 1024, 1280, 1410] as const;
const HEIGHTS = [645, 720, 900] as const;
// Follow draws Depth in Black on a dark computer and in White on a light one (depth-dark, depth-light). The named
// Black and White are the very same built-in Appearance objects (appearance-service.ts shown(), Depth-all), so
// their rows only repeated these twins: 52 launches. One named row stays, so a named choice is still seen drawing
// Depth: Black, in Pro's forced-colours test. Black because CI's computers are light: Follow starts in White, so a
// choice by name must move data-appearance too, which a named White could not show.
const LOOKS = ['depth-light', 'depth-dark'] as const;
const NAMED = 'black' as const;
// Binary gzip stays outside the HTML report's inline JSON, with every exact record retained. Even an inline
// base64 fallback stays at most 48 MiB for all 48 contexts repeated three times.
const MAX_GEOMETRY_EVIDENCE_BYTES = 256 * 1024;
type Look = (typeof LOOKS)[number] | typeof NAMED;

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
    depth ? (look === 'depth-dark' ? 'black' : 'white') : look,
  );
  // Depth-all (s60-ui1-depth): every built-in appearance draws Depth, so the named Black and White do too, as
  // appearance-service.test.ts pins ("Black, White and other named choices keep Depth").
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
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
  win.locator('[data-zone="bar"]').evaluate((bar) => {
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
        compact:
          layer && !button.hasAttribute('data-lit')
            ? box(button.querySelector('[data-compact-clear]') ?? button)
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

// Historical pre-B and A/B are isolated DOM copies, removed in finally, with no handlers or product changes.
// Reconstruct pre-B's held lit icons and 32 px buttons; A fills those rooms, B omits the lit icons from 1280.
test('measured historical pre-B, current and A/B layouts at 1024, 1280 and 1410', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const measured = [];
    for (const width of [1024, 1280, 1410]) {
      await win.setViewportSize({ width, height: 720 });
      measured.push(
        await win.locator('[data-zone="bar"]').evaluate((bar, width) => {
          const numberBox = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          };
          const measure = (root: Element, option: string) => {
            const rooms = [...root.querySelectorAll<HTMLElement>('[data-clear-room]')].map((room) => {
              const button = room.querySelector('button');
              const held = room.querySelector('span[aria-hidden="true"]');
              if (!button || !held) throw new Error('A clear room or its held lit look is missing');
              return {
                layer: room.dataset['clearRoom'],
                room: numberBox(room),
                compactButton: numberBox(button),
                litWidth: held.getBoundingClientRect().width,
                paintedCompactWidth: (
                  button.querySelector('[data-compact-clear], [data-proposal-compact]') ?? button
                ).getBoundingClientRect().width,
                paintedCompactHeight: (
                  button.querySelector('[data-compact-clear], [data-proposal-compact]') ?? button
                ).getBoundingClientRect().height,
              };
            });
            const gaps = rooms.slice(1).map((room, i) => {
              const previous = rooms[i];
              if (!previous) throw new Error('Previous clear room missing');
              return (
                room.room.x +
                room.room.width / 2 -
                room.paintedCompactWidth / 2 -
                (previous.room.x + previous.room.width / 2 + previous.paintedCompactWidth / 2)
              );
            });
            return {
              option,
              group: numberBox(root.querySelector('[aria-label="Clear one layer"]') ?? root),
              rooms,
              paintedGaps: gaps,
              overflow: root.scrollWidth > root.clientWidth,
            };
          };
          const current = measure(bar, 'current product (approved B)');
          const legacy = bar.cloneNode(true) as HTMLElement;
          legacy.style.position = 'fixed';
          legacy.style.left = '0';
          legacy.style.top = '0';
          legacy.style.width = `${width}px`;
          legacy.style.visibility = 'hidden';
          document.body.append(legacy);
          try {
            for (const room of legacy.querySelectorAll<HTMLElement>('[data-clear-room]')) {
              const button = room.querySelector<HTMLButtonElement>('button');
              const held = room.querySelector<HTMLElement>('span[aria-hidden="true"]');
              const painted = button?.querySelector<HTMLElement>('[data-compact-clear]');
              if (!button || !held || !painted) throw new Error('Missing historical compact clear');
              const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
              icon.setAttribute('width', '15');
              icon.setAttribute('height', '15');
              icon.setAttribute('class', 'hidden shrink-0 min-[1280px]:block');
              held.prepend(icon);
              button.className = `${painted.className} col-start-1 row-start-1`;
              button.replaceChildren(...painted.childNodes);
            }
            const historicalPreB = measure(legacy, 'historical pre-B (reconstructed)');
            const proposals = ['A', 'B'].map((option) => {
              const clone = legacy.cloneNode(true) as HTMLElement;
              document.body.append(clone);
              try {
                for (const room of clone.querySelectorAll<HTMLElement>('[data-clear-room]')) {
                  const button = room.querySelector<HTMLButtonElement>('button');
                  const held = room.querySelector<HTMLElement>('span[aria-hidden="true"]');
                  if (!button || !held) throw new Error('Missing proposal clear');
                  if (option === 'B' && width >= 1280) held.querySelector('svg')?.remove();
                  if (option === 'B') {
                    const square = document.createElement('span');
                    square.setAttribute('data-proposal-compact', '');
                    square.className = button.className;
                    square.append(...button.childNodes);
                    button.className =
                      'relative col-start-1 row-start-1 inline-flex h-8 shrink-0 items-center justify-center rounded-md border-0 p-0';
                    button.append(square);
                  }
                  button.style.width = '100%';
                  button.style.justifySelf = 'stretch';
                }
                return measure(clone, option);
              } finally {
                clone.remove();
              }
            });
            return { width, current, historicalPreB, proposals };
          } finally {
            legacy.remove();
          }
        }, width),
      );
    }
    console.log(`A25_UI2_MEASUREMENTS ${JSON.stringify(measured)}`);
    await test.info().attach('a25-ui2-measured-options.json', {
      body: JSON.stringify(measured, null, 2),
      contentType: 'application/json',
    });
    expect(measured.map((m) => m.width)).toEqual([1024, 1280, 1410]);
    for (const { width, current, historicalPreB, proposals } of measured) {
      for (const sample of [current, historicalPreB, ...proposals]) {
        expect(sample.group.height, `${width}, ${sample.option}: one 32 px row`).toBe(32);
        expect(sample.rooms.map((room) => room.room.height)).toEqual([32, 32, 32, 32]);
        expect(sample.rooms.map((room) => room.compactButton.height)).toEqual([32, 32, 32, 32]);
        expect(sample.rooms.map((room) => room.paintedCompactHeight)).toEqual([32, 32, 32, 32]);
        expect(sample.overflow).toBe(false);
      }
      const b = proposals.find((option) => option.option === 'B');
      expect(current.rooms.map((room) => room.paintedCompactWidth)).toEqual([32, 32, 32, 32]);
      expect(current.rooms.map((room) => room.room.width)).toEqual(b?.rooms.map((room) => room.room.width));
      expect(current.paintedGaps).toEqual(b?.paintedGaps);
      expect(
        historicalPreB.rooms.map((room, i) => room.room.width - (current.rooms[i]?.room.width ?? 0)),
      ).toEqual(Array<number>(4).fill(width >= 1280 ? 21 : 0));
    }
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
                  // A lower third alone enables Clear all while every layer-clear remains compact.
                  if (mask === -2)
                    shown.layers.lowerThird = {
                      id: 'placeholder-compact-clears',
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
                    if (control.compact && (control.compact.width !== 32 || control.compact.height !== 32))
                      differences.push(`${state}: ${control.id} lost its exact 32 px compact painted frame`);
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
    test(`compact clear paint in forced colours: ${simple ? 'Simple' : 'Pro'}, ${look}`, async () => {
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
                if (control.compact) expect(control.compact).toMatchObject({ width: 32, height: 32 });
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
                const square = button?.querySelector('[data-compact-clear]');
                if (!button || !square) throw new Error('Missing compact clear target or painted frame');
                return {
                  layer: room.getAttribute('data-clear-room'),
                  paintedOuterEdges: borders(button).filter(
                    (edge) => edge.width > 0 && edge.style !== 'none' && edge.visibleColour,
                  ),
                  outerFill: visibleColour(getComputedStyle(button).backgroundColor),
                  outerFillColour: getComputedStyle(button).backgroundColor,
                  squareBorders: borders(square),
                };
              });
            });
            records.push({ width, forcedColors, paint });
            for (const frame of paint) {
              if (frame.paintedOuterEdges.length > 0 || frame.outerFill)
                paintDefects.push(`${width}, ${forcedColors}: ${JSON.stringify(frame)}`);
              expect(frame.squareBorders).toEqual(
                ['top', 'right', 'bottom', 'left'].map((side) => ({
                  side,
                  width: 1,
                  style: 'solid',
                  visibleColour: true,
                })),
              );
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
        await test.info().attach('compact-forced-colour-paint.json', {
          body: JSON.stringify({ records, paintDefects }, null, 2),
          contentType: 'application/json',
        });
        expect(
          paintDefects,
          'Only the centred 32 px frame is painted, including Windows contrast colours',
        ).toEqual([]);
      } finally {
        await app.close();
      }
    });

test('approved B: each held layer room saves exactly 21 px from 1280, with words and shortcuts intact', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    await sendState(app, win, fixture(15, 3), 1_000_000);
    for (const width of WIDTHS) {
      await win.setViewportSize({ width, height: 720 });
      const geometry = await win.locator('[data-zone="bar"]').evaluate((bar) => {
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
        `${width}: the old decorative icon and gap consume exactly 21 px per room from 1280`,
      ).toEqual(Array<number>(4).fill(width >= 1280 ? 21 : 0));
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
