import type { ElectronApplication, Locator, Page, TestInfo } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { expect } from '@playwright/test';
import { expectTopBarFold, topBar, topBarFaults } from '../../top-bar-and-tools/top-bar-fold';

/**
 * Messages' insides (operator/messages/MessagesSection.tsx) come lazily as it opens (perf2's 84bebbaa5): there once its list
 * stands and its templates have come, no "Loading the messages…" left (the lazy part's stand-in says that too).
 */
export async function messagesArrived(messages: Locator): Promise<void> {
  await expect(messages.getByRole('list')).toHaveCount(1);
  await expect(messages.getByText('Loading the messages…', { exact: true })).toHaveCount(0);
}

/**
 * Test-owned identities: never import the product registry to generate its expected result. Pro Mode's tools, in order:
 * ten. Picture in Picture is the top bar's alone (the owner, 11 Dec 2026 ~18:27: "remove picture in picture from right
 * side. only keep on top."; it replaced his earlier "Keep both for 28"), in Simple Mode too since alpha.31, so it is no
 * tool here.
 */
export const EXPECTED_LIVE_TOOLS = [
  { id: 'audio', name: 'Audio', help: 'audio', body: ['music-panel'] },
  { id: 'stage', name: 'Stage screen', help: 'stage', body: ['stage-preview'] },
  { id: 'messages', name: 'Messages', help: 'messages', body: [] },
  { id: 'chat', name: 'Chat', help: 'chat', body: ['chat-contents'] },
  { id: 'timers', name: 'Timers', help: 'timers', body: ['open-calendar'] },
  { id: 'lower-thirds', name: 'Lower Thirds', help: 'lowerthirds', body: ['lower-third-new'] },
  { id: 'video-inputs', name: 'Video inputs', help: 'videoinputs', body: ['add-video-input'] },
  { id: 'qr-code', name: 'QR code', help: 'qrcode', body: ['qr-code-open'] },
  { id: 'midi', name: 'MIDI controller', help: 'midi', body: ['open-midi'] },
  { id: 'osc', name: 'OSC control', help: 'osc', body: ['open-osc'] },
] as const;

export type ExpectedLiveTool = (typeof EXPECTED_LIVE_TOOLS)[number]['id'];

/** Where each Pro arrangement puts its one Tools toolbar (ArrangementLiveTools.tsx: the Header's, LIVE's, the rail's). */
const TOOLBAR_SLOT = { topbar: 'top', rail: 'rail', grid: 'live' } as const;

/**
 * Pro Mode's ten tools in one toolbar "Tools", in EXPECTED_LIVE_TOOLS order, one Tab stop in it (roving).
 *
 * alpha.29: Pro is arranged (Console by default, 68105b6ba), and the arrangement places the toolbar (the grid's
 * data-tool-placement, arrangement-grid.ts `tools`; ToolRail.tsx PlacedToolRail; 2d2aa5976, eb8aa9072, 4dd45994e):
 * 'topbar' as chips in the top bar's slot (Console's), 'rail' in the rail's slot, 'grid' at LIVE's top (CHANGES-29.md
 * Layout §4: "Top bar: A, D, E, G, H. Right rail: B, F. Grid above LIVE: C."; BUILD-SPEC.md §2's table); vertical on
 * a rail only, horizontal along a bar (ToolRail.tsx). The top bar folds its last tools into More (`tool-more`, its
 * menu `tool-more-menu`, each a menuitem with the same `tool-rail-<id>`) as it measures the room its live status needs,
 * never at a fixed width (the lead's rulings of 16 Dec 2026, in place of 0f80bde1a's 1280 px; top-bar-fold.ts,
 * tool-rail-layout.ts toolRailPartition folds in the top bar only; ./top-bar-fold.ts checks the fold as measured): the
 * ten are the toolbar's and then More's items, in order, and More's are the fewest the top bar's states need.
 */
