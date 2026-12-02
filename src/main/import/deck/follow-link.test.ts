import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Contained from '../../media/contained';
import { followLink } from './deck-import';

/*
 * A deck's linked video or sound on another computer (security PATH-3): never looked at (on Windows that signs in
 * to the share with this user's credentials), only a file of its name beside the deck.
 */

const realPlaceAsync = vi.hoisted(() => vi.fn<typeof Contained.realPlaceAsync>());
vi.mock('../../media/contained', async (importOriginal) => {
  const original = await importOriginal<typeof Contained>();
  realPlaceAsync.mockImplementation(original.realPlaceAsync);
  return { ...original, realPlaceAsync };
});

const dir = mkdtempSync(join(tmpdir(), 'drashti-follow-link-'));
const deckDir = join(dir, 'deck folder');
mkdirSync(deckDir, { recursive: true });
writeFileSync(join(deckDir, 'Beside clip.mp4'), 'placeholder clip');
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  realPlaceAsync.mockClear();
});

describe('a deck’s link to a file on another computer', () => {
  it('is never looked at: a file of its name beside the deck is used', async () => {
    for (const link of [
      '\\\\placeholder-host\\share\\clip.mp4',
      '//placeholder-host/share/clip.mp4',
      'file://placeholder-host/share/clip.mp4',
    ]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, deckDir)).toBe(join(deckDir, 'clip.mp4'));
      expect(realPlaceAsync).not.toHaveBeenCalled();
    }
  });

  it('while a link inside the deck’s folder is still followed', async () => {
    const followed = await followLink('Beside%20clip.mp4', deckDir);
    expect(followed.endsWith('Beside clip.mp4')).toBe(true);
    expect(realPlaceAsync).toHaveBeenCalledTimes(1);
  });
});
