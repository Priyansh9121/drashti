import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { z } from 'zod';
import { letInBeforeStart } from './access';
import type { AccessStandIn } from '../access-standin';
import { chooseMenuItem, importAndGetIds, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { settled } from './a11y';
import { cutOff, sizeOperatorWindow } from './window-size';
import { expectArrangementBottom, expectSimpleBottomHelp, exerciseArrangementBottom } from './ui29-bottom';
import { expectArrangedListHead, expectArrangedWallpaperToggle } from './ui29-left';
import {
  QA_ARRANGEMENTS,
  QA_BASELINE,
  QA_FLOW_MEMORY,
  QA_SLOTS,
  coverageFaults,
  positionFaults,
  type QaArrangement,
  type QaBox,
  type QaCell,
  type QaColour,
  type QaCoverage,
  type QaMode,
  type QaParityRow,
} from './ui29-arrangement-contract';
import baseline from './ui29-parity-baseline.json';
import {
  QA_NATIVE_MENUS,
  nativeMenuFaults,
  flattenNativeMenu,
  type QaNativeMenuNode,
} from './ui29-native-menu-parity';
import type { MenuItem } from 'electron';

const sha = z.string().regex(/^[0-9a-f]{40}$/u);
const hash = z.string().regex(/^[0-9a-f]{64}$/u);
const handoffSchema = z
  .object({
    version: z.literal(1),
    candidate: sha,
    catalogues: z
      .array(
        z
          .object({
            arrangement: z.enum(QA_ARRANGEMENTS.map((a) => a.id)),
            file: z.string().min(1),
            sha256: hash,
            checkerReceipt: z
              .object({ file: z.string().min(1), sha256: hash, fullRulesPassed: z.literal(true) })
              .strict(),
          })
          .strict(),
      )
      .length(8),
    recipesFile: z.string().min(1),
  })
  .strict();
const sampleSchema = z.looseObject({
  arrangement: z.enum(QA_ARRANGEMENTS.map((a) => a.id)),
  id: z.string().min(1),
  name: z.string().min(1),
  base: z.enum(['dark', 'light']),
  tokens: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/iu)),
});
const selector = z.string().min(1);
const stepSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('click'), selector }),
  z.object({ action: z.literal('press'), selector, key: z.string().min(1) }),
  z.object({ action: z.literal('fill'), selector, value: z.string() }),
  z.object({ action: z.literal('visible'), selector }),
  z.object({ action: z.literal('count'), selector, count: z.number().int().nonnegative() }),
  z.object({ action: z.literal('text'), selector, text: z.string() }),
  z.object({ action: z.literal('attribute'), selector, name: z.string(), value: z.string() }),
  z.object({ action: z.literal('menu'), id: z.string().min(1) }),
  z.object({
    action: z.literal('menu-state'),
    id: z.string().min(1),
    visible: z.boolean(),
    enabled: z.boolean(),
  }),
]);
const recipeSchema = z
  .object({
    id: z.string().min(1),
    mode: z.enum(['pro', 'simple']),
    rows: z.array(z.string().regex(/^P\d{4}$/u)).min(1),
    steps: z.array(stepSchema).min(1),
  })
  .strict();
export interface QaSample {
  arrangement: QaArrangement;
  id: string;
  name: string;
  base: 'dark' | 'light';
  tokens: Record<string, string>;
}
export interface QaRun {
  candidate: string;
  samples: QaSample[];
  rows: QaParityRow[];
  recipes: z.infer<typeof recipeSchema>[];
}
const fileHash = (value: Buffer) => createHash('sha256').update(value).digest('hex');
const json = (value: Buffer): unknown => JSON.parse(value.toString('utf8')) as unknown;

