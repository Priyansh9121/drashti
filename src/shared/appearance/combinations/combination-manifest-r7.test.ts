import { baseline, expected as approvedReference } from '../fixtures/core-consumer-corrections.fixture';
import { describe, expect, it } from 'vitest';
import approved from '../colours/approved-arrangements-i-t.v2.json';
import historical from '../colours/approved-arrangements-i-p.v1.json';
import previous from './combination-manifest.v3-r6.json';
import rawCore from '../colours/core-surface-basis.v1.json';
import {
  APPROVED_ARRANGEMENT_IDS,
  expansionColourContext,
  expansionRegistration,
  parseExpansionRegistrationContract,
} from '../arrangements/arrangement-registration';
import {
  CORE_COMBINATIONS,
  DRAFT_ARRANGEMENTS,
  combinationManifest,
  serializeCombinationManifests,
  type DraftArrangement,
} from './combination-manifest';
import { coreSurfaceBasis } from '../colours/core-surface-basis';
import { expansionColourTopology } from '../colours/expansion-colour-topology';
import { parseDraftCombination } from './draft-combination-schema';

const additions = ['cross-desk', 'inner-spine', 'broadcast-bridge', 'paired-bays'] as const;

function manifest(id: string) {
  let value: ReturnType<typeof combinationManifest> | Error;
  try {
    value = combinationManifest(id as DraftArrangement);
  } catch (error) {
    value = error instanceof Error ? error : new Error(String(error));
  }
  expect(value, id).not.toBeInstanceOf(Error);
  return value as ReturnType<typeof combinationManifest>;
}

interface Rect {
  area: string;
  zone: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Independent geometry from the exact source fixture, never the implementation contact table.
function physicalContacts(id: string, width: 1024 | 1280, height: number) {
  const fixture = approved.registrations.find((entry) => entry.id === id);
  if (!fixture) throw new Error('The approved Q-T fixture must exist.');
  const { geometry } = fixture;
  const tracks = width === 1024 ? geometry.cols1024 : geometry.cols1280;
  const fixedWidth = tracks.reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0);
  const fixedHeight = geometry.rows.reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0);
  const cols = tracks.map((v) => (v === '1fr' ? width - fixedWidth : Number(v)));
  const rows = geometry.rows.map((v) => (v === '1fr' ? height - fixedHeight : Number(v)));
  const cells = geometry.areas.map((row) => row.split(' '));
  const wallRow = cells.length - 2;
  const wallColumn = cells[wallRow]?.indexOf('wall') ?? -1;
  const wallZone = cells[wallRow - 1]?.[wallColumn];
  const byArea = new Map<string, Rect>();
  let y = 0;
  cells.forEach((row, r) => {
    let x = 0;
    row.forEach((area, c) => {
      const w = cols[c] ?? 0;
      const h = rows[r] ?? 0;
      const existing = byArea.get(area);
      if (existing) {
        existing.w = Math.max(existing.w, x + w - existing.x);
        existing.h = Math.max(existing.h, y + h - existing.y);
      } else
        byArea.set(area, {
          area,
          zone: area === 'rail' ? 'top' : area === 'wall' ? (wallZone ?? '') : area,
          x,
          y,
          w,
          h,
        });
      x += w;
    });
    y += rows[r] ?? 0;
  });
  if (geometry.soundArea === 'desk') {
    expect(byArea.get('desk')?.h).toBe(116);
  } else {
    const host = byArea.get(geometry.soundArea);
    if (!host) throw new Error('The approved nested sound host must exist.');
    byArea.set('desk', {
      area: 'desk',
      zone: 'desk',
      x: host.x,
      y: host.y + host.h - 116,
      w: host.w,
      h: 116,
    });
    host.h -= 116;
  }
  const rectangles = [...byArea.values()];
  const body = (r: Rect) => r.area !== 'top' && r.area !== 'bar';
  const touch = (a: Rect, b: Rect) =>
    ((a.x + a.w === b.x || b.x + b.w === a.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)) ||
    ((a.y + a.h === b.y || b.y + b.h === a.y) && Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x));
  const main = new Set<string>();
  const top = new Set<string>();
  const bottom = new Set<string>();
  for (let a = 0; a < rectangles.length; a++)
    for (let b = a + 1; b < rectangles.length; b++) {
      const first = rectangles[a];
      const second = rectangles[b];
      if (!first || !second || !touch(first, second)) continue;
      if (body(first) && body(second) && first.zone !== second.zone)
        main.add([first.zone, second.zone].sort().join('/'));
      for (const [bar, other] of [
        [first, second],
        [second, first],
      ]) {
        if (bar && other && body(other) && other.zone !== 'top') {
          if (bar.area === 'top') top.add(other.zone);
          if (bar.area === 'bar') bottom.add(other.zone);
        }
      }
    }
  return { main: [...main].sort(), top: [...top].sort(), bottom: [...bottom].sort() };
}

