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

/*
 * A deck's linked video or sound in a folder macOS mounts from another computer when it is opened (security PATH-4,
 * review2 N05): /net/<host>/… (automount's -hosts map) or /Network/… (its -fstab servers). Never looked at, as a
 * share is not: a file of its name beside the deck is used. Hosts are made of words here.
 */

const HOST = ['placeholder', 'host'].join('-');

describe('a deck’s link to a folder macOS mounts from another computer (security PATH-4, review2 N05)', () => {
  it('is never looked at: a file of its name beside the deck is used', async () => {
    for (const link of [
      `/net/${HOST}/share/clip.mp4`,
      `/NET/${HOST}/share/clip.mp4`,
      `/Network/Servers/${HOST}/clip.mp4`,
      `/Users/../net/${HOST}/clip.mp4`,
      `file:///net/${HOST}/share/clip.mp4`,
      `${'../'.repeat(64)}net/${HOST}/clip.mp4`,
    ]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, deckDir), link).toBe(join(deckDir, 'clip.mp4'));
      expect(realPlaceAsync, link).not.toHaveBeenCalled();
    }
  });

  it('while a folder of that name anywhere else is looked at as before', async () => {
    expect(await followLink('/Users/placeholder/net/clip.mp4', deckDir)).toBe(join(deckDir, 'clip.mp4'));
    expect(realPlaceAsync).toHaveBeenCalledTimes(1);
  });
});
