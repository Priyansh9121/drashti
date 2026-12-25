import type { ReactNode } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineCommand } from '../../../../shared/engine/commands';
import type { PipLayer } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../../shared/pip/pip';
import type * as EngineStore from '../../engine/engine-store';
import { useEngine } from '../../engine/engine-store';
import type * as LibraryStore from '../../library/list/library-store';
import type * as PracticeStore from '../../practice/practice-store';
import { usePractice } from '../../practice/practice-store';
import type * as FeaturesStore from '../../simple/simple-features-store';
import { useSimpleFeatures } from '../../simple/simple-features-store';
import { PipDialog } from './PipDialog';
import type * as ModeStore from '../top-bar/mode-store';
import { useMode } from '../top-bar/mode-store';
import { PipLiveStrip } from './PipLive';
import type * as PipStore from './pip-store';
import { openPipDialog, takeOffPip, usePipUi } from './pip-store';

// Read the stores' current state in server rendering, where Zustand normally uses its initial snapshot.
vi.mock('../../engine/engine-store', async (importOriginal) => {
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
vi.mock('../../library/list/library-store', async (importOriginal) => {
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
vi.mock('../../practice/practice-store', async (importOriginal) => {
  const actual = await importOriginal<typeof PracticeStore>();
  return {
    ...actual,
    usePractice: Object.assign(
      (selector: (state: ReturnType<typeof actual.usePractice.getState>) => unknown) =>
        selector(actual.usePractice.getState()),
      actual.usePractice,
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
vi.mock('../top-bar/mode-store', async (importOriginal) => {
  const actual = await importOriginal<typeof ModeStore>();
  return {
    ...actual,
    useMode: Object.assign(
      (selector: (state: ReturnType<typeof actual.useMode.getState>) => unknown) =>
        selector(actual.useMode.getState()),
      actual.useMode,
    ),
  };
});
vi.mock('../../simple/simple-features-store', async (importOriginal) => {
  const actual = await importOriginal<typeof FeaturesStore>();
  return {
    ...actual,
    useToolHere: (feature: Parameters<typeof actual.toolHereNow>[0]) => actual.toolHereNow(feature),
  };
});
// The dialog drawn in place (no portal in server rendering), its footer after its insides.
vi.mock('../../ui/dialogs/Dialog', async () => {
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
  usePractice.setState({ on: false });
  useMode.setState({ mode: 'pro' });
  useSimpleFeatures.setState({ chosen: ['picture-in-picture'] });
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

  // Simple Mode's section under LIVE said this until alpha.31: LIVE's line and the window (PipWindow.tsx) do now.
  it('is in LIVE’s line while a box is up, saying what is in it, with Swap and Change…, in both modes', () => {
    withBox(BOX);
    for (const mode of ['pro', 'simple'] as const) {
      useMode.setState({ mode });
      const html = renderToStaticMarkup(createElement(PipLiveStrip));
      for (const id of ['live-pip', 'live-pip-take-off', 'live-pip-swap', 'live-pip-change'])
        expect(count(html, id), `${mode}: ${id}`).toBe(1);
      expect(html).toContain('Take off Picture in Picture');
      expect(html).toContain('the slides');
    }
  });

  it('is there alone in Simple Mode without Picture in Picture chosen for it: no Swap, no Change…', () => {
    withBox(BOX);
    useMode.setState({ mode: 'simple' });
    useSimpleFeatures.setState({ chosen: ['messages'] });
    const html = renderToStaticMarkup(createElement(PipLiveStrip));
    expect(count(html, 'live-pip-take-off')).toBe(1);
    expect(html.match(/<button\b/gu)).toHaveLength(1);
  });

  it('is not in LIVE with no box up', () => {
    withBox(null);
    expect(renderToStaticMarkup(createElement(PipLiveStrip))).toBe('');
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

/*
 * The practice show (rc4 review 9, finding 1): it lives in the operator window alone and never reaches the hall, but
 * the bar's and the header's Picture in Picture open this window there too, and everything in it that sends works the
 * hall's real screens. So while practising, Show in the box, Take off, Swap and every placing choice are off, and one
 * line says why. What goes in the box can still be chosen and previewed: that sends nothing.
 */
describe('Picture in Picture in the practice show', () => {
  const PRACTICE_LINE = 'Practice is on: Picture in Picture works the hall’s screens. Stop practising first.';
  const PLACING = [
    'pip-corner-top-left',
    'pip-corner-bottom-right',
    'pip-size-small',
    'pip-size-large',
    'pip-border',
    'pip-rounded',
    'pip-motion-fade',
    'pip-motion-slide',
  ];
  /** The opening tag of the element with this test id. */
  const opening = (html: string, testId: string): string => {
    const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(html)?.[0];
    if (!tag) throw new Error(`Not drawn: ${testId}`);
    return tag;
  };
  const off = (html: string, testId: string) => opening(html, testId).includes(' disabled=""');

  it('sends nothing to the hall: Show, Take off, Swap and placing are off, and one line says why', () => {
    withBox(BOX);
    usePractice.setState({ on: true });
    openPipDialog();
    const html = renderToStaticMarkup(createElement(PipDialog));
    expect(count(html, 'pip-practice')).toBe(1);
    expect(html).toContain(PRACTICE_LINE);
    for (const id of ['pip-show', 'pip-take-off', 'pip-swap', ...PLACING])
      expect(off(html, id), id).toBe(true);
    // Choosing what goes in the box sends nothing: it stays.
    expect(off(html, 'pip-kind-slides')).toBe(false);
    expect(off(html, 'pip-kind-media')).toBe(false);
  });

  it('with no box up, Show in the box and placing are off too', () => {
    withBox(null);
    usePractice.setState({ on: true });
    openPipDialog();
    const html = renderToStaticMarkup(createElement(PipDialog));
    expect(html).toContain(PRACTICE_LINE);
    for (const id of ['pip-show', ...PLACING]) expect(off(html, id), id).toBe(true);
  });

  it('out of practice nothing is held and the line is not there', () => {
    withBox(BOX);
    openPipDialog();
    const html = renderToStaticMarkup(createElement(PipDialog));
    expect(count(html, 'pip-practice')).toBe(0);
    for (const id of ['pip-take-off', 'pip-swap', ...PLACING]) expect(off(html, id), id).toBe(false);
  });
});
