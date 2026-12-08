import type { ReactNode } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import type { PipLayer } from '../../../shared/engine/state';
import { initialEngineState } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import type * as EngineStore from '../engine/engine-store';
import { useEngine } from '../engine/engine-store';
import type * as LibraryStore from '../library/library-store';
import { PipDialog } from './PipDialog';
import { PipSectionNow } from './PipLive';
import type * as PipStore from './pip-store';
import { openPipDialog, takeOffPip, usePipUi } from './pip-store';

// Read the stores' current state in server rendering, where Zustand normally uses its initial snapshot.
vi.mock('../engine/engine-store', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (selector: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        selector(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});
vi.mock('../library/library-store', async (importOriginal) => {
  const actual = await importOriginal<typeof LibraryStore>();
  return {
    ...actual,
    useMedia: Object.assign(
      (selector: (state: ReturnType<typeof actual.useMedia.getState>) => unknown) =>
        selector(actual.useMedia.getState()),
      actual.useMedia,
    ),
  };
});
vi.mock('./pip-store', async (importOriginal) => {
  const actual = await importOriginal<typeof PipStore>();
  return {
    ...actual,
    usePipUi: Object.assign(
      (selector: (state: ReturnType<typeof actual.usePipUi.getState>) => unknown) =>
        selector(actual.usePipUi.getState()),
      actual.usePipUi,
    ),
  };
});
// The dialog drawn in place (no portal in server rendering), its footer after its insides.
vi.mock('../ui/Dialog', async () => {
  const { createElement: h } = await import('react');
  return {
    Dialog: ({ children, footer }: { children: ReactNode; footer?: ReactNode }) =>
      h('div', { 'data-dialog': '' }, children, h('footer', { 'data-footer': '' }, footer)),
  };
});
// The preview draws stills of the screens: not what these tests look at.
vi.mock('./PipPreview', () => ({ PipPreview: () => null }));

/*
 * Taking Picture in Picture off (the owner's review, 8 Dec 2026, item 4: "the owner can't find how to take PiP off"):
 * wherever the box is set up or named, its Take off is there while a box is up, and it sends the engine's hidePip alone,
 * which takes only the box off (never the main picture, the background or the sound). rev8-layout's bottom strip and
 * header use the same takeOffPip and usePipOn. Placeholder names only.
 */

const BOX: PipLayer = { source: { kind: 'slides' }, place: DEFAULT_PIP_PLACE, swapped: false, shownAt: 1 };

function withBox(pip: PipLayer | null): void {
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, layers: { ...state.layers, pip } }, rev: 0 });
}

const sent: EngineCommand[] = [];
const g = globalThis as { window?: unknown };
let before: unknown;

beforeEach(() => {
  sent.length = 0;
  before = g.window;
  g.window = {
    drashti: {
      engine: {
        dispatch: (command: EngineCommand) => {
          sent.push(command);
          return Promise.resolve({ ok: true, rev: 0 });
        },
      },
      videoInputs: { onChanged: () => () => undefined, list: () => Promise.resolve({ inputs: [] }) },
      pip: { place: () => Promise.resolve(DEFAULT_PIP_PLACE) },
    },
  };
  withBox(null);
  usePipUi.setState({ open: false });
});

afterEach(() => {
  g.window = before;
});

const count = (html: string, testId: string) => html.split(`data-testid="${testId}"`).length - 1;

describe('Take off Picture in Picture', () => {
  it('sends the engine’s hidePip alone: only the box comes off', async () => {
    withBox(BOX);
    await takeOffPip();
    expect(sent).toEqual([{ type: 'hidePip' }]);
  });

  it('is in the Picture in Picture section first while a box is up, saying what is in it', () => {
    withBox(BOX);
    const html = renderToStaticMarkup(createElement(PipSectionNow));
    expect(count(html, 'pip-section-now')).toBe(1);
    expect(count(html, 'pip-section-take-off')).toBe(1);
    expect(html).toContain('Take off Picture in Picture');
    expect(html).toContain('the slides');
  });

  it('is not in the section with no box up', () => {
    withBox(null);
    expect(renderToStaticMarkup(createElement(PipSectionNow))).toBe('');
  });

  it('is in the dialog’s footer while a box is up, once, beside Close', () => {
    withBox(BOX);
    openPipDialog();
    const html = renderToStaticMarkup(createElement(PipDialog));
    expect(count(html, 'pip-take-off')).toBe(1);
    const footer = html.slice(html.indexOf('data-footer'));
    expect(footer).toContain('data-testid="pip-take-off"');
    expect(footer).toContain('Take off Picture in Picture');
  });

  it('is not in the dialog with no box up', () => {
    withBox(null);
    openPipDialog();
    const html = renderToStaticMarkup(createElement(PipDialog));
    expect(count(html, 'pip-take-off')).toBe(0);
  });
});