/** These pins come from the actual integration/checker handoff; no synthetic or borrowed catalogue is installed. */
export function readQaRun(): QaRun {
  const file = process.env['UI29_QA_HANDOFF'];
  assert(file, 'UI29_QA_HANDOFF must name the actual integration tip and its eight own checked catalogues');
  const root = dirname(resolve(file));
  const handoff = handoffSchema.parse(json(readFileSync(file)));
  execFileSync('git', ['merge-base', '--is-ancestor', handoff.candidate, 'HEAD'], {
    cwd: process.cwd(),
    stdio: 'pipe',
  });
  assert.equal(baseline.baseline, QA_BASELINE);
  // alpha.28's 3,504, less the five of the two phone controls taken out in alpha.31 (ui29-qa-run.md).
  assert.equal(baseline.rows.length, 3499);
  assert.equal(new Set(baseline.rows.map((r) => r.id)).size, 3499);
  assert.equal(
    new Set(handoff.catalogues.map((c) => c.arrangement)).size,
    8,
    'all eight own catalogues required',
  );
  const samples: QaSample[] = [];
  for (const source of handoff.catalogues) {
    const bytes = readFileSync(resolve(root, source.file));
    assert.equal(fileHash(bytes), source.sha256, 'catalogue bytes changed');
    const receipt = readFileSync(resolve(root, source.checkerReceipt.file));
    assert.equal(fileHash(receipt), source.checkerReceipt.sha256, 'sole-checker receipt bytes changed');
    const data = z
      .looseObject({ arrangement: z.literal(source.arrangement), combinations: z.array(sampleSchema) })
      .parse(json(bytes));
    for (const colour of [
      { id: 'black', name: 'Black', base: 'dark' },
      { id: 'white', name: 'White', base: 'light' },
    ] as const) {
      const entries = data.combinations.filter((e) => e.id === colour.id);
      assert.equal(entries.length, 1, `${source.arrangement}: exactly one ${colour.name}`);
      const entry = entries[0];
      assert(entry);
      assert.equal(entry.name, colour.name);
      assert.equal(entry.base, colour.base);
      assert.equal(entry.arrangement, source.arrangement, 'no borrowed entry');
      assert(
        Object.keys(entry.tokens).some((key) => key.startsWith('--zone-')),
        'real zone tokens required',
      );
      samples.push({ ...entry, arrangement: source.arrangement });
    }
  }
  const recipes = z.array(recipeSchema).parse(json(readFileSync(resolve(root, handoff.recipesFile))));
  return { candidate: handoff.candidate, samples, rows: baseline.rows, recipes };
}
export const qaGrid = (win: Page) => win.getByTestId('arrangement-grid');
export const qaSlot = (win: Page, slot: (typeof QA_SLOTS)[number]) =>
  qaGrid(win).locator(`[data-arrangement-slot="${slot}"]`);
export const engineSnapshot = (win: Page) =>
  win.evaluate(async () => {
    const { rev, session, state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return { rev, session, state };
  });
export async function setMode(win: Page, mode: QaMode) {
  expect(await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode)).toMatchObject({
    ok: true,
  });
  await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
}

