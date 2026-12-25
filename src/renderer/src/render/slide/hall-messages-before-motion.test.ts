import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MessageItem } from '../../../../shared/engine/state';
import { DEFAULT_MESSAGE_LOOK } from '../../../../shared/messages-and-timers/message-look';
import { engineNow, holdClock } from '../timer/clock';
import { HallMessages } from './HallMessages';

/*
 * A message shown before what it moves with has loaded (message-motion-load.ts), or on a node or a phone that cannot
 * load it: up at once, whole and at rest. Placeholder words.
 */

vi.mock('../lower-third/lower-third-drawing-now', () => ({ useMessageMotion: () => null }));

const letters: MessageItem = {
  id: 'message:one',
  text: 'Placeholder [Lunch] now',
  parts: [
    { kind: 'text', text: 'Placeholder ' },
    { kind: 'samvat', lang: 'en' },
    { kind: 'text', text: ' now' },
  ],
  look: { ...DEFAULT_MESSAGE_LOOK, animation: 'letters-up-steady', color: '#fde68a' },
};
const drawn = (up: MessageItem[], leaving: { message: MessageItem; at: number }[] = []) =>
  renderToStaticMarkup(
    createElement(HallMessages, {
      messages: up,
      leaving,
      timers: [],
      canvas: { width: 1920, height: 1080 },
    }),
  );

afterEach(() => {
  holdClock(null);
});

describe('a message with a look, before its movement has loaded', () => {
  it('stands whole at once, in the very moment it goes up', () => {
    holdClock(1_000);
    const html = drawn([{ ...letters, shownAt: engineNow() }]);
    expect(html).toContain('data-phase="still"');
    expect(html).toContain('data-animation="letters-up-steady"');
    expect(html).toContain('Placeholder ');
    expect(html).toContain(' now');
    expect(html).not.toMatch(/opacity|transform|data-message-unit/u);
  });

  it('is gone as it is taken off', () => {
    holdClock(1_000);
    expect(drawn([], [{ message: letters, at: 1_000 }])).not.toContain('Placeholder');
  });
});
