import type { ElectronApplication, Locator, Page, TestInfo } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from '@playwright/test';
import { expectTopBarFold, topBar, topBarFaults } from './top-bar-fold';

/**
 * Messages' insides (operator/MessagesSection.tsx) come lazily as it opens (perf2's 84bebbaa5): there once its list
 * stands and its templates have come, no "Loading the messages…" left (the lazy part's stand-in says that too).
 */
export async function messagesArrived(messages: Locator): Promise<void> {
  await expect(messages.getByRole('list')).toHaveCount(1);
  await expect(messages.getByText('Loading the messages…', { exact: true })).toHaveCount(0);
}

/**
 * Test-owned identities: never import the product registry to generate its expected result. Pro Mode's tools, in order:
 * ten. Picture in Picture is the top bar's alone in Pro Mode (the owner, 11 Dec 2026 ~18:27: "remove picture in picture
 * from right side. only keep on top."; it replaced his earlier "Keep both for 28"), so it is no Pro tool here.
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

/** Simple Mode's chosen Picture in Picture keeps its section among Simple's tools (Edit › Simple Mode Features…). */
export const SIMPLE_ONLY_LIVE_TOOLS = [
  {
    id: 'picture-in-picture',
    name: 'Picture in Picture',
    help: 'pip',
    body: ['pip-open', 'pip-section-preview'],
  },
] as const;

