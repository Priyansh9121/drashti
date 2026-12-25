import { baseline, expected as approvedReference } from '../fixtures/core-consumer-corrections.fixture';
import { describe, expect, it } from 'vitest';
import previous from './combination-manifest.v3-r5.json';
import { A_H_ARRANGEMENT_IDS } from '../arrangements/arrangements';
import {
  APPROVED_ARRANGEMENT_IDS,
  EXPANSION_ARRANGEMENT_IDS,
  expansionColourContext,
  expansionRegistration,
} from '../arrangements/arrangement-registration';
import {
  combinationManifest,
  DRAFT_ARRANGEMENTS,
  serializeCombinationManifests,
  type DraftArrangement,
} from './combination-manifest';
import { coreSurfaceBasis } from '../colours/core-surface-basis';
import { CORE_COMBINATIONS } from './combination-manifest';
import { expansionColourTopology } from '../colours/expansion-colour-topology';
import { parseDraftCombination } from './draft-combination-schema';

function manifest(id: string) {
  let result: ReturnType<typeof combinationManifest> | Error;
  try {
    result = combinationManifest(id as DraftArrangement);
  } catch (error) {
    result = error instanceof Error ? error : new Error(String(error));
  }
  expect(result, id).not.toBeInstanceOf(Error);
  return result as ReturnType<typeof combinationManifest>;
}

