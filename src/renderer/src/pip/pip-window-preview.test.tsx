import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState, type PipLayer } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import { builtInPipLayout, type PipLayout, type PipLayoutBox } from '../../../shared/pip/pip-layouts';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import type * as EngineStore from '../engine/engine-store';
import { useEngine } from '../engine/engine-store';
import { pipShowTransform } from '../render/pip-box/pip-layout';
import { pipRect } from '../render/pip-box/pip';
import type * as WindowStore from './pip-window-store';
import { usePipWindow } from './pip-window-store';
import { PipWindow } from './PipWindow';
import { layoutsView } from './pip-layouts-seam';

/*
 * The owner-look pictures of the merged 28 (N/reports/a28-look/pip-window-side-by-side-light.png): with Side by side
 * chosen in Picture in Picture's window, "How the audience screen will look" still drew the classic corner box. The
 * preview draws the layout the hall's screens will: the chosen one with nothing up, the box up's while one is up
 * (swapped too), each box where its layout puts it, the slides made smaller whole into theirs (render/pip-box/pip-layout.ts
 * pipShowTransform), the layout's colour behind. Slides big is the classic box at its place. Placeholder names only.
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

const CANVAS = { width: 1920, height: 1080 };
/** His own: the slides box not 16:9 (so they are fitted inside it), the speaker's bottom left, a colour behind. */
const OWN: PipLayout = {
  id: 'own-1',
  name: 'Placeholder own',
  background: '#123456',
  boxes: [
    { kind: 'slides', x: 0.45, y: 0.1, width: 0.5, height: 0.8, border: true, rounded: false },
    { kind: 'speaker', x: 0.03, y: 0.55, width: 0.3, height: 0.4, border: false, rounded: true },
  ],
};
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
  });
});
afterEach(() => {
  global.window = previous;
});

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The window drawn with this layout chosen and this box up (none: null). */
function draw(chosenId: string, box: PipLayer | null): string {
  usePipWindow.setState({ layouts: layoutsView({ own: [OWN], chosenId }) });
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, layers: { ...state.layers, pip: box } } });
  return renderToStaticMarkup(createElement(PipWindow));
}

/** The preview's screen: its opening tag, and the two places in it as fractions of the screen (none drawn: null). */
function previewOf(html: string) {
  const at = html.indexOf('data-testid="pip-window-preview"');
  if (at < 0) throw new Error('no preview');
  const part = html.slice(at);
  const screen = /<div aria-hidden="true"[^>]*>/u.exec(part)?.[0] ?? '';
  const spans = [...part.matchAll(/<span ([^>]*)>/gu)].map((m) => m[1] ?? '');
  const rectOf = (tag: string | undefined): Rect | null => {
    const style = /style="([^"]*)"/u.exec(tag ?? '')?.[1] ?? '';
    const num = (name: string) => Number(new RegExp(`${name}:([\\d.e-]+)%`, 'u').exec(style)?.[1] ?? NaN);
    const r = {
      x: num('left') / 100,
      y: num('top') / 100,
      width: num('width') / 100,
      height: num('height') / 100,
    };
    return Object.values(r).some((v) => Number.isNaN(v)) ? null : r;
  };
  const boxTag = spans.find((s) => s.includes('data-testid="pip-window-preview-box"'));
  return {
    screen,
    // The main picture is the first span of the screen; the box is marked.
    main: rectOf(spans[0]),
    box: rectOf(boxTag),
    boxTag: boxTag ?? '',
    mainTag: spans[0] ?? '',
  };
}

const fraction = (r: Rect): Rect => ({
  x: r.x / CANVAS.width,
  y: r.y / CANVAS.height,
  width: r.width / CANVAS.width,
  height: r.height / CANVAS.height,
});
/** A box of the layout as the hall's screens place it, as fractions. */
const placeOf = (b: PipLayoutBox): Rect => ({ x: b.x, y: b.y, width: b.width, height: b.height });
/** The slides made smaller whole into their box, as the hall's screens draw them (fractions). */
function fitted(b: PipLayoutBox): Rect {
  const t = pipShowTransform(
    {
      x: b.x * CANVAS.width,
      y: b.y * CANVAS.height,
      width: b.width * CANVAS.width,
      height: b.height * CANVAS.height,
    },
    CANVAS,
  );
  return fraction({ x: t.x, y: t.y, width: CANVAS.width * t.scale, height: CANVAS.height * t.scale });
}
const boxOf = (layout: PipLayout, kind: 'slides' | 'speaker'): PipLayoutBox => {
  const b = layout.boxes.find((x) => x.kind === kind);
  if (!b) throw new Error(`no ${kind} box`);
  return b;
};

function expectNear(actual: Rect | null, expected: Rect, what: string) {
  expect(actual, what).not.toBeNull();
  if (!actual) return;
  for (const key of ['x', 'y', 'width', 'height'] as const)
    expect(Math.abs(actual[key] - expected[key]), `${what}: ${key}`).toBeLessThan(1e-6);
}

describe('the Picture in Picture window’s preview draws the layout the screens will (owner look, 11 Dec)', () => {
  it('with nothing up, choosing each layout puts the preview’s boxes where that layout puts them', () => {
    for (const layout of [builtInPipLayout('side-by-side'), builtInPipLayout('speaker-big'), OWN]) {
      const p = previewOf(draw(layout.id, null));
      expectNear(p.box, placeOf(boxOf(layout, 'speaker')), `${layout.id}: the speaker's box`);
      expectNear(p.main, fitted(boxOf(layout, 'slides')), `${layout.id}: the slides`);
    }
    // Slides big: the classic box at its place, the slides the whole screen.
    const classic = previewOf(draw('slides-big', null));
    expectNear(classic.box, fraction(pipRect(DEFAULT_PIP_PLACE, CANVAS)), 'slides-big: the box');
    expect(classic.main, 'slides-big: the slides fill the screen').toBeNull();
  });

  it('draws the layout’s colour behind its boxes, and each box’s own border and corners', () => {
    const p = previewOf(draw(OWN.id, null));
    expect(p.screen).toMatch(/background:#123456/u);
    // The speaker's box: rounded, no border; the slides: a border, square.
    expect(p.boxTag).toMatch(/rounded/u);
    expect(p.boxTag).not.toMatch(/outline-solid/u);
    expect(p.mainTag).toMatch(/outline-solid/u);
  });

  it('while a box is up, draws the box up’s layout, swapped too: the two boxes exchange places', () => {
    const up = previewOf(draw('slides-big', { ...BOX, layout: OWN, swapped: true }));
    expectNear(up.box, placeOf(boxOf(OWN, 'slides')), 'swapped: the speaker in the slides’ place');
    expectNear(up.main, fitted(boxOf(OWN, 'speaker')), 'swapped: the slides fitted into the speaker’s place');
    const side = builtInPipLayout('side-by-side');
    const plain = previewOf(draw('slides-big', { ...BOX, layout: side }));
    expectNear(plain.box, placeOf(boxOf(side, 'speaker')), 'side-by-side up: the speaker’s box');
  });
});