export type ExpectedLiveTool =
  (typeof EXPECTED_LIVE_TOOLS)[number]['id'] | (typeof SIMPLE_ONLY_LIVE_TOOLS)[number]['id'];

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
  const tool = [...EXPECTED_LIVE_TOOLS, ...SIMPLE_ONLY_LIVE_TOOLS].find((item) => item.id === id);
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
  const { launchApp, operatorPage, operatorReady } = await import('./helpers');
  const folder = info.outputPath('rail-components');
  mkdirSync(folder, { recursive: true });
  const source = resolve('src/renderer/src');
  const appHtml = resolve('out/renderer/index.html');
  const css = /href=["']([^"']+\.css)["']/u.exec(readFileSync(appHtml, 'utf8'))?.[1];
  if (!css) throw new Error('The real application stylesheet is required by the component fixture');
  const stylesheet = resolve(dirname(appHtml), css);
  const entry = `
import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog, dialogModalBoundary } from ${JSON.stringify(join(source, 'ui/Dialog.tsx'))};
import { MenuButton } from ${JSON.stringify(join(source, 'ui/Menu.tsx'))};
import { Plus } from ${JSON.stringify(join(source, 'ui/icons.ts'))};
import { installFocusKeeper } from ${JSON.stringify(join(source, 'ui/focus-keeper.ts'))};
import { Panel, PanelGroup, LIVE_SECTION } from ${JSON.stringify(join(source, 'ui/Panel.tsx'))};
import { ToolDock } from ${JSON.stringify(join(source, 'operator/ToolDock.tsx'))};
import { createToolDockStore } from ${JSON.stringify(join(source, 'operator/tool-dock-store.ts'))};
import { initialToolDockState } from ${JSON.stringify(join(source, 'operator/tool-dock-state.ts'))};
import { LiveColumn } from ${JSON.stringify(join(source, 'operator/LiveColumn.tsx'))};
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
const baseKeys = keyListeners.size;
const baseFocus = focusListeners.size;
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
}});
createRoot(document.getElementById('root')).render(<Fixture/>);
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
    const next = app.waitForEvent('window');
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
    const win = await next;
    await expect(win.getByTestId('tool-dock')).toBeVisible();
    await expect(win.locator('[data-component-body="audio"]')).toHaveCount(1);
    return { app, win };
  } catch (error) {
    await app.close();
    throw error;
  }
}

/**
 * Native legacy component fixture under the lead-approved migration contract.
 * This is native LEGACY COMPONENT proof, never production App/dock multi-open acceptance.
 *
 * The one fresh operator main frame keeps its actual bridge/IPC authority. Actual Columns and LiveColumn
 * reproduce the captured pre-hide parent/insets; every structural rectangle, internal ancestor and effective
 * clipping chain must match exactly before a caller can start a positive fold fixture. There is no assumed
 * 380px column/full-height viewport, fake show control, copied handler, GPU marker, warming call, timer,
 * added frame, second global keymap, focus keeper, service mutation, or engine write.
 *
 * Only one mount is admitted per fresh window. The caller MUST dispose in finally and IMMEDIATELY app.close().
 * React unmount removes this tree's component effects, portals and observers. The actual module-wide
 * connectMode/Engine/Sound/etc read subscriptions have NO unsubscribe; unmount does NOT remove them.
 * Their lifetime ends when that fresh app/window closes. No normal-App workflow follows fixture disposal.
 */
export async function mountLegacyLiveTools(
  win: Page,
  info: TestInfo,
): Promise<{ root: Locator; dispose(): Promise<void> }> {
  // Entirely self-contained: serialized both into the component bundle and Page.evaluate(). No App hook is read.
  const readGeometry = (fixture: boolean) => {
    const scope = fixture
      ? document.querySelector<HTMLElement>('[data-testid="legacy-live-tools"]')
      : document.getElementById('root');
    if (!scope) throw new Error('The exact geometry scope is missing');
    const one = (id: string) => {
      const all = scope.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`);
      if (all.length !== 1 || !all[0]) throw new Error(`Expected exactly one real ${id}`);
      return all[0];
    };
    const box = (node: Element) => {
      const b = node.getBoundingClientRect();
      return {
        x: b.x,
        y: b.y,
        left: b.left,
        top: b.top,
        right: b.right,
        bottom: b.bottom,
        width: b.width,
        height: b.height,
      };
    };
    const css = (node: Element) => {
      const s = getComputedStyle(node);
      return {
        overflowX: s.overflowX,
        overflowY: s.overflowY,
        clip: s.getPropertyValue('clip'),
        clipPath: s.clipPath,
        maskImage: s.maskImage,
        contain: s.contain,
        borderTopLeftRadius: s.borderTopLeftRadius,
        borderTopRightRadius: s.borderTopRightRadius,
        borderBottomRightRadius: s.borderBottomRightRadius,
        borderBottomLeftRadius: s.borderBottomLeftRadius,
        borderTopWidth: s.borderTopWidth,
        borderRightWidth: s.borderRightWidth,
        borderBottomWidth: s.borderBottomWidth,
        borderLeftWidth: s.borderLeftWidth,
        borderTopStyle: s.borderTopStyle,
        borderRightStyle: s.borderRightStyle,
        borderBottomStyle: s.borderBottomStyle,
        borderLeftStyle: s.borderLeftStyle,
        paddingTop: s.paddingTop,
        paddingRight: s.paddingRight,
        paddingBottom: s.paddingBottom,
        paddingLeft: s.paddingLeft,
      };
    };
    const left = one('column-left');
    const middle = one('column-middle');
    const right = one('column-right');
    const columns = left.parentElement;
    if (!columns || middle.parentElement !== columns || right.parentElement !== columns)
      throw new Error('The actual Columns children must share their actual flex parent');
    // In the fixture the neutral outer host reproduces the ORIGINAL parent of actual Columns. Its absolute
    // inner slot reproduces the ORIGINAL top/right/bottom/left insets before rendering actual Columns inside it.
    const parent = fixture ? scope : columns.parentElement;
    if (!parent) throw new Error('The real Columns parent is missing');
    if (fixture) {
      const slot = scope.querySelector<HTMLElement>('[data-legacy-columns-slot]');
      if (
        !slot ||
        columns.parentElement !== slot ||
        scope.hasAttribute('role') ||
        scope.hasAttribute('aria-label')
      )
        throw new Error('Only a neutral, directly owned geometry host may contain actual Columns');
      const s = getComputedStyle(slot);
      if (
        s.overflowX !== 'visible' ||
        s.overflowY !== 'visible' ||
        s.clipPath !== 'none' ||
        s.maskImage !== 'none'
      )
        throw new Error('The neutral inset slot may introduce no clipping');
    }
    const parentBox = box(parent);
    const columnsBox = box(columns);
    const probes = {
      left,
      middle,
      right,
      liveColumn: one('live-column'),
      liveScroll: one('live-scroll'),
      liveStill: one('live-still'),
      liveRest: one('live-rest'),
      noticePlace: one('notice-place'),
    };
    const inside = (node: HTMLElement) => {
      const b = node.getBoundingClientRect();
      return {
        left: b.left + node.clientLeft,
        top: b.top + node.clientTop,
        right: b.left + node.clientLeft + node.clientWidth,
        bottom: b.top + node.clientTop + node.clientHeight,
      };
    };
    const ancestry = (node: HTMLElement) => {
      const path = [];
      for (let at: HTMLElement | null = node; at; at = at.parentElement) {
        const s = getComputedStyle(at);
        path.push({
          tag: at.tagName,
          testId: at.dataset['testid'] ?? null,
          zone: at.dataset['zone'] ?? null,
          depthContent: at.hasAttribute('data-depth-column-content'),
          role: at.getAttribute('role'),
          label: at.getAttribute('aria-label'),
          position: s.position,
          transform: s.transform,
          rect: box(at),
          clipping: css(at),
        });
        if (at === columns) return path;
      }
      throw new Error('A measured node escaped actual Columns ancestry');
    };
    const clipping = (node: HTMLElement) => {
      let effective = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      const chain: { box: ReturnType<typeof inside>; style: ReturnType<typeof css> }[] = [];
      for (let at = node.parentElement; at; at = at.parentElement) {
        const style = css(at);
        const x = style.overflowX !== 'visible';
        const y = style.overflowY !== 'visible';
        const shape =
          style.clipPath !== 'none' ||
          style.maskImage !== 'none' ||
          style.clip !== 'auto' ||
          /\b(paint|strict|content)\b/u.test(style.contain);
        if (!x && !y && !shape) continue;
        const edge = inside(at);
        if (x || shape)
          effective = {
            ...effective,
            left: Math.max(effective.left, edge.left),
            right: Math.min(effective.right, edge.right),
          };
        if (y || shape)
          effective = {
            ...effective,
            top: Math.max(effective.top, edge.top),
            bottom: Math.min(effective.bottom, edge.bottom),
          };
        const entry = { box: edge, style };
        // Identical redundant viewport clips (for example #root and body) have exactly the same geometry/policy.
        // Neutral fixture wrappers add none; internal actual Columns/LiveColumn clips remain fully represented.
        if (JSON.stringify(chain.at(-1)) !== JSON.stringify(entry)) chain.push(entry);
      }
      return { effective, chain };
    };
    const relationships = {
      oneLiveLandmark: scope.querySelectorAll('aside[aria-label="Live"]').length === 1,
      liveInRight: probes.liveColumn.closest('[data-testid="column-right"]') === right,
      liveInDepthContent: probes.liveColumn.parentElement?.hasAttribute('data-depth-column-content') === true,
      depthDirectlyInRight: probes.liveColumn.parentElement?.parentElement === right,
      scrollDirectlyInLive: probes.liveScroll.parentElement === probes.liveColumn,
      stillDirectlyInScroll: probes.liveStill.parentElement === probes.liveScroll,
      restDirectlyInScroll: probes.liveRest.parentElement === probes.liveScroll,
      noticeDirectlyInLive: probes.noticePlace.parentElement === probes.liveColumn,
    };
    if (Object.values(relationships).some((same) => !same))
      throw new Error('The actual component ancestry contract failed');
    const parentCss = css(parent);
    return {
      geometry: {
        viewport: [innerWidth, innerHeight],
        parent: parentBox,
        parentClipping: parentCss,
        columnsParent: columnsBox,
        insets: {
          top: columnsBox.top - parentBox.top,
          right: parentBox.right - columnsBox.right,
          bottom: parentBox.bottom - columnsBox.bottom,
          left: columnsBox.left - parentBox.left,
        },
        relationships,
        standing: probes.liveColumn.dataset['still'],
        probes: Object.fromEntries(
          Object.entries(probes).map(([key, node]) => [
            key,
            {
              rect: box(node),
              ancestry: ancestry(node),
              clipping: clipping(node),
            },
          ]),
        ),
      },
      hostStyle: { ...parentCss, backgroundColor: getComputedStyle(parent).backgroundColor },
    };
  };
  const folder = info.outputPath('legacy-live-tools');
  mkdirSync(folder, { recursive: true });
  const source = resolve('src/renderer/src');
  const module = (name: string) => JSON.stringify(join(source, name));
  const entry = `
import { createRoot } from 'react-dom/client';
import { Columns } from ${module('operator/Layout.tsx')};
import { connectEngine } from ${module('engine/engine-store.ts')};
import { connectMode } from ${module('operator/mode-store.ts')};
import { connectSound } from ${module('sound/sound-store.ts')};
import { connectScreens } from ${module('screens/screens-store.ts')};
import { connectSaves } from ${module('markers/save-store.ts')};
import { connectInputsList } from ${module('video-inputs/video-inputs-store.ts')};
import { connectNetwork } from ${module('network/network-store.ts')};
import { connectOsc } from ${module('osc/osc-store.ts')};
import { LiveColumn } from ${module('operator/LiveColumn.tsx')};
import { LivePreview, LiveLines } from ${module('operator/LivePreview.tsx')};
import { NextBack } from ${module('operator/NextBack.tsx')};
import { PlayingBars } from ${module('markers/PlayingBars.tsx')};
import { VideoCueStrip } from ${module('operator/VideoCueStrip.tsx')};
import { LiveZoomControls } from ${module('operator/LiveZoom.tsx')};
import { ResumeOffers } from ${module('markers/ResumeOffers.tsx')};
import { MarkerJumps } from ${module('markers/MarkersDialog.tsx')};
import { InputOnAudience } from ${module('operator/InputOnAudience.tsx')};
import { SoundLevels } from ${module('sound/SoundLevels.tsx')};
import { runAction } from ${module('operator/actions.ts')};
import { AudioGroup } from ${module('music/AudioGroup.tsx')};
import { StageMessageControl } from ${module('operator/StageControls.tsx')};
import { MessagesPanel } from ${module('operator/MessagesSection.tsx')};
import { ChatSection } from ${module('chat/ChatSection.tsx')};
import { TimersPanel } from ${module('operator/TimersPanel.tsx')};
import { LowerThirdsPanel } from ${module('lower-thirds/LowerThirdsPanel.tsx')};
import { VideoInputsSection, PictureInPictureSection,
  QrCodeSection, MidiSection, OscSection } from ${module('operator/SetupTools.tsx')};
const readGeometry = ${readGeometry.toString()};
const original = document.getElementById('root');
if (!original || window.railLegacyNativeUsed || document.querySelector('[data-testid="legacy-live-tools"]'))
  throw new Error('Exactly one legacy component mount in a fresh app/window is required');
// Synchronous capture IMMEDIATELY before hiding: bundle build/initialization cannot stale this baseline.
const baseline = readGeometry(false);
window.railLegacyNativeUsed = true;
const previousHidden = original.hidden;
const previousInert = original.inert;
const host = document.createElement('div');
host.dataset.testid = 'legacy-live-tools';
Object.assign(host.style, baseline.hostStyle, { position:'fixed', boxSizing:'border-box',
  left:baseline.geometry.parent.left+'px', top:baseline.geometry.parent.top+'px',
  width:baseline.geometry.parent.width+'px', height:baseline.geometry.parent.height+'px' });
document.body.append(host);
let reactRoot = null;
let disposed = false;
const owned = { before:baseline.geometry, dispose() {
  if (disposed) return;
  disposed = true;
  try { reactRoot?.unmount(); }
  finally {
    host.remove();
    if (original.isConnected && document.getElementById('root') === original) {
      original.hidden = previousHidden;
      original.inert = previousInert;
    }
    if (window.railLegacyNative === owned) delete window.railLegacyNative;
  }
}};
window.railLegacyNative = owned;

const inset = baseline.geometry.insets;
const borders = {
  top:host.clientTop, left:host.clientLeft,
  right:host.offsetWidth-host.clientWidth-host.clientLeft,
  bottom:host.offsetHeight-host.clientHeight-host.clientTop,
};
const unsupported = () => { throw new Error('This legacy component fixture does not mount that global dialog'); };
const run = (action) => { void runAction(action, { openScreens: unsupported, showKeys: unsupported }); };
const platform = ${JSON.stringify(process.platform)};
// The middle's stand-in is a main, as the operator window's is (operator/Middle.tsx): in Depth a middle whose main is
// its inner viewport keeps no pr-1 (styles/look-depth.css, depthbudget U03), so a div there kept 4 px the window does not.
// The LIVE block as operator/App.tsx draws it, so its rectangles match the window's exactly: the levels 6 px under
// their line (alpha.27, the owner's review of 8 Dec, item 1; 12 px until then).
const tree = <div data-legacy-columns-slot="" style={{position:'absolute',display:'flex',flexDirection:'column',
  top:inset.top-borders.top, right:inset.right-borders.right, bottom:inset.bottom-borders.bottom, left:inset.left-borders.left}}>
  <Columns left={<div className="flex min-h-0 flex-1"/>} middle={<main className="flex min-h-0 flex-1"/>}
    right={<LiveColumn still={<>
      <LivePreview/><NextBack platform={platform} run={run} tools={<LiveZoomControls/>}/>
      <PlayingBars className="px-3 pt-2" under={<VideoCueStrip/>}/>
      <LiveLines/><ResumeOffers/><MarkerJumps/><InputOnAudience/>
      <div className="mt-1.5 border-t border-line"><SoundLevels/></div>
    </>} rest={<div className="divide-y divide-line">
      <AudioGroup platform={platform} section/><StageMessageControl/><MessagesPanel/><ChatSection/>
      <TimersPanel/><LowerThirdsPanel platform={platform}/>
      <VideoInputsSection/><PictureInPictureSection/><QrCodeSection/><MidiSection/><OscSection/>
    </div>}/>}/>
</div>;
original.hidden = true;
original.inert = true;
try {
  reactRoot = createRoot(host, {identifierPrefix:'legacy-live-tools-'});
  // Actual read subscriptions only. connectInputsList deliberately avoids the operator camera-enumeration writer.
  connectMode(); connectEngine(); connectSound(); connectScreens(); connectSaves(); connectInputsList();
  connectNetwork(); connectOsc();
  reactRoot.render(tree);
} catch (error) {
  owned.dispose();
  throw error;
}
`;
  const entryPath = join(folder, 'legacy-live-tools.tsx');
  writeFileSync(entryPath, entry);
  const { build } = await import('vite');
  await build({
    configFile: false,
    root: process.cwd(),
    publicDir: false,
    logLevel: 'silent',
    resolve: { dedupe: ['react', 'react-dom', 'lucide-react', 'zustand'] },
    esbuild: { jsx: 'automatic' },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      outDir: folder,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: entryPath,
        name: 'RailLegacyNative',
        formats: ['iife'],
        fileName: () => 'legacy-live-tools.js',
      },
    },
  });
  const dispose = async () => {
    if (win.isClosed()) return;
    await win.evaluate(() => {
      const owned = (window as unknown as { railLegacyNative?: { dispose(): void } }).railLegacyNative;
      owned?.dispose();
    });
  };
  const pageErrors: string[] = [];
  const recordPageError = (error: Error) => pageErrors.push(error.stack ?? error.message);
  win.on('pageerror', recordPageError);
  try {
    await win.addScriptTag({ url: pathToFileURL(join(folder, 'legacy-live-tools.js')).href });
    if (pageErrors.length > 0) throw new Error(pageErrors.join('\n'));
    const fixture = win.getByTestId('legacy-live-tools');
    await expect(fixture).toBeVisible();
    const before = await win.evaluate(
      () => (window as unknown as { railLegacyNative?: { before: unknown } }).railLegacyNative?.before,
    );
    if (!before) throw new Error('The immediate pre-hide geometry capture is missing');
    await expect
      .poll(async () => (await win.evaluate(readGeometry, true)).geometry, {
        message:
          'actual Columns/LiveColumn rectangles, parent insets, ancestry and clipping exactly match before any positive fold fixture',
      })
      .toEqual(before);
    await expect(fixture.getByRole('complementary', { name: 'Live', exact: true })).toHaveCount(1);
    await expect(fixture.getByTestId('group-video-inputs-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(fixture.getByTestId('group-osc-toggle')).toHaveAttribute('aria-expanded', 'false');
    // Messages as operator/App.tsx mounts it (MessagesSection.tsx): its header at once; open as it mounts, ready once
    // its lazy insides have come.
    if ((await fixture.getByTestId('group-messages-toggle').getAttribute('aria-expanded')) === 'true')
      await messagesArrived(fixture.getByTestId('messages'));
    console.log('RAIL_LEGACY_GEOMETRY ' + JSON.stringify(before));
    return { root: fixture, dispose };
  } catch (error) {
    await info.attach('legacy-component-page-errors', {
      body: JSON.stringify(pageErrors, null, 2),
      contentType: 'application/json',
    });
    try {
      await dispose();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Legacy component fixture and its cleanup failed', {
        cause: cleanupError,
      });
    }
    throw error;
  } finally {
    win.off('pageerror', recordPageError);
  }
}
