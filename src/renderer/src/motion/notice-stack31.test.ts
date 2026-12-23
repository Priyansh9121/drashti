import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { comeInOrder31, moreWords31 } from './notice-stack31';

const css = readFileSync(join(__dirname, 'notice-stack31.css'), 'utf8');

/** The deciding parts of the notices' stack. The app itself is driven in tests/e2e/a31-stack.spec.ts. */
describe('which notice stands in front', () => {
  it('is the newest: what came together is drawn newest first, and goes in oldest first', () => {
    expect(comeInOrder31(['c', 'b', 'a'], () => false)).toEqual(['a', 'b', 'c']);
  });

  it('is one that waits for the operator, of several that came together', () => {
    expect(comeInOrder31(['told 2', 'try again', 'told 1'], (one) => one === 'try again')).toEqual([
      'told 1',
      'told 2',
      'try again',
    ]);
    expect(comeInOrder31(['again 2', 'told', 'again 1'], (one) => one !== 'told')).toEqual([
      'told',
      'again 1',
      'again 2',
    ]);
  });

  it('says in plain words how many wait', () => {
    expect(moreWords31(1)).toBe('1 more');
    expect(moreWords31(2)).toBe('2 more');
    expect(moreWords31(1204)).toBe('1,204 more');
  });
});

describe('the sheet the cards lie by', () => {
  it('hides those behind from the eye alone, never from the keyboard or from reading out', () => {
    const from = css.indexOf('@container style(--open31: 0)');
    // Up to the button that says how many wait, which is no notice.
    const to = css.indexOf('\n[data-stack-pill31] {');
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const folded = css.slice(from, to);
    expect(folded).toContain("[data-stand31='behind']");
    expect(folded).not.toMatch(/display:\s*none|visibility/u);
  });

  it('opens at once for the keyboard, and moves nothing for it or where the script does not say so', () => {
    expect(css).toMatch(/:focus\) \{\s*--open31: 1;\s*--home31: 0;\s*transition: none;/u);
    const moving = css.indexOf('body:not([data-by-key]) [data-moves31] [data-stand31] {');
    expect(moving).toBeGreaterThan(0);
    // Before it, only the two waits; what travels is said after.
    expect(css.slice(0, moving)).not.toMatch(/animation:|transition:[^;]*(?:translate|scale|transform)/u);
  });

  it('lies right with no number on the front card, whose own style stays clean', () => {
    expect(css).toContain('var(--nth31, 0)');
    expect(css).not.toContain('var(--nth31)');
  });
});
