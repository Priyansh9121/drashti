import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { PLAIN_VIDEO_EDIT, type VideoEditSnapshot } from '../../../../shared/video-and-sound/video-edit';

/* Drive the real editor with separate commit/layout/passive phases. React may flush the previous commit's passive
 * effects after an event handler queues an update, before rendering that update. A preview tick leaves exactly that
 * window: Add must keep its request until its new field exists. Chromium/keeper coverage stays in the e2e specs. */
type View = ReactElement<Record<string, unknown>>;
type Effect = () => unknown;
interface State {
  value: unknown;
  updates: unknown[];
}
let current: Hooks;
class Hooks {
  cursor = 0;
  slots: unknown[] = [];
  passive: Effect[] = [];
  layout: Effect[] = [];
  flush(phase: 'passive' | 'layout'): void {
    for (const run of this[phase].splice(0)) run();
  }
}
function render(hooks: Hooks, node: View): View {
  current = hooks;
  hooks.cursor = 0;
  return (node.type as (props: Record<string, unknown>) => View)(node.props);
}
function effect(phase: 'passive' | 'layout', run: Effect, deps?: readonly unknown[]): void {
  const at = current.cursor++;
  const before = current.slots[at] as readonly unknown[] | undefined;
  if (!deps || deps.length !== before?.length || deps.some((dep, i) => !Object.is(dep, before[i])))
    current[phase].push(run);
  current.slots[at] = deps;
}
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const at = current.cursor++;
    const state = (current.slots[at] ??= {
      value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
      updates: [],
    }) as State;
    for (const update of state.updates.splice(0))
      state.value = typeof update === 'function' ? (update as (v: unknown) => unknown)(state.value) : update;
    return [state.value, (value: unknown) => state.updates.push(value)];
  },
  useId: () => (current.slots[current.cursor++] ??= 'an id'),
  useRef: (initial: unknown) => (current.slots[current.cursor++] ??= { current: initial }),
  useEffect: (run: Effect, deps?: readonly unknown[]) => effect('passive', run, deps),
  useLayoutEffect: (run: Effect, deps?: readonly unknown[]) => effect('layout', run, deps),
}));
vi.mock('./edit-video', () => ({
  useEditVideo: (select: (state: object) => unknown) =>
    select({ file: { id: 'placeholder', name: 'Placeholder.mp4' }, row: null }),
  closeEditVideo: () => undefined,
}));
vi.mock('../../ui/dialogs/Dialog', () => ({ Dialog: 'dialog' }));
vi.mock('../../ui/buttons/Button', () => ({ Button: 'button' }));
vi.mock('./EditedPicture', () => ({ EditedPicture: 'section' }));
vi.mock('../../ui/panels/Field', () => ({
  Field: 'field',
  TextInput: 'input',
  Select: 'select',
  Slider: 'input',
}));
vi.mock('../../render/video/stills', () => ({ refreshStill: () => undefined }));
vi.mock('../../ui/dialogs/quit-asks', () => ({ useQuitAsks: () => undefined }));
vi.mock('../../operator/top-bar/mode-store', () => ({ useMode: () => false }));
vi.mock('../../operator/start/operator-work', () => ({ useWorkProps30: () => ({}) }));
vi.mock('../../video-captions/VideoCaptionControl', () => ({ VideoCaptionMenu: () => null }));
vi.mock('../../markers/SavePart', () => ({ SavePart: () => null, useKeyframe: () => null }));
vi.mock('../../engine/engine-store', () => ({ useEngine: () => null }));
vi.mock('../../stream/stream-store', () => ({ useStream: () => null }));
vi.mock('../../video-analysis/use-analysis', () => ({ useAnalysis: () => ({ result: null }) }));
vi.mock('../../video-analysis/ClipExportPanel', () => ({ ClipExportPanel: () => null }));
vi.mock('../../video-analysis/ProxyInfo', () => ({ ProxyInfo: () => null }));
vi.mock('../../video-analysis/Waveform', () => ({ Waveform: () => null }));
vi.mock('../../video-analysis/SceneSuggestions', () => ({ SceneSuggestions: () => null }));

function elements(node: ReactNode): View[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...elements(node.props['children'] as ReactNode)];
}

