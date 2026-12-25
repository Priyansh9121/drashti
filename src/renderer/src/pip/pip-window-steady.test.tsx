import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState, type PipLayer } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import { PIP_SIDE_BY_SIDE } from '../../../shared/pip/pip-layouts';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import type * as EngineStore from '../engine/engine-store';
import { useEngine } from '../engine/engine-store';
import type * as WindowStore from './pip-window-store';
import { usePipWindow } from './pip-window-store';
import { PipWindow } from './PipWindow';
import { layoutsView } from './pip-layouts-seam';

/*
 * Picture in Picture's window is steady as the box goes live or off (a28-live-steady, the LIVE column audit's L2 and
 * L3). Go live, Go off and Swap change the screens at once, so they are show controls, as the same Swap and Take off
 * are in LIVE's strip: no colour fade, and no lift, edge or dim from the interface motion (ui/movement/motion.css leaves out
 * data-show-control). The header's edge keeps its width and the state's chip keeps its width, so nothing under or
 * beside them moves as the box goes live (tests/e2e/pip/ui-pip-window.spec.ts measures it in the window).
 */

const { now } = vi.hoisted(() => ({
  now: <T extends { getState: () => unknown }>(hook: T) =>
    Object.assign(
      (selector: (state: ReturnType<T['getState']>) => unknown) => selector(hook.getState() as never),
      hook,
    ),
}));
vi.mock('../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStore>();
  return { ...actual, useEngine: now(actual.useEngine) };
});
vi.mock('./pip-window-store', async (original) => {
  const actual = await original<typeof WindowStore>();
  return { ...actual, usePipWindow: now(actual.usePipWindow) };
});
const BOX: PipLayer = {
  source: { kind: 'input', inputId: 'camera', name: 'Placeholder camera', device: 'fake' },
  place: DEFAULT_PIP_PLACE,
  swapped: false,
  shownAt: 1,
};
const global = globalThis as { window?: unknown };
let previous: unknown;
beforeEach(() => {
  previous = global.window;
  global.window = { drashti: {} };
  usePipWindow.setState({
    inputs: [{ id: 'camera', name: 'Placeholder camera' } as VideoInput],
    chosenInput: 'camera',
    media: [],
    remembered: DEFAULT_PIP_PLACE,
    layouts: layoutsView({ own: [], chosenId: PIP_SIDE_BY_SIDE }),
  });
});
afterEach(() => {
  global.window = previous;
});

function draw(box: PipLayer | null): string {
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, layers: { ...state.layers, pip: box } } });
  return renderToStaticMarkup(createElement(PipWindow));
}

/** The opening tag of the element with this test id. */
function tagOf(markup: string, testId: string): string {
  const tag = new RegExp(`<[a-z]+ [^>]*data-testid="${testId}"[^>]*>`, 'u').exec(markup)?.[0];
  if (tag === undefined) throw new Error(`no ${testId}`);
  return tag;
}

const classesOf = (tag: string) => (/ class="([^"]*)"/u.exec(tag)?.[1] ?? '').split(/\s+/u).filter(Boolean);

/** The header's edge widths (border-b, border-b-2, ...) and the state chip's classes. */
function header(markup: string): { edges: string[]; chip: string[] } {
  const state = tagOf(markup, 'pip-window-state');
  const at = markup.indexOf(state) + state.length;
  const chip = /<span class="([^"]*)">(?:LIVE|OFF)<\/span>/u.exec(markup.slice(at))?.[1];
  if (chip === undefined) throw new Error('no state chip');
  return {
    edges: classesOf(state).filter((c) => /^border(-[xytblr])?(-\d+)?$/u.test(c)),
    chip: chip.split(/\s+/u).filter(Boolean),
  };
}

describe('Picture in Picture’s window, steady as the box goes live', () => {
  for (const [name, box] of [
    ['nothing up', null],
    ['the box up', BOX],
  ] as const) {
    it(`Go live, Go off and Swap are show controls (${name})`, () => {
      const markup = draw(box);
      for (const id of ['pip-window-go-live', 'pip-window-go-off', 'pip-window-swap'])
        expect(tagOf(markup, id), id).toContain('data-show-control=""');
    });
  }

  it('the header’s edge keeps its width as the box goes live', () => {
    const off = header(draw(null));
    const live = header(draw(BOX));
    expect(off.edges.length).toBeGreaterThan(0);
    expect(live.edges).toEqual(off.edges);
  });

  it('the state’s chip keeps its width and centres its word, OFF or LIVE', () => {
    const off = header(draw(null));
    const live = header(draw(BOX));
    for (const chip of [off, live].map((h) => h.chip)) {
      expect(
        chip.some((c) => /^(min-)?w-/u.test(c)),
        chip.join(' '),
      ).toBe(true);
      expect(chip).toContain('text-center');
    }
    const widths = (chip: string[]) => chip.filter((c) => /^(min-)?w-/u.test(c));
    expect(widths(live.chip)).toEqual(widths(off.chip));
  });
});
