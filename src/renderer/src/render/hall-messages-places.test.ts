import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MessageItem } from '../../../shared/engine/state';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from '../../../shared/message-look';
import { HallMessages, messageGroupKey } from './HallMessages';

/*
 * alpha.27 (ui-output12): messages with a look of their own never sit one over another. A band runs the whole width
 * whatever its words' column, so the bands in one row go one above another as one place; before, a left band and a
 * centre band along the bottom were two places drawn at the same spot.
 */

const CANVAS = { width: 1920, height: 1080 };
const look = (place: MessageLook['place'], behind: MessageLook['behind']): MessageLook => ({
  ...DEFAULT_MESSAGE_LOOK,
  place,
  behind,
});
const message = (id: string, l: MessageLook): MessageItem => ({ id, text: `Placeholder ${id}`, look: l });
const groups = (messages: MessageItem[]) =>
  [
    ...renderToStaticMarkup(
      createElement(HallMessages, { messages, leaving: undefined, timers: [], canvas: CANVAS }),
    ).matchAll(/data-message-group="([^"]+)"/g),
  ].map((m) => m[1]);

describe('messages with a look of their own, each in its place', () => {
  it('puts the bands of one row in one place, whatever their words’ column', () => {
    for (const row of ['top', 'middle', 'bottom'] as const) {
      const keys = new Set(
        (['left', 'centre', 'right'] as const).map((column) =>
          messageGroupKey(look({ row, column }, 'band')),
        ),
      );
      expect(keys.size, row).toBe(1);
    }
    expect(
      groups([
        message('left', look({ row: 'bottom', column: 'left' }, 'band')),
        message('centre', look({ row: 'bottom', column: 'centre' }, 'band')),
      ]),
    ).toEqual(['bottom-band']);
  });

  it('keeps boxes in their own column, and a box apart from a band', () => {
    expect(
      groups([
        message('band', look({ row: 'bottom', column: 'centre' }, 'band')),
        message('box', look({ row: 'bottom', column: 'centre' }, 'box')),
        message('none', look({ row: 'bottom', column: 'centre' }, 'none')),
        message('right', look({ row: 'bottom', column: 'right' }, 'box')),
      ]),
    ).toEqual(['bottom-band', 'bottom-centre-box', 'bottom-right-box']);
  });
});
