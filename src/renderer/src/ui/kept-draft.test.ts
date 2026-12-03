import { describe, expect, it } from 'vitest';
import { emptyOnceKept } from './kept-draft';

/*
 * A typed draft is emptied only once it is kept (pairsafe27 SHOULD-3). An address typed in Events out, a caption word
 * and a word left out of captions were emptied as they were sent, before the answer: refused (an address Drashti
 * cannot send to, a list it could not keep) or failed on the way, the words typed were gone with the reason shown.
 * Placeholder words and addresses only.
 */

interface Answer {
  ok: boolean;
}

/** What the field holds after the answer, from `now` (what it held when the answer came). */
async function after(answer: Promise<Answer>, sent: string, now: string): Promise<string> {
  let field = now;
  await emptyOnceKept(
    answer,
    sent,
    (r) => r.ok,
    (next) => {
      field = next(field);
    },
  );
  return field;
}

describe('a typed draft sent to be kept', () => {
  const SENT = 'http://192.0.2.10:5678/placeholder-hook';

  it('is emptied once it is kept', async () => {
    expect(await after(Promise.resolve({ ok: true }), SENT, SENT)).toBe('');
  });

  it('stays as it is when anything was typed meanwhile, even once kept', async () => {
    expect(await after(Promise.resolve({ ok: true }), SENT, `${SENT}-2`)).toBe(`${SENT}-2`);
    expect(await after(Promise.resolve({ ok: true }), SENT, '')).toBe('');
  });

  it('stays as typed when it is refused', async () => {
    expect(await after(Promise.resolve({ ok: false }), SENT, SENT)).toBe(SENT);
  });

  it('stays as typed when the answer fails on the way, and settles without throwing', async () => {
    expect(await after(Promise.reject(new Error('placeholder: no answer')), SENT, SENT)).toBe(SENT);
  });
});

describe('the dialogs that keep a typed draft (pairsafe27 SHOULD-3)', () => {
  // Their own code, as text: none empties its field as it sends, each empties it only once kept.
  const files = import.meta.glob<string>(
    [
      '../events/EventsOutDialog.tsx',
      '../captions/CaptionWordsDialog.tsx',
      '../captions/CaptionCleanDialog.tsx',
    ],
    { query: '?raw', import: 'default', eager: true },
  );

  it.each([
    ['../events/EventsOutDialog.tsx', 'setUrl'],
    ['../captions/CaptionWordsDialog.tsx', 'setTyped'],
    ['../captions/CaptionCleanDialog.tsx', 'setTyped'],
  ])('%s empties its draft only once it is kept', (file, setter) => {
    const text = files[file] ?? '';
    expect(text, 'the dialog is read').not.toBe('');
    expect(text, 'never emptied as it is sent').not.toContain(`${setter}('')`);
    expect(text, 'emptied once kept').toMatch(new RegExp(`emptyOnceKept\\([^;]*, ${setter}\\)`));
  });

  it('Events out sends one address at a time: Add waits for the answer, as the field still holds it', () => {
    const text = files['../events/EventsOutDialog.tsx'] ?? '';
    expect(text).toMatch(/if \(sending\) return;/);
    expect(text).toMatch(/disabled=\{sending \|\| url\.trim\(\) === ''\}/);
  });
});
