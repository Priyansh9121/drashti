import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import type { RenderSlide } from '../../shared/slides/model';
import { type Db, openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { startupReads } from '../ipc/startup-reads';
import { type PlaylistIpcDeps, registerPlaylistIpc } from './playlist-ipc';

/*
 * F5's NIT 2 (alpha.27, ui3-help-rail's review). The cards' pictures (renderer playlists/rows/card-slides.ts) never ask for
 * a card twice at once: a change whose event comes while a card's answer is on its way asks nothing more for it. That
 * is safe only because main answers firstSlides in one go, as it is asked. An answer read before a write is then sent
 * before that write's event (IPC keeps their order), so the event finds nothing on its way and asks again. This pins
 * that answer as given at once. If it is ever read off the main thread, card-slides must ask again for a card that a
 * change named while its answer was on its way. Placeholder ids.
 */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));

let db: Db;
let read: string[] = [];
const slide = (id: string): RenderSlide => ({
  id: `${id}-first`,
  width: 1920,
  height: 1080,
  background: null,
  elements: [],
});

beforeEach(() => {
  db = openDatabase(':memory:');
  handlers.clear();
  read = [];
  registerPlaylistIpc({
    repo: new PlaylistRepo(db),
    changed: () => undefined,
    fromOperator: () => true,
    opened: () => undefined,
    firstSlide: (id) => {
      read.push(id);
      return id === 'placeholder-gone' ? null : slide(id);
    },
    reads: startupReads(undefined, () => undefined),
  });
});
afterEach(() => db.close());

describe('main’s answer for the cards’ pictures (F5’s NIT 2)', () => {
  it('is given in one go, as it is asked, never as a promise', () => {
    // Each first slide is read without waiting.
    expectTypeOf<ReturnType<PlaylistIpcDeps['firstSlide']>>().toEqualTypeOf<RenderSlide | null>();
    const answer = handlers.get(IPC.playlists.firstSlides)?.({}, ['placeholder-a', 'placeholder-gone']);
    expect(read, 'read as it was asked').toEqual(['placeholder-a', 'placeholder-gone']);
    expect(answer).not.toBeInstanceOf(Promise);
    expect(typeof (answer as { then?: unknown } | undefined)?.then).toBe('undefined');
    expect(answer).toEqual({ 'placeholder-a': slide('placeholder-a'), 'placeholder-gone': null });
  });
});
