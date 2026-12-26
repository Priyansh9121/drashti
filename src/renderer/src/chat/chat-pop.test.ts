import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../../shared/phones/chat';
import { CHAT_OPERATOR_ID, CHAT_OPERATOR_NAME } from '../../../shared/phones/chat';
import { REPORT_PRIVATE_ATTR } from '../../../shared/help/report-private';
import {
  arrivals,
  CHAT_POP_CHARS,
  CHAT_POP_FADE_TOKEN,
  CHAT_POP_MS,
  type ChatPop,
  popAfter,
  popChangesAt,
  popHeld,
  popPhase,
  popText,
  popWords,
} from './chat-pop';
import { ChatPopView } from './ChatPop';

/*
 * The chat's popup in the operator window (alpha.24, QA24-CHATPOP-1; the owner: "if a chat comes, it should pop up in
 * drashti app in desktop, that there is a chat from this person saying this"): which messages pop up (others', new
 * since the window last heard; never the operator's own, never what was there as the window opened), a newer one
 * replacing it with "and N more", its 10 s and its fade (none with reduced motion), the message cut to 2 lines, and
 * its markup: a polite status a screen reader hears, nothing the keyboard lands on, blanked in Report a Problem's
 * picture. Placeholder names and words only.
 */

const from = (id: string, name: string) => ({ id, name });
const A = from('phone-a', 'Placeholder Sender');
const B = from('phone-b', 'Placeholder Other');
const ME = from(CHAT_OPERATOR_ID, CHAT_OPERATOR_NAME);

let n = 0;
const message = (who: { id: string; name: string }, text: string): ChatMessage => {
  n += 1;
  return { id: `m${String(n)}`, at: '2026-11-27T10:00:00.000Z', from: who, text };
};

const T0 = 1_000_000;
/** The popup uses the shorter operator exit token (transient-motion.test.ts holds its budget). */
const FADE = 100;

describe('which messages pop up', () => {
  it('none from the first view: what was in the chat as the window opened is no news', () => {
    expect(
      arrivals(
        null,
        [message(A, 'Placeholder old one'), message(B, 'Placeholder old two')],
        CHAT_OPERATOR_ID,
      ),
    ).toEqual([]);
  });

  it('others’ new messages, oldest first; the operator’s own never', () => {
    const old = message(A, 'Placeholder old');
    const mine = message(ME, 'Placeholder from the operator');
    const one = message(A, 'Placeholder new one');
    const two = message(B, 'Placeholder new two');
    expect(arrivals([old], [old, one, mine, two], CHAT_OPERATOR_ID)).toEqual([one, two]);
    expect(arrivals([old], [old, mine], CHAT_OPERATOR_ID)).toEqual([]);
  });

  it('none from the same messages again, from Clear chat, or from the day’s oldest dropping off the front', () => {
    const one = message(A, 'Placeholder one');
    const two = message(B, 'Placeholder two');
    const three = message(A, 'Placeholder three');
    expect(arrivals([one, two], [one, two], CHAT_OPERATOR_ID)).toEqual([]);
    expect(arrivals([one, two], [], CHAT_OPERATOR_ID)).toEqual([]);
    // The day's 300 kept: the oldest goes as a new one comes; only the new one pops up.
    expect(arrivals([one, two], [two, three], CHAT_OPERATOR_ID)).toEqual([three]);
  });
});

describe('a newer message replaces it, and while several come it says how many more', () => {
  it('the first: no more, up from now', () => {
    const one = message(A, 'Placeholder one');
    expect(popAfter(null, [one], T0, FADE)).toEqual({ message: one, more: 0, at: T0 });
  });

  it('a newer one while it is up replaces it, counting the one it replaced; again, two more', () => {
    const one = message(A, 'Placeholder one');
    const two = message(B, 'Placeholder two');
    const three = message(A, 'Placeholder three');
    const first = popAfter(null, [one], T0, FADE);
    const second = popAfter(first, [two], T0 + 3000, FADE);
    expect(second).toEqual({ message: two, more: 1, at: T0 + 3000 });
    expect(popAfter(second, [three], T0 + 4000, FADE)).toEqual({ message: three, more: 2, at: T0 + 4000 });
  });

  it('several in one change: the newest shows, the others counted', () => {
    const one = message(A, 'Placeholder one');
    const two = message(B, 'Placeholder two');
    const three = message(A, 'Placeholder three');
    expect(popAfter(null, [one, two, three], T0, FADE)).toEqual({ message: three, more: 2, at: T0 });
  });

  it('one coming as it fades still counts the one it replaces; once it has gone, the count starts again', () => {
    const one = message(A, 'Placeholder one');
    const two = message(B, 'Placeholder two');
    const first = popAfter(null, [one], T0, FADE);
    expect(popAfter(first, [two], T0 + CHAT_POP_MS + 10, FADE)?.more).toBe(1);
    expect(popAfter(first, [two], T0 + CHAT_POP_MS + FADE, FADE)?.more).toBe(0);
    // With reduced motion there is no fade: gone at 10 s.
    expect(popAfter(first, [two], T0 + CHAT_POP_MS, 0)?.more).toBe(0);
  });

  it('nothing new: the popup as it was', () => {
    const first = popAfter(null, [message(A, 'Placeholder one')], T0, FADE);
    expect(popAfter(first, [], T0 + 1000, FADE)).toBe(first);
    expect(popAfter(null, [], T0, FADE)).toBeNull();
  });
});

