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
import { sendPip, usePipWindow } from './pip-window-store';
import { PipWindow } from './PipWindow';
import { layoutsView } from './pip-layouts-seam';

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
function draw(box: PipLayer): string {
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, layers: { ...state.layers, pip: box } } });
  return renderToStaticMarkup(createElement(PipWindow));
}
describe('PiP preview and delivery', () => {
  it('describes the slides small and the camera big after Swap', () => {
    expect(draw({ ...BOX, swapped: true })).toContain('The slides small, over placeholder camera.');
  });
  it('delivers a second command after a pending command, never dropping Go off', async () => {
    let finish: ((r: { ok: true; rev: number }) => void) | undefined;
    const command = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            finish = r;
          }),
      )
      .mockResolvedValue({ ok: true, rev: 2 });
    global.window = { drashti: { tools: { command } } };
    const first = sendPip({ type: 'swapPip' });
    const second = sendPip({ type: 'hidePip' });
    await Promise.resolve();
    expect(command).toHaveBeenCalledTimes(1);
    finish?.({ ok: true, rev: 1 });
    await Promise.all([first, second]);
    expect(command.mock.calls.map(([c]) => (c as { type: string }).type)).toEqual(['swapPip', 'hidePip']);
  });
});