export async function expectProToolInventory(page: Page): Promise<void> {
  const grid = page.getByTestId('arrangement-grid');
  await expect(grid).toBeVisible();
  const placement = await grid.getAttribute('data-tool-placement');
  if (placement !== 'topbar' && placement !== 'rail' && placement !== 'grid')
    throw new Error(`Pro Mode's tools have no known place: data-tool-placement=${String(placement)}`);
  const rail = page.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(rail).toBeVisible();
  await expect(rail.locator('..')).toHaveAttribute('data-tool-placement', placement);
  await expect(rail).toHaveAttribute('aria-orientation', placement === 'rail' ? 'vertical' : 'horizontal');
  expect(
    await rail.evaluate(
      (el) => el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
    ),
    `the tools where the arrangement places them (${placement})`,
  ).toBe(TOOLBAR_SLOT[placement]);
  const ids = (scope: Locator) =>
    scope
      .locator('[data-testid^="tool-rail-"]')
      .evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));
  // The fold as the top bar measures it (none outside the top bar), then the ten in order with exactly those in More.
  const folded = placement === 'topbar' ? await expectTopBarFold(page, 'Pro Mode’s tools') : [];
  await expect
    .poll(async () => {
      const inMore = await ids(page.getByTestId('tool-more-menu'));
      return { tools: [...(await ids(rail)), ...inMore], inMore };
    })
    .toEqual({
      tools: EXPECTED_LIVE_TOOLS.map((tool) => `tool-rail-${tool.id}`),
      inMore: folded.map((id) => `tool-rail-${id}`),
    });
  await expect(page.getByTestId('tool-more')).toHaveCount(folded.length > 0 ? 1 : 0);
  await expect(rail.locator('button[tabindex="0"]')).toHaveCount(1);
}

/** Select a real tool and require every original positive body, not just its rail button. */
export async function selectLiveTool(page: Page, id: ExpectedLiveTool): Promise<Page> {
  const tool = EXPECTED_LIVE_TOOLS.find((item) => item.id === id);
  if (!tool) throw new Error(`Unknown tool: ${id}`);
  const trigger = page.getByTestId(`tool-rail-${id}`);
  // alpha.29: the top bar folds its last tools into its More menu where it measures no room for them, each its own
  // `tool-rail-<id>` as a menuitem there (ToolRail.tsx; top-bar-fold.ts; the lead's rulings of 16 Dec 2026, in place of
  // 0f80bde1a's 1280 px). Such a tool is reached as the operator reaches it, More first, and only where the measured
  // rule folds it: in the top bar, the fewest folded (./top-bar-fold.ts). Every other trigger is a visible chip or rail
  // button, as before.
  if ((await trigger.getAttribute('role')) === 'menuitem') {
    await expect(page.getByTestId('tool-rail-scroll').locator('..')).toHaveAttribute(
      'data-tool-placement',
      'topbar',
    );
    expect(
      topBarFaults(await topBar(page)),
      `${id} folded into More only where the top bar measures no room for it`,
    ).toEqual([]);
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') {
      const more = page.getByTestId('tool-more');
      await expect(more).toBeVisible();
      // Opened unless the caller has already opened it (a second press would shut it).
      if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
      await expect(page.getByTestId('tool-more-menu')).toBeVisible();
      await expect(trigger).toBeVisible();
      await trigger.click();
    }
  } else {
    await expect(trigger).toBeVisible();
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  }
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const slot = page.getByTestId(`tool-slot-${id}`);
  await expect(slot).toBeVisible();
  await expect(slot.getByTestId(`group-${id}-toggle`)).toHaveAttribute('aria-expanded', 'true');
  const simple = (await page.getByTestId('simple-mode').count()) === 1;
  if (simple) await expect(page.getByTestId('simple-mode')).toBeVisible();
  await expect(page.locator('[data-tool-body]')).toHaveCount(1);
  await expect(page.locator('[data-tool-body]')).toHaveAttribute('data-tool-body', id);
  for (const target of tool.body) {
    if (simple && id === 'video-inputs' && target === 'add-video-input') continue;
    await expect(slot.getByTestId(target)).toBeVisible();
  }
  // Messages and Timers are on the side again (alpha.28, P11), as before alpha.27's windows: only New and Edit open one.
  if (id === 'messages') {
    const create = slot.getByRole('button', { name: 'New message', exact: true });
    if (simple) {
      await expect(create).toHaveCount(0);
      await expect(slot.getByText('Loading the messages…', { exact: true })).toHaveCount(0);
      const rows = slot.locator('[data-tool-body="messages"] > ul > li');
      if ((await rows.count()) > 0) await expect(rows.first()).toBeVisible();
      else await expect(slot.getByText('Messages are made in Pro Mode.', { exact: true })).toBeVisible();
    } else await expect(create).toBeVisible();
  }
  if (simple && id === 'video-inputs') {
    await expect(slot.getByTestId('add-video-input')).toHaveCount(0);
    await expect(
      slot.getByTestId('video-inputs-none').or(slot.getByTestId('input-on-audience')),
    ).toBeVisible();
  }
  await expect(page.locator('[data-tool-body]')).toHaveCount(1);
  await expect(page.locator('[data-tool-body]')).toHaveAttribute('data-tool-body', id);
  await expect(page.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);
  await expect
    .poll(() =>
      slot.evaluate(
        (root) =>
          root
            .getAnimations({ subtree: true })
            .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).length,
      ),
    )
    .toBe(0);
  return page;
}