describe('it stays about 10 s, then fades (no fade with reduced motion)', () => {
  const pop: ChatPop = { message: message(A, 'Placeholder words'), more: 0, at: T0 };

  it('up for 10 s, fading for a moment after, then gone', () => {
    expect(CHAT_POP_MS).toBe(10_000);
    expect(popPhase(pop, T0, FADE)).toBe('up');
    expect(popPhase(pop, T0 + CHAT_POP_MS - 1, FADE)).toBe('up');
    expect(popPhase(pop, T0 + CHAT_POP_MS, FADE)).toBe('leaving');
    expect(popPhase(pop, T0 + CHAT_POP_MS + FADE - 1, FADE)).toBe('leaving');
    expect(popPhase(pop, T0 + CHAT_POP_MS + FADE, FADE)).toBe('gone');
    expect(popPhase(null, T0, FADE)).toBe('gone');
    // Set in one place, with the operator transient exit budget.
    expect(CHAT_POP_FADE_TOKEN).toBe('dur-surface-exit');
  });

  it('with reduced motion (or interface motion Off): up for 10 s, then gone at once', () => {
    expect(popPhase(pop, T0 + CHAT_POP_MS - 1, 0)).toBe('up');
    expect(popPhase(pop, T0 + CHAT_POP_MS, 0)).toBe('gone');
  });

  it('when it next changes, for the window’s one timer', () => {
    expect(popChangesAt(pop, T0, FADE)).toBe(T0 + CHAT_POP_MS);
    expect(popChangesAt(pop, T0 + CHAT_POP_MS, FADE)).toBe(T0 + CHAT_POP_MS + FADE);
    expect(popChangesAt(pop, T0 + CHAT_POP_MS + FADE, FADE)).toBeNull();
    expect(popChangesAt(pop, T0 + 2000, 0)).toBe(T0 + CHAT_POP_MS);
    expect(popChangesAt(pop, T0 + CHAT_POP_MS, 0)).toBeNull();
    expect(popChangesAt(null, T0, FADE)).toBeNull();
  });
});

describe('it waits while it is pointed at (alpha.31), as the Undo line does', () => {
  const pop: ChatPop = { message: message(A, 'Placeholder words'), more: 0, at: T0 };
  const held = popHeld(pop, true, T0 + 4000);

  it('stays up however long the pointer rests on it, and no timer runs', () => {
    expect(popPhase(held, T0 + 60_000, FADE)).toBe('up');
    expect(popChangesAt(held, T0 + 60_000, FADE)).toBeNull();
    expect(popHeld(held, true, T0 + 5000), 'the pointer moving on it changes nothing').toBe(held);
    expect(popHeld(pop, false, T0 + 5000), 'nor one that leaves without having held it').toBe(pop);
    expect(popHeld(null, true, T0)).toBeNull();
  });

  it('left, it goes on with what it had, and at least 2 s', () => {
    expect(popChangesAt(popHeld(held, false, T0 + 60_000), T0 + 60_000, FADE)).toBe(T0 + 66_000);
    const late = popHeld(popHeld(pop, true, T0 + 9900), false, T0 + 20_000);
    expect(popChangesAt(late, T0 + 20_000, FADE)).toBe(T0 + 22_000);
  });

  it('a newer message in its place is held too, with all its own time after', () => {
    const next = popAfter(held, [message(B, 'Placeholder newer')], T0 + 30_000, FADE);
    expect(next?.more).toBe(1);
    expect(popPhase(next, T0 + 90_000, FADE)).toBe('up');
    expect(popChangesAt(popHeld(next, false, T0 + 90_000), T0 + 90_000, FADE)).toBe(T0 + 100_000);
  });
});

