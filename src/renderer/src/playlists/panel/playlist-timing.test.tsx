import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import type * as Waits from '../../ui/numbers/Waiting';
import { PlaylistTiming } from './PlaylistTiming';

const wait = vi.hoisted(() => ({ long: false }));
vi.mock('../../ui/numbers/Waiting', async (load) => ({
  ...(await load<typeof Waits>()),
  useLongWait: () => wait.long,
}));
afterEach(() => {
  wait.long = false;
});

const picture = { id: 'a', kind: 'media', media: 'image', mediaId: 'm', label: 'Placeholder' };
const says = (unread: 'reading' | 'failed' | null, items: object[] = []) =>
  renderToStaticMarkup(
    createElement(PlaylistTiming, { playlistId: 'p', items: items as PlaylistItemInfo[], unread }),
  )
    .replaceAll(/<[^>]+>/gu, '')
    .replaceAll('\u00a0', '(room)');

it('says how many rows a playlist has once they are read: until then its line is kept, and says Reading… only when that takes long', () => {
  expect(says('reading')).toBe('(room)');
  wait.long = true;
  expect(says('reading')).toBe('Reading…');
  // Not read at all: the list itself says so, with Try again.
  expect(says('failed')).toBe('(room)');
  expect(says(null)).toBe('0 rows');
  expect(says(null, [picture])).toBe('1 row');
});
