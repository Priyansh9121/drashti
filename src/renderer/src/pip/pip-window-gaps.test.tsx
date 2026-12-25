import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState, type PipLayer } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import { PANEL_HELP } from '../../../shared/help/panel-help';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import type * as EngineStore from '../engine/engine-store';
import { useEngine } from '../engine/engine-store';
import type * as WindowStore from './pip-window-store';
import { usePipWindow } from './pip-window-store';
import { CLASSIC_ONLY, layoutsView } from './pip-layouts-seam';
import { PipWindow } from './PipWindow';

/*
 * What Pro Mode's Picture in Picture panel did that its window does since the owner's "remove picture in picture from
 * right side. only keep on top." (11 Dec 2026; the lead: removing it must cost the operator nothing): the first-time
 * hint with Got it, shown once (the panel's own rule and the same remembered answer), and the ? for Picture in
 * Picture's Help topic, now in the window's own header, drawn as every ? is while the operator's Help switch is on.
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

/** The window's storage, shared with the operator window's (ui/panels/persist.ts keeps its things under drashti.ui.). */
function storage(kept: Record<string, unknown>): Storage {
  const items = new Map(Object.entries(kept).map(([k, v]) => [`drashti.ui.${k}`, JSON.stringify(v)]));
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  } as unknown as Storage;
}

const global = globalThis as { window?: unknown };
let previous: unknown;
beforeEach(() => {
  previous = global.window;
  usePipWindow.setState({
    inputs: [{ id: 'camera', name: 'Placeholder camera' } as VideoInput],
    chosenInput: 'camera',
    media: [],
    remembered: DEFAULT_PIP_PLACE,
    layouts: CLASSIC_ONLY,
    simple: false,
  });
});
afterEach(() => {
  global.window = previous;
});

function draw(kept: Record<string, unknown>, box: PipLayer | null = null): string {
  global.window = { drashti: {}, localStorage: storage(kept) };
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, layers: { ...state.layers, pip: box } } });
  return renderToStaticMarkup(createElement(PipWindow));
}

describe('the Picture in Picture window’s first-time hint', () => {
  it('says what to do, naming Go live in Picture in Picture, with Got it, while it can be pressed and nothing is up', () => {
    const html = draw({});
    expect(html).toContain('data-testid="pip-window-hint"');
    expect(html).toMatch(/data-testid="pip-window-hint"[^>]*>[^]*Go live in Picture in Picture/u);
    expect(html).toMatch(/data-testid="pip-window-hint-ok"[^>]*>Got it</u);
  });

  it('with the classic box chosen, its corners and sizes shown, says the panel’s second sentence word for word', () => {
    const hint = /<p[^>]*data-testid="pip-window-hint"[^>]*>([^]*?)<\/p>/u.exec(draw({}))?.[1] ?? '';
    expect(hint.replace(/<[^>]+>/gu, '')).toBe(
      'Choose what to show small, then press Go live in Picture in Picture. A corner or a size below moves it.',
    );
  });

  it('is shown once: none after Got it (the panel’s remembered answer), and none while a box is up', () => {
    expect(draw({ 'pip.panelHint': true })).not.toContain('pip-window-hint');
    expect(draw({}, BOX)).not.toContain('pip-window-hint');
  });
});

describe('the Picture in Picture window’s ?', () => {
  it('is in its header, for Picture in Picture’s Help topic, while the operator’s Help switch is on', () => {
    const html = draw({ 'help.on': true });
    const header = /data-testid="pip-window-state"[^]*?<\/div>/u.exec(html)?.[0] ?? '';
    expect(header).toContain('data-testid="what-is-this-pip"');
    expect(header).toContain(`aria-label="What is this? ${PANEL_HELP.pip.title}"`);
  });

  it('is not drawn while Help is off, as no ? is', () => {
    expect(draw({ 'help.on': false })).not.toContain('what-is-this-pip');
    expect(draw({})).not.toContain('what-is-this-pip');
  });
});

/*
 * Simple Mode's too, while Picture in Picture is chosen for it (its section under LIVE did this until alpha.31): the same
 * window, without what sets things up, which stays Pro Mode's as everywhere in Simple Mode.
 */
describe('the Picture in Picture window in Simple Mode', () => {
  it('does the whole job, and leaves out Edit layouts… alone; Pro Mode has it', () => {
    usePipWindow.setState({ layouts: layoutsView({ own: [], chosenId: 'slides-big' }) });
    const JOB = [
      'pip-window-kind',
      'pip-window-input',
      'pip-window-preview',
      'pip-window-layout-choice',
      'pip-window-corner',
      'pip-window-size',
      'pip-window-go-live',
      'pip-window-go-off',
      'pip-window-swap',
      'pip-window-more',
    ];
    const pro = draw({}, BOX);
    usePipWindow.setState({ simple: true });
    const simple = draw({}, BOX);
    for (const id of JOB) {
      expect(pro, `Pro Mode: ${id}`).toContain(`data-testid="${id}"`);
      expect(simple, `Simple Mode: ${id}`).toContain(`data-testid="${id}"`);
    }
    expect(pro).toContain('data-testid="pip-window-edit-layouts"');
    expect(simple).not.toContain('pip-window-edit-layouts');
    // With no editor on the page at all, no line about it either.
    usePipWindow.setState({ layouts: CLASSIC_ONLY });
    expect(draw({}, BOX)).not.toContain('layout editor');
  });

  it('has no ? there, the Help switch left on or not, as Simple Mode has none anywhere', () => {
    usePipWindow.setState({ simple: true });
    expect(draw({ 'help.on': true })).not.toContain('what-is-this-pip');
  });
});
