import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS, DEFAULT_ARRANGEMENT, arrangementOrDefault, isArrangementId } from './arrangements';

const ids = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
  'cross-desk',
  'inner-spine',
  'broadcast-bridge',
  'paired-bays',
];

describe('the separate twenty-arrangement selection contract', () => {
  it('publishes exactly the canonical ordered arrangement ids and Console first-run setting', () => {
    expect(ARRANGEMENT_IDS).toEqual(ids);
    expect(DEFAULT_ARRANGEMENT).toBe('console');
  });

  it('preserves every valid arrangement without borrowing another arrangement setting', () => {
    for (const id of ids) {
      expect(isArrangementId(id), id).toBe(true);
      expect(arrangementOrDefault(id), id).toBe(id);
    }
  });

  it('rejects density, combination and malformed ids and reads an invalid setting as Console', () => {
    for (const value of [
      'saral',
      'ek',
      'rekha',
      'night-studio',
      'daylight-bands',
      'Console',
      ' console',
      'console ',
      '',
      '__proto__',
      'studio\u0000',
      'your-layout',
      'custom-layout',
      null,
      undefined,
      1,
      {},
      [],
    ]) {
      const label = typeof value === 'string' ? value : typeof value;
      expect(isArrangementId(value), label).toBe(false);
      expect(arrangementOrDefault(value), label).toBe('console');
    }
  });
});
