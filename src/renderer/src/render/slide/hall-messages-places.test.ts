import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MessageItem } from '../../../../shared/engine/state';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from '../../../../shared/messages-and-timers/message-look';
import { HallMessages, messageGroupKey, messageGroupStyle } from './HallMessages';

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

  it('puts the bands let go at one height in one place, wherever across; boxes stay where each was let go', () => {
    const dragged = (x: number, behind: MessageLook['behind']) => look({ x, y: 0.3 }, behind);
    expect(messageGroupKey(dragged(0.2, 'band'))).toBe(messageGroupKey(dragged(0.7, 'band')));
    expect(messageGroupKey(dragged(0.2, 'box'))).not.toBe(messageGroupKey(dragged(0.7, 'box')));
    expect(messageGroupKey(dragged(0.2, 'band'))).not.toBe(messageGroupKey(dragged(0.2, 'box')));
    expect(groups([message('one', dragged(0.2, 'band')), message('two', dragged(0.7, 'band'))])).toHaveLength(
      1,
    );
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

describe('where a group of messages goes, clear of the bands', () => {
  const clear = (lift: number, drop: number, top: number, bottom: number) => ({
    lift,
    drop,
    bands: { top, bottom },
  });

  it('puts a box along the bottom above the standard band and its row’s bands, as tall as they are drawn', () => {
    // A two-line standard band (182 px) and a bottom band of messages (110 px): the box 5% above both.
    expect(
      messageGroupStyle(look({ row: 'bottom', column: 'right' }, 'box'), CANVAS, clear(182, 0, 0, 110)),
    ).toMatchObject({ bottom: 54 + 182 + 110, right: 96 });
    // The row's band itself sits on the standard band.
    expect(
      messageGroupStyle(look({ row: 'bottom', column: 'left' }, 'band'), CANVAS, clear(182, 0, 0, 110)),
    ).toMatchObject({ bottom: 182, left: 0, right: 0 });
  });

  it('puts a box along the top below the standard band there (over a lower third) and its row’s bands', () => {
    expect(
      messageGroupStyle(look({ row: 'top', column: 'left' }, 'none'), CANVAS, clear(0, 116, 90, 0)),
    ).toMatchObject({ top: 54 + 116 + 90, left: 96 });
    expect(
      messageGroupStyle(look({ row: 'top', column: 'centre' }, 'band'), CANVAS, clear(0, 116, 90, 0)),
    ).toMatchObject({ top: 116 });
  });

  it('leaves the middle row and a dragged place as their look puts them', () => {
    const middle = look({ row: 'middle', column: 'centre' }, 'box');
    expect(messageGroupStyle(middle, CANVAS, clear(182, 116, 90, 110))).toEqual(
      messageGroupStyle(middle, CANVAS, clear(0, 0, 0, 0)),
    );
    const dragged = look({ x: 0.3, y: 0.6 }, 'box');
    expect(messageGroupStyle(dragged, CANVAS, clear(182, 116, 90, 110))).toMatchObject({
      left: 576,
      top: 648,
    });
  });
});