/** Every assertion belongs inside this callback, so no all-open check can silently measure only the last tool. */
export async function visitEachLiveTool(
  page: Page,
  check: (tool: (typeof EXPECTED_LIVE_TOOLS)[number], toolPage: Page) => Promise<void>,
): Promise<void> {
  await expectProToolInventory(page);
  for (const tool of EXPECTED_LIVE_TOOLS) {
    const toolPage = await selectLiveTool(page, tool.id);
    await check(tool, toolPage);
  }
}

export interface RailComponentSample {
  modal: boolean;
  activeId: string;
  keyTraps: number;
  topTraps: number;
  bodies: string[];
}

export type RailComponentGlobals = typeof globalThis & {
  railComponents: {
    request(id: ExpectedLiveTool): string;
    samples(): RailComponentSample[];
    selected(): string | null;
    bodyMounts(): { mounted: string[]; unmounted: string[] };
    captureBaseline(): string[];
    listeners(boot?: boolean): {
      addedKeys: number;
      missingKeys: number;
      addedFocus: number;
      missingFocus: number;
    };
    unmount(): void;
  };
};

/**
 * A separate hidden native window mounts the actual React components and real Dialog/Menu portals.
 * This is component lifecycle evidence, never a claim that App/Panel/Help wiring or show outputs are finished.
 * No hook is injected into the production operator window and no extra library is installed.
 */
