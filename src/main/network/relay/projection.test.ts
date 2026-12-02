import { describe, expect, it } from 'vitest';
import type { PresentationDoc } from '../../../shared/library';
import type { PlaylistItemInfo, PlaylistNode } from '../../../shared/playlists';
import {
  projectRelayItems,
  projectRelayPlaylists,
  projectRelayPresentation,
  relayPictureAllowed,
  RELAY_METADATA_LIMITS,
} from './projection';
import type { RelayReadScope } from './projection';

const scope = (more: Partial<RelayReadScope> = {}): RelayReadScope => ({
  mode: 'pro',
  playlistId: 'open',
  deckIds: new Set(['deck']),
  livePresentationId: 'deck',
  liveSlideId: 'slide',
  ...more,
});
const node = (id = 'open', more: Partial<PlaylistNode> = {}): PlaylistNode => ({
  id,
  name: 'Placeholder playlist',
  isFolder: false,
  kind: 'normal',
  parentId: 'private-folder',
  itemCount: 99,
  placeholders: 0,
  imported: true,
  template: false,
  ...more,
});
const row = (presentationId = 'deck'): PlaylistItemInfo => ({
  id: `row-${presentationId}`,
  kind: 'presentation',
  label: 'Placeholder row',
  presentationId,
  presentationName: 'Placeholder deck',
  fileName: '/placeholder/private/deck.pdf',
  order: { mode: 'presentation' },
  arrangementName: null,
  timers: [],
  fromDevice: 'Private device name',
});
const deck = (more: Partial<PresentationDoc> = {}): PresentationDoc => ({
  id: 'deck',
  name: 'Placeholder deck',
  width: 1920,
  height: 1080,
  groups: [
    {
      id: 'group',
      name: 'Placeholder section',
      color: '#ff0000',
      slides: [
        {
          id: 'slide',
          index: 0,
          label: 'Placeholder page',
          notes: 'Placeholder presenter notes',
          slide: { id: 'slide', width: 1920, height: 1080, background: '#000000', elements: [] },
          cues: [],
          transition: null,
          autoAdvanceMs: null,
          macroId: 'private-macro',
        },
      ],
    },
  ],
  arrangements: [{ id: 'private-arrangement', name: 'Private order', groupIds: ['group'] }],
  selectedArrangementId: 'private-arrangement',
  transition: null,
  loop: false,
  kirtan: null,
  source: {
    kind: 'pictures',
    path: '/placeholder/private/deck.pdf',
    ref: 'private-source-ref',
    importedAt: '2026-01-01T00:00:00Z',
  },
  ...more,
});