const accessLists = new Set<AccessStandIn>();
const liveApps = new Set<ElectronApplication>();
const launches = new WeakMap<TestInfo, number>();
/** Unlike the general fixture, this launcher never sweeps/deletes a previous test's profile. */
export async function launchQaApp(
  info: TestInfo,
  userData = mkdtempSync(join(tmpdir(), 'ui29-qa-')),
  options: { appearance?: string; seedPlaceholders?: boolean; classicScrollbars?: boolean } = {},
) {
  if (options.classicScrollbars && process.platform !== 'darwin')
    throw new Error(
      'The allocated native classic11px AppKit proof requires this Mac; no CSS scrollbar substitute',
    );
  const access = await letInBeforeStart(userData);
  accessLists.add(access.standIn);
  const launch = (launches.get(info) ?? 0) + 1;
  launches.set(info, launch);
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  const app = await electron.launch({
    // Process-local AppKit request only; the measured gutter must still prove11px. System preferences stay unchanged.
    args: [
      process.env['DRASHTI_E2E_APP_DIR'] ?? '.',
      ...(options.classicScrollbars ? ['-AppleShowScrollBars', 'Always'] : []),
    ],
    env: {
      ...env,
      ...access.env,
      DRASHTI_USER_DATA_DIR: userData,
      DRASHTI_NO_QUIT_CONFIRM: '1',
      DRASHTI_ROLE: 'main',
      DRASHTI_TEST_NO_WIZARD: '1',
      DRASHTI_TEST_QUIET: '1',
      DRASHTI_TEST_KEEP_SCREENS: '0',
      DRASHTI_TEST_AUTO_SCREENS: '0',
      DRASHTI_TEST_SEED_PLACEHOLDERS: options.seedPlaceholders === false ? '' : '1',
      DRASHTI_TEST_STAGE_AT_START: 'on',
      DRASHTI_TEST_MOTION_AT_START: 'calm',
      DRASHTI_TEST_PUT_BACK: 'held',
      DRASHTI_TEST_LOG_COPY: info.outputPath(`app-${launch}.log`),
      DRASHTI_TEST_APPEARANCE: options.appearance ?? '',
    },
  });
  liveApps.add(app);
  const close = app.close.bind(app);
  app.close = async () => {
    try {
      await close();
      const child = app.process();
      expect(child.signalCode, 'application quit signal').toBeNull();
      expect(child.exitCode, 'application quit code').toBe(0);
    } finally {
      liveApps.delete(app);
    }
  };
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    return { app, win, userData };
  } catch (error) {
    await app.close();
    throw error;
  }
}
test.afterAll(async () => {
  for (const app of liveApps) await app.close();
  await Promise.allSettled([...accessLists].map((a) => a.close()));
});
test.afterEach(async ({ browserName: _browserName }, info) => {
  if (info.status === info.expectedStatus) return;
  if (process.platform === 'darwin') {
    try {
      const position = execFileSync(
        '/usr/bin/osascript',
        [
          '-l',
          'JavaScript',
          '-e',
          "ObjC.import('AppKit'); var p=$.NSEvent.mouseLocation; JSON.stringify({x:p.x,y:p.y})",
        ],
        { encoding: 'utf8' },
      );
      await info.attach('mouse-location.txt', { body: position, contentType: 'text/plain' });
    } catch (error) {
      console.log('MOUSE_LOCATION_UNAVAILABLE', String(error));
    }
  }
});