export async function launchRailComponents(info: TestInfo): Promise<{
  app: ElectronApplication;
  win: Page;
}> {
  const { build } = await import('vite');
  const { launchApp, operatorPage, operatorReady } = await import('../helpers');
  // Built inside the app's own folder, where its React is found, wherever this run keeps its results.
  mkdirSync('test-results', { recursive: true });
  const folder = mkdtempSync(resolve('test-results', `rail-components-${String(info.workerIndex)}-`));
  const source = resolve('src/renderer/src');
  const appHtml = resolve('out/renderer/index.html');
  const css = /href=["']([^"']+\.css)["']/u.exec(readFileSync(appHtml, 'utf8'))?.[1];
  if (!css) throw new Error('The real application stylesheet is required by the component fixture');
  const stylesheet = resolve(dirname(appHtml), css);
  const entry = `
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog, dialogModalBoundary } from ${JSON.stringify(join(source, 'ui/dialogs/Dialog.tsx'))};
import { MenuButton } from ${JSON.stringify(join(source, 'ui/dialogs/Menu.tsx'))};
import { Plus } from ${JSON.stringify(join(source, 'ui/drawing/icons.ts'))};
import { installFocusKeeper } from ${JSON.stringify(join(source, 'ui/dialogs/focus-keeper.ts'))};
import { Panel, PanelGroup, LIVE_SECTION } from ${JSON.stringify(join(source, 'ui/panels/Panel.tsx'))};
import { ToolDock } from ${JSON.stringify(join(source, 'operator/tools/ToolDock.tsx'))};
import { createToolDockStore } from ${JSON.stringify(join(source, 'operator/tools/tool-dock-store.ts'))};
import { initialToolDockState } from ${JSON.stringify(join(source, 'operator/tools/tool-dock-state.ts'))};
import { LiveColumn } from ${JSON.stringify(join(source, 'operator/live/LiveColumn.tsx'))};
import ${JSON.stringify(stylesheet)};

document.body.className = 'operator';
// Focus/portal lifecycle is tested independently of GPU or motion timing; those production proofs remain separate.
document.documentElement.dataset.interfaceMotion = 'off';
const keyListeners = new Set();
const focusListeners = new Set();
const captured = (options) => options === true || (typeof options === 'object' && options?.capture === true);
const add = document.addEventListener.bind(document);
const remove = document.removeEventListener.bind(document);
document.addEventListener = (type, listener, options) => {
  if (captured(options) && type === 'keydown') keyListeners.add(listener);
  if (captured(options) && type === 'focusin') focusListeners.add(listener);
  return add(type, listener, options);
};
document.removeEventListener = (type, listener, options) => {
  if (captured(options) && type === 'keydown') keyListeners.delete(listener);
  if (captured(options) && type === 'focusin') focusListeners.delete(listener);
  return remove(type, listener, options);
};
installFocusKeeper();
const bootKeys = new Set(keyListeners);
const bootFocus = new Set(focusListeners);
let baselineKeys = null;
let baselineFocus = null;
let baseKeys = keyListeners.size;
let baseFocus = focusListeners.size;
const difference = (a, b) => [...a].filter((listener) => !b.has(listener)).length;
const listeners = (boot = false) => {
  const keys = boot ? bootKeys : baselineKeys;
  const focus = boot ? bootFocus : baselineFocus;
  if (!keys || !focus) throw new Error('Listener baseline not captured');
  return {
    addedKeys: difference(keyListeners, keys), missingKeys: difference(keys, keyListeners),
    addedFocus: difference(focusListeners, focus), missingFocus: difference(focus, focusListeners),
  };
};
const samples = [];
const mounted = [];
const unmounted = [];
const controller = createToolDockStore(initialToolDockState('simple', ['chat', 'timers']));
// Subscribe before the dock so this observation sees normal focus restoration, before queued navigation runs.
dialogModalBoundary.afterModalFocusReturn(() => {
  if (samples.length >= 100) throw new Error('Fixture callback bound exceeded');
  samples.push({
    modal: dialogModalBoundary.hasModal(),
    activeId: document.activeElement?.id ?? '',
    keyTraps: keyListeners.size - baseKeys,
    topTraps: focusListeners.size - baseFocus,
    bodies: [...document.querySelectorAll('[data-component-body]')].map((node) => node.dataset.componentBody),
  });
});
function Body({ id }) {
  useEffect(() => { mounted.push(id); return () => { unmounted.push(id); }; }, [id]);
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  const [top, setTop] = useState(false);
  return <div data-component-body={id}>
    <input aria-label={'Placeholder draft ' + id} id={'draft-' + id}/>
    <button id={'open-' + id} onClick={() => { setTop(false); setOuter(true); }}>Open placeholder dialog</button>
    <button id={'top-' + id} onClick={() => { setTop(true); setOuter(true); }}>Open on-top placeholder dialog</button>
    <MenuButton icon={Plus} label={'Placeholder menu ' + id} entries={[
      { label: 'Placeholder choice', onSelect: () => undefined },
    ]}/>
    {outer && <Dialog title="Placeholder outer" onClose={() => setOuter(false)} onTop={top} testId="component-outer">
      <input data-autofocus id={'outer-field-' + id} aria-label="Placeholder outer field"/>
      <button id={'nested-' + id} onClick={() => setInner(true)}>Open nested placeholder</button>
      <button id={'under-close-' + id} onClick={() => setInner(false)}>Close underlying placeholder</button>
    </Dialog>}
    {inner && <Dialog title="Placeholder inner" onClose={() => setInner(false)} testId="component-inner">
      <input data-autofocus id={'inner-field-' + id} aria-label="Placeholder inner field"/>
    </Dialog>}
  </div>;
}
function Root({ id }) {
  return id === 'audio'
    ? <PanelGroup title={'Placeholder root ' + id} remember={id} data-component-root={id}><Body id={id}/></PanelGroup>
    : <Panel title={'Placeholder root ' + id} remember={id} {...LIVE_SECTION} data-component-root={id}><Body id={id}/></Panel>;
}
function Fixture() {
  return <div style={{ height: '100vh', display: 'flex', width: 380 }}>
    <LiveColumn still={<div style={{ height: 80 }}>Placeholder LIVE</div>}
      rest={<ToolDock controller={controller} modalBoundary={dialogModalBoundary}
        renderTool={(id) => <Root id={id}/>}/>}/>
  </div>;
}
Object.assign(window, { railComponents: {
  request: (id) => controller.request(id, 'external'),
  samples: () => [...samples],
  selected: () => { const state = controller.getSnapshot().state; return state.selected[state.mode]; },
  bodyMounts: () => ({ mounted: [...mounted], unmounted: [...unmounted] }),
  captureBaseline: () => {
    if (baselineKeys || dialogModalBoundary.hasModal()) throw new Error('Baseline must precede any dialog');
    baselineKeys = new Set(keyListeners);
    baselineFocus = new Set(focusListeners);
    baseKeys = keyListeners.size;
    baseFocus = focusListeners.size;
    return [...keyListeners].map((listener) => listener.name).sort();
  },
  listeners,
  unmount: () => root.unmount(),
}});
const root = createRoot(document.getElementById('root'));
root.render(<Fixture/>);
`;
  writeFileSync(join(folder, 'entry.tsx'), entry);
  writeFileSync(
    join(folder, 'index.html'),
    '<!doctype html><html><body><div id="root"></div><script type="module" src="./entry.tsx"></script></body></html>',
  );
  await build({
    configFile: false,
    root: folder,
    base: './',
    publicDir: false,
    logLevel: 'silent',
    resolve: { dedupe: ['react', 'react-dom', 'lucide-react', 'zustand'] },
    esbuild: { jsx: 'automatic' },
    build: {
      outDir: join(folder, 'bundle'),
      emptyOutDir: false,
      minify: false,
      rollupOptions: { input: join(folder, 'index.html') },
    },
  });
  const { app } = await launchApp();
  try {
    await operatorReady(await operatorPage(app));
    await app.evaluate(
      async ({ BrowserWindow }, file) => {
        const window = new BrowserWindow({
          show: false,
          width: 1024,
          height: 640,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
          },
        });
        await window.loadFile(file);
      },
      join(folder, 'bundle', 'index.html'),
    );
    // Its own page by its address: Drashti opens hidden windows of its own once the operator window has drawn (alpha.31).
    const own = () => app.windows().find((page) => page.url().includes(`/${basename(folder)}/`));
    await expect.poll(() => own() !== undefined).toBe(true);
    const win = own();
    if (!win) throw new Error('The component page has no window');
    await expect(win.getByTestId('tool-dock')).toBeVisible();
    await expect(win.locator('[data-component-body="audio"]')).toHaveCount(1);
    // Capture persistent input/pointer listeners only after React's first effects have mounted.
    await expect
      .poll(() =>
        win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.bodyMounts().mounted),
      )
      .toEqual(['audio']);
    console.log(
      'RAIL_COMPONENT_BASELINE',
      await win.evaluate(() => (globalThis as RailComponentGlobals).railComponents.captureBaseline()),
    );
    return { app, win };
  } catch (error) {
    await app.close();
    throw error;
  }
}