interface Rect {
  area: string;
  zone: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
function physicalContacts(id: string, width: number, height: number) {
  const { geometry } = expansionRegistration(id);
  const tracks = width === 1024 ? geometry.cols1024 : geometry.cols1280;
  const fixedWidth = tracks.reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0);
  const fixedHeight = geometry.rows.reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0);
  const cols = tracks.map((v) => (v === '1fr' ? width - fixedWidth : v));
  const rows = geometry.rows.map((v) => (v === '1fr' ? height - fixedHeight : v));
  const cells = geometry.areas.map((row) => row.split(' '));
  const wallRow = cells.length - 2;
  const wallColumn = cells[wallRow]?.indexOf('wall') ?? -1;
  const wallZone = cells[wallRow - 1]?.[wallColumn];
  const byArea = new Map<string, Rect>();
  let y = 0;
  cells.forEach((row, r) => {
    let x = 0;
    row.forEach((area, c) => {
      const w = cols[c] ?? 0,
        h = rows[r] ?? 0;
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
  const host = byArea.get(geometry.soundArea);
  if (!host) throw new Error('The approved sound host must exist.');
  const desk = { area: 'desk', zone: 'desk', x: host.x, y: host.y + host.h - 116, w: host.w, h: 116 };
  host.h -= 116;
  const rectangles = [...byArea.values(), desk];
  const body = (r: Rect) => r.area !== 'top' && r.area !== 'bar';
  const touch = (a: Rect, b: Rect) =>
    ((a.x + a.w === b.x || b.x + b.w === a.x) && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y)) ||
    ((a.y + a.h === b.y || b.y + b.h === a.y) && Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x));
  const main = new Set<string>(),
    top = new Set<string>(),
    bottom = new Set<string>();
  for (let a = 0; a < rectangles.length; a++)
    for (let b = a + 1; b < rectangles.length; b++) {
      const left = rectangles[a],
        right = rectangles[b];
      if (!left || !right || !touch(left, right)) continue;
      if (body(left) && body(right) && left.zone !== right.zone)
        main.add([left.zone, right.zone].sort().join('/'));
      for (const [bar, other] of [
        [left, right],
        [right, left],
      ]) {
        if (bar && other && body(other) && other.zone !== 'top') {
          if (bar.area === 'top') top.add(other.zone);
          if (bar.area === 'bar') bottom.add(other.zone);
        }
      }
    }
  return { main: [...main].sort(), top: [...top].sort(), bottom: [...bottom].sort() };
}

describe('canonical sixteen-ID manifest from approved I-P physical consumers', () => {
  it('retains the ordered sixteen-ID prefix within the current contract and exact two-default policy', () => {
    const data = JSON.parse(serializeCombinationManifests()) as Record<string, unknown>;
    expect(DRAFT_ARRANGEMENTS).toEqual(APPROVED_ARRANGEMENT_IDS);
    expect(Object.keys(data['arrangements'] as object)).toEqual(APPROVED_ARRANGEMENT_IDS);
    expect(data).toMatchObject({
      version: 3,
      revision: 11,
      metadata: { catalogueVersion: 3, roleInventoryRevision: 5, promotion: previous.metadata.promotion },
    });
  });

  it('retains every A-H role, actual pair, floor, identity, shared palette and default without a stale-input waiver', () => {
    for (const id of A_H_ARRANGEMENT_IDS) {
      const {
        revision: _oldRevision,
        roleInventoryRevision: _oldInventory,
        ...old
      } = previous.arrangements[id];
      const {
        revision: _newRevision,
        roleInventoryRevision: _newInventory,
        ...current
      } = combinationManifest(id);
      expect(current, id).toEqual(old);
    }
  });

  it.each(EXPANSION_ARRANGEMENT_IDS)(
    'enumerates %s actual body/desk/rail contacts independently at both sizes',
    (id) => {
      const current = manifest(id);
      for (const [width, height] of [
        [1024, 645],
        [1280, 720],
      ]) {
        const topology = expansionColourTopology(id);
        const actual = physicalContacts(id, width ?? 0, height ?? 0);
        expect(
          {
            main: topology.main.map((p) => [...p].sort().join('/')).sort(),
            top: [...topology.top].sort(),
            bottom: [...topology.bottom].sort(),
          },
          id,
        ).toEqual(actual);
        const declared = current.zonePairs.filter((p) => p.kind === 'main');
        expect(
          declared
            .map((p) =>
              [p.left, p.right]
                .map((v) => v.replace('--zone-', '').replace('-surface', ''))
                .sort()
                .join('/'),
            )
            .sort(),
        ).toEqual(actual.main);
        expect(declared.every((p) => p.divider === null && p.ratioMin === 1.6 && p.deltaEMin === 15)).toBe(
          true,
        );
      }
    },
  );

  it.each(EXPANSION_ARRANGEMENT_IDS)(
    'strictly parses all required %s roles without accepting invented/borrowed fields',
    (id) => {
      const current = manifest(id);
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
        parseDraftCombination({ ...entry, tokens: { ...entry.tokens, '--zone-peer-surface': '#123456' } }),
      ).toThrow();
      for (const pair of current.aaPairs) {
        expect(current.roles).toContain(pair.foreground);
        expect(current.roles).toContain(pair.background);
        expect([3, 4.5]).toContain(pair.floor);
      }
      expect(current.framePairs.map((p) => p.id)).toEqual(['card-live-next']);
      expect(current.mainSurfaces).toEqual(previous.arrangements.console.mainSurfaces);
    },
  );

  it.each([
    ['companion-desk', 'A'],
    ['reading-desk', 'C'],
    ['media-workbench', 'A'],
    ['laptop-deck', 'C'],
    ['lyrics-desk', 'B'],
    ['video-watch', 'A'],
    ['stage-cues', 'B'],
    ['room-to-read', 'C'],
  ] as const)(
    'preserves the reviewed %s core ground %s and all existing approved core hexes',
    (id, ground) => {
      expect(expansionColourContext(id)).toHaveProperty('coreGround', ground);
      const source = ground === 'A' ? 'console' : ground === 'B' ? 'night' : 'daylight';
      for (const core of CORE_COMBINATIONS) {
        let result: ReturnType<typeof coreSurfaceBasis> | Error;
        try {
          result = coreSurfaceBasis(id, core.id);
        } catch (error) {
          result = error instanceof Error ? error : new Error(String(error));
        }
        expect(result, `${id}/${core.id}`).toMatchObject({
          layout: id,
          id: core.id,
          name: core.name,
          base: core.base,
          complete: false,
        });
        if (result instanceof Error) throw result;
        const expected = coreSurfaceBasis(source, core.id);
        for (const [role, value] of Object.entries(expected.tokens)) {
          if (id === 'stage-cues' && role.startsWith('--wallpaper-')) continue;
          expect(baseline(id, core.id).tokens[role], `original/${id}/${core.id}/${role}`).toBe(value);
          expect(result.tokens[role], `${id}/${core.id}/${role}`).toBe(
            approvedReference(id, core.id).tokens[role],
          );
        }
        if (id === 'stage-cues')
          for (const [role, value] of Object.entries(coreSurfaceBasis('mirror', core.id).tokens))
            if (role.startsWith('--wallpaper-')) expect(result.tokens[role], `${id}/${role}`).toBe(value);
      }
    },
  );
});
