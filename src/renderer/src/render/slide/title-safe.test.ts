import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from '../../../../shared/messages-and-timers/message-look';
import { MESSAGE_TEXT, TITLE_SAFE } from '../../../../shared/screens/safe-areas';
import type { Size } from '../../../../shared/screens/scaling';
import { HallMessages } from './HallMessages';
import { MessageBanner } from '../Scene';
import { bandSidePx } from './title-safe';

/*
 * alpha.27 (ui-output12): a band across the picture keeps its words inside the title-safe edge (5% of the width each
 * side, shared/screens/safe-areas.ts). Before, the words kept only their own size in from the sides: 49 px on a 1920 x 1080
 * screen (2.6%, title-safe is 96 px), 35 px on a 1024 x 768 one (3.4%, title-safe 51 px), so a long message ran past
 * title-safe. Rendered without a page: the band's padding is read from what each draws.
 */

const SCREENS: readonly Size[] = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 1440, height: 1080 },
];

const LONG =
  'Placeholder words long enough to run the whole width of the band across the bottom of the picture';

/** The first padding in the drawn markup after `marker`: [vertical, horizontal] in pixels. */
function paddingAfter(html: string, marker: string): [number, number] {
  const from = html.indexOf(marker);
  expect(from, `${marker} drawn`).toBeGreaterThanOrEqual(0);
  const found = /padding:\s*([\d.]+)px\s+([\d.]+)px/.exec(html.slice(from));
  expect(found, `padding after ${marker}`).not.toBeNull();
  return [Number(found?.[1]), Number(found?.[2])];
}

const titleSafeSide = (canvas: Size) => (canvas.width * (1 - TITLE_SAFE)) / 2;

describe('a band across the picture keeps its words inside title-safe', () => {
  it.each(SCREENS)('the standard messages’ band at $width x $height', (canvas) => {
    const html = renderToStaticMarkup(
      createElement(MessageBanner, {
        messages: [{ id: 'm1', text: LONG }],
        timers: [],
        canvas,
      }),
    );
    const [vertical, side] = paddingAfter(html, 'data-layer="messages"');
    expect(side).toBeGreaterThanOrEqual(titleSafeSide(canvas) - 0.5);
    // Its height as before: half its words' size above and below.
    expect(vertical).toBe(Math.round(canvas.height * MESSAGE_TEXT) * 0.5);
  });

  it('a word longer than the band, a web address, goes on to its next line (alpha.31: it ran out of the picture)', () => {
    const html = renderToStaticMarkup(
      createElement(MessageBanner, {
        messages: [{ id: 'm1', text: `https://example.org/${'placeholder'.repeat(20)}` }],
        timers: [],
        canvas: { width: 1920, height: 1080 },
      }),
    );
    expect(html).toMatch(/data-layer="messages"[^>]*overflow-wrap:anywhere/u);
  });

  it.each(SCREENS)('a message’s own band at $width x $height, its words left, centred or right', (canvas) => {
    for (const column of ['left', 'centre', 'right'] as const) {
      const look: MessageLook = { ...DEFAULT_MESSAGE_LOOK, place: { row: 'top', column }, behind: 'band' };
      const html = renderToStaticMarkup(
        createElement(HallMessages, {
          messages: [{ id: `m-${column}`, text: LONG, look }],
          leaving: undefined,
          timers: [],
          canvas,
        }),
      );
      const [, side] = paddingAfter(html, 'data-message-band');
      expect(side, column).toBeGreaterThanOrEqual(titleSafeSide(canvas) - 0.5);
    }
  });

  it('keeps a bigger size’s own room when that is more than title-safe', () => {
    expect(bandSidePx({ width: 1920, height: 1080 }, 49)).toBe(96);
    expect(bandSidePx({ width: 1024, height: 768 }, 35)).toBe(51);
    // Eight steps bigger on a 1080-line screen (209 px words) keeps its own 209 px.
    expect(bandSidePx({ width: 1920, height: 1080 }, 209)).toBe(209);
  });
});