let hooks: Hooks;
let tree: View[];
let focused: string | null;
let draw: () => void;
function control(name: string): View {
  const node = tree.find((node) =>
    [node.props['data-focus-name'], node.props['focusName'], node.props['aria-label']].includes(name),
  );
  if (!node) throw new Error(`No editor control ${name}`);
  return node;
}
function activate(name: string): void {
  focused = name;
  (control(name).props['onClick'] as () => void)();
}
function addThrough(last: number): void {
  for (let n = 2; n <= last; n++) {
    activate('add-part');
    draw();
    hooks.flush('passive');
    expect(focused, `ordinary Add for part ${String(n)}`).toBe(`part-${String(n - 1)}-start`);
  }
}
function previewTick(): void {
  const preview = tree.find((node) => node.props['data-testid'] === 'edit-video-preview');
  (preview?.props['onTimeUpdate'] as (event: object) => void)({ currentTarget: { currentTime: 1 } });
  draw();
  // Leave this commit's passive effects pending until after the next keyboard handler.
}

beforeEach(async () => {
  const edit: VideoEditSnapshot = {
    mediaId: 'placeholder',
    revision: 1,
    recipe: { ...structuredClone(PLAIN_VIDEO_EDIT), trim: { startMs: 0, endMs: 6000 } },
    state: 'ready',
    readyMediaId: null,
    message: null,
  };
  vi.stubGlobal('window', {
    addEventListener: () => undefined,
    drashti: {
      media: {
        videoEdit: () => Promise.resolve({ ok: true, edit }),
        onVideoEdit: () => () => undefined,
        markers: () => Promise.resolve(null),
        details: () => Promise.resolve({ ok: false }),
      },
    },
  });
  const { EditVideoDialog } = await import('./EditVideoDialog');
  const outer = new Hooks();
  const loaderNode = render(outer, createElement(EditVideoDialog));
  outer.flush('passive');
  const loader = new Hooks();
  render(loader, loaderNode);
  loader.flush('passive');
  await Promise.resolve();
  const editorNode = render(loader, loaderNode);
  hooks = new Hooks();
  focused = null;
  draw = () => {
    tree = elements(render(hooks, editorNode));
    const names = tree.map((node) => {
      const name = node.props['data-focus-name'] ?? node.props['focusName'] ?? node.props['aria-label'];
      return typeof name === 'string' ? name : '';
    });
    if (focused && !names.includes(focused)) focused = null;
    for (const node of tree) {
      const ref = node.props['ref'] as { current: unknown } | undefined;
      if (node.type !== 'div' || !ref) continue;
      ref.current = {
        querySelector: (selector: string) => {
          const name = /\[data-focus-name="([^"]+)"\]/u.exec(selector)?.[1] ?? '';
          const found = tree.find((item) =>
            [item.props['data-focus-name'], item.props['focusName']].includes(name),
          );
          return found
            ? {
                focus: () => {
                  if (found.props['disabled'] !== true) focused = name;
                },
              }
            : null;
        },
      };
    }
    hooks.flush('layout');
  };
  draw();
  hooks.flush('passive');
  await Promise.resolve();
  draw();
  hooks.flush('passive');
  // The parts are the export's (alpha.33): on its page.
  const page = tree.find((node) => node.type === 'button' && node.props['children'] === 'Export');
  (page?.props['onClick'] as () => void)();
  draw();
  hooks.flush('passive');
});
afterEach(() => vi.unstubAllGlobals());

describe('Edit Video parts focus across a pending preview effect', () => {
  it.each([2, 9, 10])(
    'Add focuses part %i even when the previous effect runs before its field commits',
    (n) => {
      addThrough(n - 1);
      previewTick();
      activate('add-part');
      hooks.flush('passive');
      draw();
      hooks.flush('passive');
      expect(control(`part-${String(n - 1)}-start`).props['label']).toBe(`Part ${String(n)} start`);
      expect(focused).toBe(`part-${String(n - 1)}-start`);
    },
  );

  it('removing part 10 focuses Add after it becomes enabled, even with an older effect pending', () => {
    addThrough(10);
    expect(control('add-part').props['disabled']).toBe(true);
    previewTick();
    activate('Remove part 10');
    hooks.flush('passive');
    draw();
    hooks.flush('passive');
    expect(control('add-part').props['disabled']).toBe(false);
    expect(focused).toBe('add-part');
  });

  it('puts focus on the tenth start at commit before passive effects or the keeper can recover the disabled Add', () => {
    addThrough(9);
    activate('add-part');
    draw();
    expect(control('add-part').props['disabled']).toBe(true);
    expect(focused).toBe('part-9-start');
  });
});
