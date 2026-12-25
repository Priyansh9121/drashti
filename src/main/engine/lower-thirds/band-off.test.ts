import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState, type MessageItem } from '../../../shared/engine/state';
import { DEFAULT_MESSAGE_LOOK } from '../../../shared/messages-and-timers/message-look';
import { reduce } from '../show/reducer';

/*
 * alpha.27 (ui-output12, the A wave): when the standard messages' band goes, the engine says when by its clock
 * (`standardBandOff`), as it says when a message with its own look went: a lower third on air moves back down from then,
 * the same frame on every screen. Only when the band goes altogether: its last message with the standard look taken
 * off, by Take off, Clear messages or its time up.
 */

const standard = (id: string): MessageItem => ({ id, text: `Placeholder ${id}` });
const own = (id: string): MessageItem => ({ ...standard(id), look: { ...DEFAULT_MESSAGE_LOOK } });

function up(...messages: MessageItem[]): EngineState {
  return messages.reduce<EngineState>(
    (state, message) => reduce(state, { type: 'message/show', message, at: 1_000 }),
    initialEngineState(),
  );
}

describe('when the standard messages’ band goes', () => {
  it('is said when its last message is taken off, by the engine’s clock', () => {
    const state = reduce(up(standard('a')), { type: 'message/hide', messageId: 'a', at: 5_000 });
    expect(state.layers.messages).toEqual([]);
    expect(state.standardBandOff).toBe(5_000);
  });

  it('is not said while another standard message keeps the band up, nor for a message with its own look', () => {
    expect(
      reduce(up(standard('a'), standard('b')), { type: 'message/hide', messageId: 'a', at: 5_000 })
        .standardBandOff,
    ).toBeUndefined();
    expect(
      reduce(up(standard('a'), own('b')), { type: 'message/hide', messageId: 'b', at: 5_000 })
        .standardBandOff,
    ).toBeUndefined();
    // The band's last message going while one with its own look stays: the band has gone.
    expect(
      reduce(up(standard('a'), own('b')), { type: 'message/hide', messageId: 'a', at: 5_000 })
        .standardBandOff,
    ).toBe(5_000);
  });

  it('is said when Clear messages takes the band off, and when its time is up (its own time)', () => {
    expect(
      reduce(up(standard('a')), { type: 'layer/clear', layer: 'messages', at: 6_000 }).standardBandOff,
    ).toBe(6_000);
    // Its time up: the engine takes it off at its `until`.
    expect(
      reduce(up(standard('a')), { type: 'message/hide', messageId: 'a', at: 7_000 }).standardBandOff,
    ).toBe(7_000);
  });

  it('is said when the band’s last standard message is given a look of its own while up (alpha.27, A wave)', () => {
    // It leaves the band for a place of its own: the band has gone, so a lower third moves back down from then.
    expect(
      reduce(up(standard('a')), { type: 'message/show', message: own('a'), at: 8_000 }).standardBandOff,
    ).toBe(8_000);
    // Not while another standard message keeps the band up, nor for an update keeping the standard look, nor for a
    // new message with its own look, nor with no time.
    expect(
      reduce(up(standard('a'), standard('b')), { type: 'message/show', message: own('a'), at: 8_000 })
        .standardBandOff,
    ).toBeUndefined();
    expect(
      reduce(up(standard('a')), {
        type: 'message/show',
        message: { ...standard('a'), text: 'Placeholder changed' },
        at: 8_000,
      }).standardBandOff,
    ).toBeUndefined();
    expect(
      reduce(up(standard('a')), { type: 'message/show', message: own('b'), at: 8_000 }).standardBandOff,
    ).toBeUndefined();
    expect(
      reduce(up(standard('a')), { type: 'message/show', message: own('a') }).standardBandOff,
    ).toBeUndefined();
  });

  it('is not said with no time (a window’s request), nor by Clear all, which takes everything off at once', () => {
    expect(
      reduce(up(standard('a')), { type: 'message/hide', messageId: 'a' }).standardBandOff,
    ).toBeUndefined();
    expect(reduce(up(standard('a')), { type: 'layers/clearAll' }).standardBandOff).toBeUndefined();
  });
});
