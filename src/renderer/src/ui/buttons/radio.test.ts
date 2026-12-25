import type { KeyboardEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { onePress, radioKeys } from './radio';

/* The keys of a group of choices: an arrow, Home or End chooses and focuses; held down, where that is written, once. */

const CHOICES = ['one', 'two', 'three'] as const;

/** The key pressed, and then repeated as a held one is; what it chose, what it focused, and how often it was stopped. */
function hold(key: string, keys: (e: KeyboardEvent<HTMLElement>) => void, focused: string[], repeats = 5) {
  const preventDefault = vi.fn();
  const buttons = CHOICES.map((choice) => ({ focus: () => focused.push(choice) }));
  for (let i = 0; i <= repeats; i++)
    keys({
      key,
      repeat: i > 0,
      preventDefault,
      currentTarget: { querySelectorAll: () => buttons },
    } as unknown as KeyboardEvent<HTMLElement>);
  return preventDefault.mock.calls.length;
}

describe('onePress', () => {
  it.each([
    ['ArrowRight', 'two'],
    ['ArrowDown', 'two'],
    ['ArrowLeft', 'three'],
    ['ArrowUp', 'three'],
    ['Home', 'one'],
    ['End', 'three'],
  ])('%s held down is one choice, and the page never scrolls under it', (key, choice) => {
    const [chosen, focused]: [string[], string[]] = [[], []];
    const keys = onePress(radioKeys(CHOICES, 'one', (next) => chosen.push(next)));
    expect(hold(key, keys, focused)).toBe(6);
    expect(chosen).toEqual([choice]);
    expect(focused).toEqual([choice]);
  });

  it('leaves every other key as it is, held or not', () => {
    const keys = vi.fn();
    expect(hold('Tab', onePress(keys), [])).toBe(0);
    expect(keys).toHaveBeenCalledTimes(6);
  });
});
