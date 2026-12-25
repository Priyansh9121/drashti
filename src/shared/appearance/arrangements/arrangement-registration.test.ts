import { describe, expect, it } from 'vitest';
import approved from '../colours/approved-arrangements-i-p.v1.json';
import { A_H_ARRANGEMENT_IDS, ARRANGEMENT_IDS } from './arrangements';
import { DRAFT_ARRANGEMENTS } from '../combinations/combination-manifest';
import pinnedR5 from '../combinations/combination-manifest.v3-r5.json';
import {
  APPROVED_ARRANGEMENT_IDS,
  expansionColourContext,
  expansionRegistration,
  isApprovedArrangementId,
  parseExpansionRegistrationContract,
} from './arrangement-registration';

const baseline = ['console', 'night', 'daylight', 'mirror', 'slides-first', 'studio', 'big-live', 'cue-list'];
const additions = [
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
];
const throughT = ['cross-desk', 'inner-spine', 'broadcast-bridge', 'paired-bays'];
const copy = () => structuredClone(approved);
function entry(value: ReturnType<typeof copy>, index = 0) {
  const item = value.registrations[index];
  if (!item) throw new Error('The test requires its declared registration fixture.');
  return item;
}

describe('approved I-P registration independent of pinned A-H colour acceptance', () => {
  it('publishes exactly twenty colour-contract IDs while preserving the immutable A-H reference and r5 lists', () => {
    expect(APPROVED_ARRANGEMENT_IDS).toEqual([...baseline, ...additions, ...throughT]);
    expect(A_H_ARRANGEMENT_IDS).toEqual(baseline);
    expect(ARRANGEMENT_IDS).toEqual([...baseline, ...additions, ...throughT]);
    expect(DRAFT_ARRANGEMENTS).toEqual([...baseline, ...additions, ...throughT]);
    expect(Object.keys(pinnedR5.arrangements)).toEqual(baseline);
  });

  it('recognizes every approved ID and rejects density, colour, future and malformed identities', () => {
    for (const id of [...baseline, ...additions]) expect(isApprovedArrangementId(id), id).toBe(true);
    for (const id of [
      'saral',
      'black',
      'night-studio',
      'future-layout',
      'Companion-desk',
      'reading-desk ',
      '../video-watch',
      '__proto__',
      null,
      {},
      [],
    ])
      expect(isApprovedArrangementId(id), typeof id === 'string' ? id : typeof id).toBe(false);
  });

  it('returns independent deeply immutable contracts without dropping approved geometry', () => {
    const input = copy();
    const result = parseExpansionRegistrationContract(input);
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.registrations)).toBe(true);
    expect(Object.isFrozen(result.registrations[0]?.geometry.cols1024)).toBe(true);
    entry(input).geometry.cols1024[0] = 1;
    expect(result.registrations[0]?.geometry.cols1024[0]).toBe(236);
  });

  it.each([
    ['companion-desk', [236, 480, 250, 58], 513, true, 'top', 'left', 0],
    ['reading-desk', [384, 352, 288], 513, false, 'right', 'left', 0],
    ['media-workbench', [236, 238, 250, 300], 513, true, 'top', 'left', 0],
    ['laptop-deck', [224, 550, 250], 513, true, 'top', 'left', 0],
    ['lyrics-desk', [236, 446, 284, 58], 513, false, 'top', 'left', 0],
    ['video-watch', [224, 492, 250, 58], 513, true, 'top', 'left', 0],
    ['stage-cues', [300, 280, 386, 58], 549, false, 'top', 'right', 1],
    ['room-to-read', [288, 366, 312, 58], 513, false, 'top', 'left', 0],
  ] as const)(
    'preserves %s slots, list-column floor and actual colour grounds',
    (id, columns, listHeight, side, chipZone, wallpaperZone, listColumn) => {
      const registration = expansionRegistration(id);
      expect(registration).toMatchObject({ id, letter: String.fromCharCode(73 + additions.indexOf(id)) });
      const { geometry } = registration;
      const fixedWidth = geometry.cols1024.reduce<number>(
        (sum, track) => sum + (typeof track === 'number' ? track : 0),
        0,
      );
      expect(geometry.cols1024.map((track) => (track === '1fr' ? 1024 - fixedWidth : track))).toEqual(
        columns,
      );
      const fixedHeight = geometry.rows.reduce<number>(
        (sum, track) => sum + (typeof track === 'number' ? track : 0),
        0,
      );
      const height = geometry.areas.reduce(
        (sum, row, index) =>
          row.split(' ').includes('left')
            ? sum + (geometry.rows[index] === '1fr' ? 645 - fixedHeight : Number(geometry.rows[index]))
            : sum,
        0,
      );
      expect(height).toBe(listHeight);
      expect(expansionColourContext(id)).toMatchObject({
        side,
        chipZone,
        wallpaperZone,
        listColumn,
        openToolZone: side ? 'side' : 'right',
      });
      expect(Object.isFrozen(registration.geometry.areas)).toBe(true);
    },
  );

  it.each(['console', 'black', 'stage-cues ', 'future-layout', '__proto__', null, {}])(
    'refuses an unknown expansion lookup: %s',
    (id) => {
      expect(() => expansionRegistration(id)).toThrow();
      expect(() => expansionColourContext(id)).toThrow();
    },
  );

  it.each([
    [
      'missing registration',
      (value: ReturnType<typeof copy>) => {
        value.registrations.pop();
      },
    ],
    [
      'reordered registrations',
      (value: ReturnType<typeof copy>) => {
        value.registrations.reverse();
      },
    ],
    [
      'duplicate identity',
      (value: ReturnType<typeof copy>) => {
        value.registrations[1] = structuredClone(entry(value));
      },
    ],
    [
      'unapproved identity',
      (value: ReturnType<typeof copy>) => {
        entry(value).id = 'future-layout';
      },
    ],
    [
      'changed approved name',
      (value: ReturnType<typeof copy>) => {
        entry(value).name = 'A different desk';
      },
    ],
    [
      'changed row track',
      (value: ReturnType<typeof copy>) => {
        entry(value).geometry.rows[0] = 55;
      },
    ],
    [
      'changed sound host',
      (value: ReturnType<typeof copy>) => {
        entry(value).geometry.soundArea = 'right';
      },
    ],
    [
      'foreign grid cell',
      (value: ReturnType<typeof copy>) => {
        entry(value).geometry.areas[1] = 'left middle peer rail';
      },
    ],
  ])('rejects %s instead of silently registering a near variant', (_name, change) => {
    const input = copy();
    change(input);
    expect(() => parseExpansionRegistrationContract(input)).toThrow();
  });

  it.each([
    null,
    [],
    {},
    { ...copy(), version: 2 },
    { ...copy(), borrowedCatalogue: 'console' },
    {
      ...copy(),
      registrations: [{ ...copy().registrations[0], tokens: {} }, ...copy().registrations.slice(1)],
    },
    {
      ...copy(),
      registrations: [{ ...copy().registrations[0], approval: 'pending' }, ...copy().registrations.slice(1)],
    },
  ])('strictly rejects malformed or extra registration data', (input) => {
    expect(() => parseExpansionRegistrationContract(input)).toThrow();
  });
});