export async function chooseQaSample(
  app: ElectronApplication,
  win: Page,
  run: QaRun,
  arrangement: QaArrangement,
  colour: QaColour,
) {
  await setMode(win, 'pro');
  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  await expect(dialog).toBeVisible();
  const choice = dialog.getByTestId(`arrangement-choice-${arrangement}`);
  await choice.click();
  await expect(choice).toHaveAttribute('aria-checked', 'true');
  const matches = run.samples.filter((s) => s.arrangement === arrangement && s.id === colour.id);
  expect(matches).toHaveLength(1);
  const sample = matches[0];
  assert(sample);
  const card = dialog.locator(`[data-testid="appearance-choice"][data-choice="${sample.id}"]`);
  await card.click();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(qaGrid(win)).toHaveAttribute('data-arrangement', arrangement);
  await expect(win.locator('html')).toHaveAttribute('data-base', colour.base);
  expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.view())).choice).toBe(
    sample.id,
  );
  await expect
    .poll(
      () =>
        win.evaluate((tokens) => {
          const css = getComputedStyle(document.documentElement);
          return Object.entries(tokens).filter(
            ([role, value]) => css.getPropertyValue(role).trim().toLowerCase() !== value.toLowerCase(),
          );
        }, sample.tokens),
      { message: 'all selected own-catalogue tokens actually applied' },
    )
    .toEqual([]);
  await settled(win);
}
export async function setQaDensity(win: Page, density: 'saral' | 'ek' | 'rekha') {
  expect(
    await win.evaluate((d) => (globalThis as PageGlobals).drashti.appearance.setLayout(d), density),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-layout', density);
}
export const sizeQaWindow = sizeOperatorWindow;
export async function boxOf(part: Locator): Promise<QaBox> {
  const box = await part.boundingBox();
  assert(box, `required visible geometry: ${part.toString()}`);
  return box;
}
export async function expectWhole(part: Locator, what: string) {
  await expect(part, what).toBeVisible();
  const cut = await cutOff(part);
  expect(cut.width, `${what}: horizontal clipping`).toBeLessThanOrEqual(0.5);
  expect(cut.height, `${what}: vertical clipping`).toBeLessThanOrEqual(0.5);
}
export async function seedLive(win: Page) {
  const id = await win.evaluate(
    async () =>
      (await (globalThis as PageGlobals).drashti.library.listPresentations()).find(
        (p) => p.name === 'Language test slides',
      )?.id,
  );
  assert(id, 'existing text-only seed required');
  expect(
    await win.evaluate(
      (p) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: p,
          slideIndex: 0,
        }),
      id,
    ),
  ).toMatchObject({ ok: true });
  await expect
    .poll(async () => (await engineSnapshot(win)).state.live)
    .toMatchObject({ presentationId: id, slideIndex: 0 });
  return id;
}
export async function expectProGeometry(win: Page, cell: QaCell) {
  await expect(qaGrid(win)).toHaveAttribute(
    'data-tool-placement',
    QA_ARRANGEMENTS.find((a) => a.id === cell.arrangement)?.tools ?? '',
  );
  for (const slot of QA_SLOTS) {
    await expect(qaSlot(win, slot)).toHaveCount(1);
    if (slot !== 'rail') await expectWhole(qaSlot(win, slot), slot);
  }
  const rail = QA_ARRANGEMENTS.find((a) => a.id === cell.arrangement)?.tools === 'rail';
  if (rail) await expect(qaSlot(win, 'rail')).toBeVisible();
  else await expect(qaSlot(win, 'rail')).toBeHidden();
  await expectArrangementBottom(win);
  await expectArrangedListHead(win);
  const live = qaSlot(win, 'live'),
    bar = win.getByTestId('layer-bar'),
    desk = win.getByTestId('sound-desk');
  for (const part of [
    desk.getByTestId('sound-level-audio-slider'),
    desk.getByTestId('sound-level-video-slider'),
    desk.getByTestId('sound-mute-audio'),
    desk.getByTestId('sound-mute-video'),
    desk.getByTestId('sound-status').or(desk.getByTestId('sound-warning')),
  ])
    await expectWhole(part, 'fixed Sound control');
  const output = desk.getByTestId('sound-desk-output');
  const sound = output.getByTestId('sound-status').or(output.getByTestId('sound-warning'));
  await expect(sound).toHaveCount(1);
  const [soundBox, deskBox] = await Promise.all([boxOf(sound), boxOf(desk)]);
  expect(soundBox.x + soundBox.width).toBe(deskBox.x + deskBox.width - 4);
  expect(soundBox.y + soundBox.height).toBeLessThanOrEqual(deskBox.y + 68 + 3);
  for (const id of [
    'sound-desk-fade',
    'sound-desk-stop',
    'sound-desk-volume',
    'sound-desk-meter',
    'sound-desk-readout',
    'sound-desk-effects',
  ])
    await expect(desk.getByTestId(id)).toHaveCount(0);
  await expect(desk.locator('.sound-desk__actions')).toHaveCount(0);
  expect(
    positionFaults(cell.arrangement, cell, {
      bar: await boxOf(bar),
      clearAll: await boxOf(bar.locator('[data-bar-room="clear-all"]')),
      wallpaper: await boxOf(qaSlot(win, 'wallpaper')),
      list: await boxOf(qaSlot(win, 'left')),
      middle: await boxOf(qaSlot(win, 'middle')),
      live: await boxOf(live),
      desk: await boxOf(desk),
      preview: await boxOf(live.getByTestId('live-preview')),
      back: await boxOf(live.getByTestId('show-back')),
      next: await boxOf(live.getByTestId('show-next')),
      oops: await boxOf(live.getByTestId('show-oops')),
    }),
  ).toEqual([]);
  await expect(win.getByRole('region', { name: 'Status', exact: true })).toHaveCount(0);
}
/** The nine photo omissions keep real entry points, original names and the binding order. */
export async function exerciseHeader(win: Page, app: ElectronApplication, cell: QaCell): Promise<QaCoverage> {
  const top = qaSlot(win, 'top'),
    header = top.getByTestId('app-header'),
    group = header.locator('[data-top-group]');
  expect((await boxOf(header)).height).toBe(54);
  const stream = group.getByTestId('open-stream'),
    phones = group.getByTestId('open-network'),
    screens = group.getByTestId('screens-summary'),
    switches = group.getByTestId('screen-switches'),
    simple = group.getByTestId('simple-mode-switch');
  for (const [part, name] of [
    [stream, 'Stream'],
    [phones, 'Phones'],
    [simple, 'Simple Mode'],
  ] as const) {
    await expectWhole(part, name);
    await expect(part).toHaveAccessibleName(name);
    const b = await boxOf(part);
    expect(b.width).toBeGreaterThanOrEqual(24);
    expect(b.height).toBeGreaterThanOrEqual(24);
  }
  const order = await group
    .locator('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('data-testid')));
  expect(order[0]).toBe('open-stream');
  expect(order.indexOf('open-network')).toBeGreaterThan(order.indexOf('open-stream'));
  expect((await boxOf(switches)).x).toBeGreaterThanOrEqual((await boxOf(screens)).x);
  for (const which of ['audience', 'stage']) {
    const control = switches.getByTestId(`switch-${which}`);
    await expectWhole(control, which);
    await expect(control).toHaveAttribute('role', 'switch');
    await expect(control).toHaveAccessibleName(new RegExp(which, 'iu'));
  }
  const pip = header.getByTestId('open-pip');
  await expect(win.getByTestId('open-pip')).toHaveCount(1);
  await expectWhole(pip, 'native PiP');
  const railOrGrid =
    cell.arrangement === 'night' || cell.arrangement === 'studio' || cell.arrangement === 'daylight';
  expect(await pip.evaluate((node) => node.closest('[data-top-group]') !== null)).toBe(railOrGrid);
  if (railOrGrid) expect((await boxOf(pip)).x).toBeLessThan((await boxOf(screens)).x);
  await expect(win.getByTestId('tool-rail-picture-in-picture')).toHaveCount(0);
  const date = header.getByTestId('today-calendar'),
    states = header.getByTestId('header-states');
  await expectWhole(date, 'Calendar date');
  expect((await boxOf(states)).x).toBeGreaterThanOrEqual((await boxOf(date)).x + (await boxOf(date)).width);
  if (cell.width < 1100) expect((await boxOf(date)).width).toBe(24);
  await expect(qaSlot(win, 'left').getByTestId('today-calendar')).toHaveCount(0);
  for (const [trigger, title] of [
    [stream, 'Stream'],
    [phones, 'Phones and tablets'],
    [date, 'Calendar'],
  ] as const) {
    await trigger.press('Enter');
    const dialog = win.getByRole('dialog', { name: title, exact: true });
    await expect(dialog).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  await pip.press('Enter');
  await expect.poll(() => app.windows().filter((p) => p.url().includes('pip.html')).length).toBe(1);
  const pipWindow = app.windows().find((p) => p.url().includes('pip.html'));
  assert(pipWindow);
  await expect(pipWindow.getByRole('main', { name: 'Picture in Picture window', exact: true })).toBeVisible();
  await pipWindow.close();
  await simple.press('Enter');
  await simple.press('Enter');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  const back = win.getByTestId('simple-leave');
  await back.press('Enter');
  await back.press('Enter');
  await expect(win.getByTestId('simple-mode')).toHaveCount(0);
  return {
    journey: 'binding Header placement plus native/keyboard actions and mode return',
    mode: 'pro',
    rows: ['P1730', 'P1732', 'P1733', 'P1734', 'P1735', 'P1736', 'P1966', 'P1967', 'P2047'],
    assertions: 1,
  };
}
export async function expectSimpleGeometry(win: Page) {
  const simple = win.getByTestId('simple-mode');
  await expect(simple).toBeVisible();
  await expect(qaGrid(win)).toHaveCount(0);
  await expectSimpleBottomHelp(win);
  for (const id of [
    'simple-clear-slide',
    'simple-clear-background',
    'simple-clear-audio',
    'simple-wallpaper',
    'simple-blackout',
    'show-next',
    'show-back',
    'show-oops',
  ])
    await expectWhole(simple.getByTestId(id), `legacy Simple ${id}`);
  await expect(simple.getByTestId('bar-lower-thirds')).toHaveCount(0);
  await expect(simple.locator('[data-clear-room="messages"]')).toHaveCount(0);
  expect(await win.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
}

/** Inspect the real native menu after the UI mode settles; no copied Menu constructor or fake callbacks. */
export async function expectNativeMenuParity(app: ElectronApplication, mode: QaMode): Promise<QaCoverage> {
  const entries = QA_NATIVE_MENUS.filter((e) => e.platform === undefined || e.platform === process.platform);
  const tree = await app.evaluate(({ Menu }) => {
    const walk = (items: MenuItem[]): QaNativeMenuNode[] =>
      items.map((item) => ({
        id: item.id,
        label: item.label,
        visible: item.visible,
        enabled: item.enabled,
        ...(item.submenu ? { children: walk(item.submenu.items) } : {}),
      }));
    return walk(Menu.getApplicationMenu()?.items ?? []);
  });
  const actual = flattenNativeMenu(tree);
  expect(
    nativeMenuFaults(entries, actual, mode),
    'native menu entry reachability and original Pro/Simple guards',
  ).toEqual([]);
  return {
    journey: 'real native application menu, all seven original Tools entries and mode guards',
    mode,
    rows: [...new Set(entries.map((e) => e.row))],
    assertions: 1,
  };
}
/** Additional per-row recipes are reviewed entry-point/action mappings, executed here, never just accepted as PASS. */
export async function runParityRecipes(
  win: Page,
  app: ElectronApplication,
  run: QaRun,
  mode: QaMode,
): Promise<QaCoverage[]> {
  const observations: QaCoverage[] = [];
  for (const recipe of run.recipes.filter((r) => r.mode === mode)) {
    let assertions = 0;
    await test.step(`${recipe.id}: ${recipe.rows.join(', ')}`, async () => {
      for (const step of recipe.steps) {
        if (step.action === 'menu') {
          await chooseMenuItem(app, step.id);
          continue;
        }
        if (step.action === 'menu-state') {
          const actual = await app.evaluate(({ Menu }, id) => {
            const item = Menu.getApplicationMenu()?.getMenuItemById(id);
            return item ? { visible: item.visible, enabled: item.enabled } : null;
          }, step.id);
          expect(actual).toEqual({ visible: step.visible, enabled: step.enabled });
          assertions++;
          continue;
        }
        const part = win.locator(step.selector);
        switch (step.action) {
          case 'click':
            await part.click();
            break;
          case 'press':
            await part.press(step.key);
            break;
          case 'fill':
            await part.fill(step.value);
            break;
          case 'visible':
            await expectWhole(part, recipe.id);
            assertions++;
            break;
          case 'count':
            await expect(part).toHaveCount(step.count);
            assertions++;
            break;
          case 'text':
            await expect(part).toContainText(step.text);
            assertions++;
            break;
          case 'attribute':
            await expect(part).toHaveAttribute(step.name, step.value);
            assertions++;
            break;
        }
      }
    });
    observations.push({ journey: recipe.id, rows: recipe.rows, mode, assertions });
  }
  return observations;
}
export async function requireAllParityRows(run: QaRun, coverage: QaCoverage[], mode: QaMode, info: TestInfo) {
  const faults = coverageFaults(run.rows, coverage, mode);
  await info.attach('parity-row-evidence.json', {
    body: JSON.stringify(
      { candidate: run.candidate, baseline: QA_BASELINE, mode, coverage, uncovered: faults },
      null,
      2,
    ),
    contentType: 'application/json',
  });
  expect(
    faults.length,
    `All3499 indexed features require actual mode-appropriate journeys. First findings: ${faults.slice(0, 15).join('; ')}`,
  ).toBe(0);
}
export async function expectFlowMemory(win: Page, open: boolean) {
  expect(await win.evaluate((key) => localStorage.getItem(key), QA_FLOW_MEMORY)).toBe(String(open));
}
export { expectArrangedWallpaperToggle, exerciseArrangementBottom, importAndGetIds };