describe('approved Q-T canonical twenty-ID colour contract', () => {
  it('publishes exactly A-T with unchanged wire3, paired defaults and every numeric floor', () => {
    const data = JSON.parse(serializeCombinationManifests()) as Record<string, unknown>;
    const ids = [...Object.keys(previous.arrangements), ...additions];
    expect(APPROVED_ARRANGEMENT_IDS).toEqual(ids);
    expect(DRAFT_ARRANGEMENTS).toEqual(ids);
    expect(Object.keys(data['arrangements'] as object)).toEqual(ids);
    expect(data).toMatchObject({
      version: 3,
      revision: 11,
      metadata: { catalogueVersion: 3, roleInventoryRevision: 5, promotion: previous.metadata.promotion },
    });
  });

  it('retains all sixteen prior actual inventories, bindings, rules, geometry, palette and core metadata', () => {
    const data = JSON.parse(serializeCombinationManifests()) as typeof previous;
    expect(data.sharedPalette).toEqual(previous.sharedPalette);
    expect(data.metadata.core).toEqual(previous.metadata.core);
    for (const id of Object.keys(previous.arrangements)) {
      const {
        revision: _oldRevision,
        roleInventoryRevision: _oldInventory,
        ...old
      } = previous.arrangements[id as keyof typeof previous.arrangements];
      const { revision: _newRevision, roleInventoryRevision: _newInventory, ...current } = manifest(id);
      expect(current, id).toEqual(old);
    }
  });

  it('parses exact v2 data while retaining the immutable v1 I-P contract', () => {
    let value: unknown;
    try {
      value = parseExpansionRegistrationContract(approved);
    } catch (error) {
      value = error;
    }
    expect(value).toEqual(approved);
    expect(parseExpansionRegistrationContract(historical)).toEqual(historical);
    expect(Object.isFrozen(value)).toBe(true);
  });

  it.each([
    ['cross-desk', 'Q', 'A', 'side', 1, 'topbar', 'desk'],
    ['inner-spine', 'R', 'B', 'left', 0, 'rail', 'side'],
    ['broadcast-bridge', 'S', 'C', 'left', 0, 'topbar', 'desk'],
    ['paired-bays', 'T', 'A', 'middle', 1, 'rail', 'desk'],
  ] as const)(
    'binds %s to its actual list/tool/Wallpaper/Sound grounds',
    (id, letter, coreGround, wallpaperZone, listColumn, tools, soundArea) => {
      const current = manifest(id);
      expect(expansionRegistration(id)).toMatchObject({ id, letter, geometry: { soundArea } });
      expect(expansionColourContext(id)).toMatchObject({
        coreGround,
        side: true,
        chipZone: 'top',
        openToolZone: 'side',
        wallpaperZone,
        listColumn,
        tools,
        slides: 'cards',
      });
      expect(current.tools.grounds.live).toEqual(['--zone-side-band']);
      expect(current.tools.grounds.chrome).toEqual(['--zone-top-surface']);
      for (const name of [
        'wallpaper-edge',
        'wallpaper-chosen-frame',
        'wallpaper-on-toggle',
        'wallpaper-name',
        'wallpaper-hint',
        'wallpaper-f12',
      ]) {
        expect(current.aaPairs.find((p) => p.id === name)?.background, name).toBe(
          `--zone-${wallpaperZone}-surface`,
        );
      }
      expect(current.aaPairs.find((p) => p.id === 'wallpaper-picker-count')).toMatchObject({
        foreground: `--zone-${wallpaperZone}-muted`,
        background: `--zone-${wallpaperZone}-band`,
        floor: 4.5,
      });
      if (wallpaperZone !== 'left')
        expect(current.aaPairs.find((p) => p.id === 'wallpaper-picker-open-words')).toMatchObject({
          foreground: `--zone-${wallpaperZone}-text`,
          background: `--zone-${wallpaperZone}-band`,
          floor: 4.5,
        });
      if (id === 'inner-spine')
        expect(current.bandStripes.find((p) => p.id === 'open-tool')).toMatchObject({
          foreground: '--tool-messages-live',
          background: '--zone-side-band',
        });
    },
  );

  it.each(additions)('enumerates %s actual contacts at both sizes, with strict internal rail pairs', (id) => {
    const current = manifest(id);
    for (const [width, height] of [
      [1024, 645],
      [1280, 720],
    ] as const) {
      const physical = physicalContacts(id, width, height);
      const topology = expansionColourTopology(id);
      expect({
        main: topology.main.map((pair) => [...pair].sort().join('/')).sort(),
        top: [...topology.top].sort(),
        bottom: [...topology.bottom].sort(),
      }).toEqual(physical);
      const main = current.zonePairs.filter((pair) => pair.kind === 'main');
      expect(
        main
          .map((pair) =>
            [pair.left, pair.right]
              .map((role) => role.replace('--zone-', '').replace('-surface', ''))
              .sort()
              .join('/'),
          )
          .sort(),
      ).toEqual(physical.main);
      expect(
        main.every((pair) => pair.divider === null && pair.ratioMin === 1.6 && pair.deltaEMin === 15),
      ).toBe(true);
      expect(
        current.zonePairs
          .filter((pair) => pair.kind === 'bar')
          .every((pair) => pair.divider?.widthPx === 2 && pair.divider.contrastMin === 3),
      ).toBe(true);
    }
  });

  it.each(additions)('strictly parses %s required own roles and refuses unknown/missing roles', (id) => {
    const current = manifest(id);
    // Opaque grey probes prove structure only, never numerical/owner/runtime acceptance.
    const entry = {
      id: 'structural-probe',
      name: 'Structural probe',
      family: 'Probe',
      arrangement: id,
      base: 'dark',
      default: false,
      tokens: Object.fromEntries(current.roles.map((role) => [role, '#123456'])),
    };
    expect(() => parseDraftCombination(entry)).not.toThrow();
    expect(() =>
      parseDraftCombination({ ...entry, tokens: { ...entry.tokens, '--zone-borrowed-surface': '#123456' } }),
    ).toThrow();
    const { '--zone-side-surface': _missing, ...incomplete } = entry.tokens;
    expect(() => parseDraftCombination({ ...entry, tokens: incomplete })).toThrow();
    for (const pair of current.aaPairs) {
      expect(current.roles).toContain(pair.foreground);
      expect(current.roles).toContain(pair.background);
      expect([3, 4.5]).toContain(pair.floor);
    }
  });

  it.each([
    ['cross-desk', 'console'],
    ['inner-spine', 'night'],
    ['broadcast-bridge', 'daylight'],
    ['paired-bays', 'console'],
  ] as const)('preserves every approved %s core input from its explicit review ground', (id, source) => {
    manifest(id);
    for (const core of CORE_COMBINATIONS) {
      const basis = coreSurfaceBasis(id, core.id);
      const original = coreSurfaceBasis(source, core.id);
      expect(basis).toMatchObject({
        layout: id,
        id: core.id,
        name: core.name,
        base: core.base,
        complete: false,
      });
      for (const [role, value] of Object.entries(original.tokens)) {
        expect(baseline(id, core.id).tokens[role], `original/${id}/${core.id}/${role}`).toBe(value);
        expect(basis.tokens[role], `${id}/${core.id}/${role}`).toBe(
          approvedReference(id, core.id).tokens[role],
        );
      }
      const raw = rawCore.sets.find((set) => set.id === core.id);
      expect(raw).toBeDefined();
      for (const [role, value] of Object.entries(raw?.tokens ?? {}))
        if (role.startsWith('--zone-side-')) {
          expect(baseline(id, core.id).tokens[role], `original/${id}/${role}`).toBe(value);
          expect(basis.tokens[role], `${id}/${role}`).toBe(approvedReference(id, core.id).tokens[role]);
        }
      expect(Object.isFrozen(basis.tokens)).toBe(true);
    }
  });

  it.each(['identity', 'row', 'column', 'sound', 'extra', 'prototype'])(
    'rejects forged %s registration data',
    (kind) => {
      const input = structuredClone(approved);
      const entry = input.registrations[8];
      if (!entry) throw new Error('The Q fixture must exist.');
      if (kind === 'identity') entry.id = 'borrowed-layout';
      if (kind === 'row') entry.geometry.rows[0] = 55;
      if (kind === 'column') entry.geometry.cols1024[0] = 301;
      if (kind === 'sound') entry.geometry.soundArea = 'right';
      const value: unknown =
        kind === 'extra'
          ? { ...input, borrowedCatalogue: 'console' }
          : kind === 'prototype'
            ? JSON.parse(
                JSON.stringify(input).replace('"version":2', '"__proto__":{"polluted":true},"version":2'),
              )
            : input;
      expect(() => parseExpansionRegistrationContract(value)).toThrow();
      expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    },
  );
});
