import { expect, it } from 'vitest';
import { ownWindowWords } from './own-window-words';

it('says that what was typed is gone with the page, where words are typed', () => {
  expect(ownWindowWords({ window: 'Messages window', kind: 'crashed' })).toBe(
    'The Messages window stopped by itself and opens again. Anything typed in it and not saved is gone.',
  );
  expect(ownWindowWords({ window: 'window for Zoom', kind: 'crashed' })).toBeNull();
});

it('says that a window given up on stays empty, and what to do; nothing of a screen or of what goes well', () => {
  expect(ownWindowWords({ window: 'window for Zoom', kind: 'gave-up' })).toBe(
    'The window for Zoom keeps stopping by itself, and stays empty now. Open it again to go on.',
  );
  expect(ownWindowWords({ window: 'output "Placeholder hall"', kind: 'gave-up' })).toBeNull();
  expect(ownWindowWords({ window: 'Messages window', kind: 'reloaded' })).toBeNull();
});