describe('relay-only open-deck response projection', () => {
  it('rejects over-limit non-picture documents before traversing any slide for deck classification', () => {
    const tooMany = deck({ source: null });
    let scans = 0;
    const group = tooMany.groups[0];
    const page = group?.slides[0];
    if (!group || !page) throw new Error('Missing fixture');
    const pages = Array.from({ length: RELAY_METADATA_LIMITS.slides + 1 }, () => page);
    Object.defineProperty(pages, 'some', {
      get: () => {
        scans++;
        return () => false;
      },
    });
    group.slides = pages;
    expect(projectRelayPresentation(scope(), tooMany)).toBeNull();
    expect(scans).toBe(0);
  });
  it('retains the existing phone-deck eligibility for embedded decks and excludes picture kirtans/passages', () => {
    const kirtan = deck({
      kirtan: { category: 'Kirtan', kavi: null, raag: null, occasions: [], audioMediaId: null, tracks: [] },
    });
    expect(projectRelayPresentation(scope(), kirtan)).toBeNull();
    expect(relayPictureAllowed(scope(), kirtan, 'slide', 'live')).toBe(false);
    const passage = deck();
    Object.defineProperty(passage, 'passage', {
      value: { textId: 'placeholder', reference: 'Placeholder reference' },
    });
    expect(projectRelayPresentation(scope(), passage)).toBeNull();
    expect(relayPictureAllowed(scope(), passage, 'slide', 'live')).toBe(false);
    const embedded = deck({ source: null });
    const slide = embedded.groups[0]?.slides[0];
    if (!slide) throw new Error('Missing fixture');
    slide.slide.deck = { steps: [], media: [] };
    expect(projectRelayPresentation(scope(), embedded)?.id).toBe('deck');
    expect(relayPictureAllowed(scope(), embedded, 'slide', 'live')).toBe(true);
  });
  it('refuses invalid dimensions, slide indexes and unknown modes', () => {
    for (const invalid of [
      deck({ width: Number.NaN }),
      deck({ height: 0 }),
      deck({ width: Number.POSITIVE_INFINITY }),
    ])
      expect(projectRelayPresentation(scope(), invalid)).toBeNull();
    const invalidIndex = deck();
    const page = invalidIndex.groups[0]?.slides[0];
    if (!page) throw new Error('Missing fixture');
    page.index = -1;
    expect(projectRelayPresentation(scope(), invalidIndex)).toBeNull();
    const invalidMode = scope();
    Reflect.set(invalidMode, 'mode', 'unrecognized');
    expect(projectRelayPresentation(invalidMode, deck())).toBeNull();
    expect(relayPictureAllowed(invalidMode, deck(), 'slide', 'live')).toBe(false);
  });
  it('bounds encoded UTF-8 and JSON escape bytes, accepting bounded content without truncation', () => {
    for (const notes of [
      '😀'.repeat(RELAY_METADATA_LIMITS.bytes / 2),
      '\u0000'.repeat(Math.floor(RELAY_METADATA_LIMITS.bytes / 5)),
    ]) {
      const huge = deck();
      const page = huge.groups[0]?.slides[0];
      if (!page) throw new Error('Missing fixture');
      page.notes = notes;
      expect(projectRelayPresentation(scope(), huge)).toBeNull();
    }
    const bounded = deck();
    const page = bounded.groups[0]?.slides[0];
    if (!page) throw new Error('Missing fixture');
    page.notes = 'x'.repeat(RELAY_METADATA_LIMITS.bytes / 2);
    const result = projectRelayPresentation(scope(), bounded);
    expect(result?.groups[0]?.slides[0]?.notes).toBe(page.notes);
    expect(new TextEncoder().encode(JSON.stringify(result)).length).toBeLessThanOrEqual(
      RELAY_METADATA_LIMITS.bytes,
    );
  });
  it('copies playlist and item DTOs without retaining mutable host records', () => {
    const playlist = node();
    const item = row();
    const playlists = projectRelayPlaylists(scope(), [playlist]);
    const items = projectRelayItems(scope(), 'open', [item]);
    const projectedPlaylist = playlists?.[0];
    const projectedItem = items?.[0];
    if (!projectedPlaylist || !projectedItem) throw new Error('Missing projection');
    projectedPlaylist.name = 'Changed copy';
    projectedItem.label = 'Changed copy';
    expect(playlist.name).toBe('Placeholder playlist');
    expect(item.label).toBe('Placeholder row');
  });
  it('returns only the open playlist and explicitly excludes library/folder/import metadata', () => {
    expect(projectRelayPlaylists(scope(), [node('hidden'), node()])).toEqual([
      { id: 'open', name: 'Placeholder playlist', isFolder: false },
    ]);
  });
  it('refuses Simple reads, closed playlists, folders, templates and Repeat Slides playlists', () => {
    expect(projectRelayPlaylists(scope({ mode: 'simple' }), [node()])).toBeNull();
    expect(projectRelayPlaylists(scope({ playlistId: null }), [node()])).toBeNull();
    expect(projectRelayPlaylists(scope(), [node('hidden')])).toBeNull();
    for (const change of [{ isFolder: true }, { template: true }, { kind: 'repeat' as const }])
      expect(projectRelayPlaylists(scope(), [node('open', change)])).toBeNull();
  });
  it('lists only allowed open-playlist deck rows with no file/device/order/timer fields', () => {
    const result = projectRelayItems(scope(), 'open', [row('hidden'), row()]);
    expect(result).toEqual([
      {
        id: 'row-deck',
        kind: 'presentation',
        label: 'Placeholder row',
        presentationId: 'deck',
        presentationName: 'Placeholder deck',
        phonePlays: true,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('/placeholder/private');
    expect(JSON.stringify(result)).not.toContain('Private device');
  });
  it('refuses a forged playlist and every Simple playlist/item read', () => {
    expect(projectRelayItems(scope(), 'hidden', [row()])).toBeNull();
    expect(projectRelayItems(scope({ mode: 'simple' }), 'open', [row()])).toBeNull();
    expect(projectRelayItems(scope({ playlistId: null }), 'open', [row()])).toBeNull();
  });
  it('projects safe deck names, page labels and notes without any raw render/source/cue metadata', () => {
    const result = projectRelayPresentation(scope(), deck());
    expect(result).toEqual({
      id: 'deck',
      name: 'Placeholder deck',
      width: 1920,
      height: 1080,
      groups: [
        {
          id: 'group',
          name: 'Placeholder section',
          slides: [
            { id: 'slide', index: 0, label: 'Placeholder page', notes: 'Placeholder presenter notes' },
          ],
        },
      ],
    });
    const json = JSON.stringify(result);
    for (const privateText of ['/placeholder/private', 'source', 'macro', 'arrangement', 'elements', 'cues'])
      expect(json).not.toContain(privateText);
  });
  it('refuses unrelated/nondeck/Repeat Slides documents even if a caller gives an allowed ID', () => {
    expect(projectRelayPresentation(scope(), deck({ id: 'hidden' }))).toBeNull();
    expect(projectRelayPresentation(scope({ mode: 'simple' }), deck())).toBeNull();
    expect(projectRelayPresentation(scope(), deck({ source: null }))).toBeNull();
    expect(projectRelayPresentation(scope(), deck({ repeat: { playlistId: 'open' } }))).toBeNull();
    expect(projectRelayPresentation(scope(), null)).toBeNull();
  });
  it('permits only the exact live deck page in Simple, while Pro can view allowed playlist pages', () => {
    const simple = scope({ mode: 'simple' });
    expect(relayPictureAllowed(simple, deck(), 'slide', 'live')).toBe(true);
    expect(relayPictureAllowed(simple, deck(), 'slide', 'playlist')).toBe(false);
    expect(relayPictureAllowed(scope(), deck(), 'slide', 'playlist')).toBe(true);
  });
  it('refuses arbitrary hidden documents/media IDs, wrong live pages, and missing/nondeck pictures', () => {
    for (const [doc, slide, purpose] of [
      [deck({ id: 'hidden' }), 'slide', 'playlist'],
      [deck(), 'arbitrary-media-id', 'playlist'],
      [deck(), 'other-slide', 'live'],
      [deck({ source: null }), 'slide', 'live'],
      [null, 'slide', 'live'],
    ] as const)
      expect(relayPictureAllowed(scope(), doc, slide, purpose)).toBe(false);
    expect(relayPictureAllowed(scope({ livePresentationId: null }), deck(), 'slide', 'live')).toBe(false);
  });
  it('fails closed on oversized metadata and row/slide counts rather than truncating a successful response', () => {
    expect(
      projectRelayItems(
        scope(),
        'open',
        Array.from({ length: RELAY_METADATA_LIMITS.rows + 1 }, () => row()),
      ),
    ).toBeNull();
    const huge = deck();
    const slide = huge.groups[0]?.slides[0];
    if (!slide) throw new Error('Missing fixture');
    slide.notes = 'x'.repeat(RELAY_METADATA_LIMITS.bytes + 1);
    expect(projectRelayPresentation(scope(), huge)).toBeNull();
    const group = huge.groups[0];
    if (!group) throw new Error('Missing fixture');
    group.slides = Array.from({ length: RELAY_METADATA_LIMITS.slides + 1 }, () => ({ ...slide, notes: '' }));
    expect(projectRelayPresentation(scope(), huge)).toBeNull();
  });
  it('returns new DTO structures without changing or retaining mutable host document structures', () => {
    const original = deck();
    const before = JSON.stringify(original);
    const result = projectRelayPresentation(scope(), original);
    if (!result) throw new Error('No projection');
    const page = result.groups[0]?.slides[0];
    if (!page) throw new Error('No page');
    page.notes = 'Changed copy';
    expect(JSON.stringify(original)).toBe(before);
    expect(original.groups[0]?.slides[0]?.notes).toBe('Placeholder presenter notes');
  });
});