describe('its words: “Chat from <name>: <message>”, the message cut to 2 lines and “…”', () => {
  it('who and what, and “and N more” only when more came', () => {
    const one: ChatPop = { message: message(A, 'Placeholder hello'), more: 0, at: T0 };
    expect(popWords(one)).toEqual({
      from: 'Chat from Placeholder Sender:',
      text: 'Placeholder hello',
      more: null,
    });
    expect(popWords({ ...one, more: 1 }).more).toBe('and 1 more');
    expect(popWords({ ...one, more: 3 }).more).toBe('and 3 more');
  });

  it('two lines kept whole; a third cut, with “…”', () => {
    expect(popText('Placeholder line one\nPlaceholder line two')).toBe(
      'Placeholder line one\nPlaceholder line two',
    );
    expect(popText('Placeholder line one\nPlaceholder line two\nPlaceholder line three')).toBe(
      'Placeholder line one\nPlaceholder line two…',
    );
  });

  it('a long one cut to what two lines hold, with “…”, never inside a letter or an emoji', () => {
    const long = 'Placeholder words '.repeat(30);
    const cut = popText(long);
    expect(cut.length).toBeLessThanOrEqual(CHAT_POP_CHARS);
    expect(cut.endsWith('…')).toBe(true);
    expect(long.startsWith(cut.slice(0, -1).trimEnd())).toBe(true);
    // An emoji with its skin tone just at the cut: kept whole or left out whole.
    const emoji = '👍🏽';
    const at = `${'a'.repeat(CHAT_POP_CHARS - 2)}${emoji} more words`;
    const kept = popText(at).slice(0, -1);
    expect(kept === 'a'.repeat(CHAT_POP_CHARS - 2) || kept.endsWith(emoji)).toBe(true);
    expect(popText('Placeholder short')).toBe('Placeholder short');
  });
});

const render = (pop: ChatPop | null, { leaving = false, still = false } = {}) =>
  renderToStaticMarkup(
    createElement(ChatPopView, { pop, leaving, still, onOpen: () => undefined, onDismiss: () => undefined }),
  );

describe('its markup: heard politely, never on the keyboard’s path, blanked in Report a Problem’s picture', () => {
  const pop: ChatPop = { message: message(A, 'Placeholder <b>words</b> & 👍🏽'), more: 2, at: T0 };

  it('says who and what as text (never markup), and how many more', () => {
    const html = render(pop);
    expect(html).toContain('Chat from <bdi>Placeholder Sender</bdi>:');
    expect(html).toContain('Placeholder &lt;b&gt;words&lt;/b&gt; &amp; 👍🏽');
    expect(html).not.toContain('<b>');
    expect(html).toContain('and 2 more');
    expect(html).toContain('data-testid="chat-pop-dismiss"');
    expect(html).toContain('data-testid="chat-pop-open"');
  });

  it('a polite status, there before anything pops up (a screen reader hears it, the focus never moves)', () => {
    for (const html of [render(null), render(pop)]) {
      expect(html).toMatch(/role="status"/u);
      expect(html).toMatch(/aria-live="polite"/u);
      expect(html).not.toMatch(/aria-modal|autofocus|role="alert"|role="dialog"/iu);
    }
    expect(render(null)).not.toContain('Chat from');
  });

  it('nothing in it the keyboard lands on: its buttons are clicked, never tabbed to', () => {
    const html = render(pop);
    const buttons = html.match(/<button[^>]*>/gu) ?? [];
    expect(buttons).toHaveLength(2);
    for (const b of buttons) expect(b).toContain('tabindex="-1"');
    expect(html).not.toMatch(/tabindex="0"/u);
  });

  it('marked private, so Report a Problem’s picture of the window blanks it', () => {
    expect(render(pop)).toContain(`${REPORT_PRIVATE_ATTR}=""`);
  });

  it('fades as it leaves; with reduced motion it has no fade at all', () => {
    expect(render(pop, { leaving: true })).toMatch(/data-leaving="true"/u);
    expect(render(pop)).not.toMatch(/data-leaving/u);
    expect(render(pop)).toMatch(/transition-opacity/u);
    expect(render(pop, { still: true })).not.toMatch(/transition/u);
  });
});
