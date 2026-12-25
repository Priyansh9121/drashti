import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PipLayer } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { DEFAULT_PIP_PLACE } from '../../../../shared/pip/pip';
import { builtInPipLayout, type PipLayout } from '../../../../shared/pip/pip-layouts';
import { MESSAGE_BAND } from '../../../../shared/screens/safe-areas';
import { PipDragHandle } from './PipLive';

/*
 * alpha.28 (a28-output): on the screens, a box in a corner along the standard messages' band is drawn clear of it
 * (render/pip-box/pip.ts pipRect with the band). LIVE's handle to drag it is where LIVE draws it, so the box is dragged from
 * where it is seen, and LIVE hands the handle the band its own picture draws (Scene's onBand).
 */

const HD = { width: 1920, height: 1080 };
const BAND = Math.round(HD.height * MESSAGE_BAND);

function handleTop(band: { at: 'top' | 'bottom'; height: number }, layout?: PipLayout): string {
  const state = initialEngineState();
  const box: PipLayer = {
    source: { kind: 'media', mediaId: 'boxed', media: 'image' },
    place: DEFAULT_PIP_PLACE,
    swapped: false,
    shownAt: 1,
    ...(layout ? { layout } : {}),
  };
  const html = renderToStaticMarkup(
    createElement(PipDragHandle, {
      state: { ...state, layers: { ...state.layers, pip: box } },
      canvas: HD,
      look: DEFAULT_LIVE_GROUP_LOOK,
      band,
    }),
  );
  return /data-testid="live-pip-handle"[^>]*style="[^"]*top:([0-9.]+)px/u.exec(html)?.[1] ?? 'none';
}

const LIVE_PREVIEW = Object.values(
  import.meta.glob<string>('../live/LivePreview.tsx', { query: '?raw', import: 'default', eager: true }),
)[0];

describe('LIVE’s handle for the box, with the standard messages’ band up', () => {
  it('is where the box is drawn: above a band along the bottom, at its own place with none', () => {
    expect(handleTop({ at: 'bottom', height: BAND })).toBe(String(HD.height - 43 - 360 - BAND));
    expect(handleTop({ at: 'bottom', height: 0 })).toBe(String(HD.height - 43 - 360));
  });

  it('is handed the band LIVE’s own picture draws', () => {
    expect(LIVE_PREVIEW).toMatch(/<Scene[\s\S]*?onBand=\{setBand\}[\s\S]*?\/>/u);
    expect(LIVE_PREVIEW).toMatch(/<PipDragHandle[^>]*band=\{band\}/u);
  });
});

describe('LIVE’s handle for the box in a layout (the pip/pipl join)', () => {
  it('is not there: a layout places its boxes itself (Edit layouts…), and a drag only sets the classic box’s corner', () => {
    expect(handleTop({ at: 'bottom', height: 0 }, builtInPipLayout('side-by-side'))).toBe('none');
    expect(handleTop({ at: 'bottom', height: 0 }, builtInPipLayout('speaker-big'))).toBe('none');
    // Slides big is the classic box (no layout on the layer): its handle stays.
    expect(handleTop({ at: 'bottom', height: 0 })).toBe(String(HD.height - 43 - 360));
  });
});
