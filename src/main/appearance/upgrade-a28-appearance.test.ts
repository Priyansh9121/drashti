import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/approved-appearance30';
import { nearestApprovedColour30 } from '../../shared/appearance/approved-look30';
import { createCombinationProvider } from '../../shared/appearance/combination-provider';
import { BUNDLED_CATALOGUES } from './bundled-catalogues';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { APPEARANCE_FILE } from './appearance-file';
import { createBundledAppearanceService, type ComputerTheme } from './appearance-service';
import { BUILD_CHECKED_CATALOGUES, BUNDLED_CATALOGUE_TEXTS } from './bundled-catalogue-texts';
import legacy from './legacy-appearance-ids.v1.json';

/*
 * bh-upgrade (alpha.29 bug hunt): an owner upgrading alpha.28 -> alpha.29 loses nothing of how this computer's
 * Drashti looks. The file is written here byte for byte as alpha.28 wrote it (writeAppearance at d516cc4d0a), and
 * alpha.29's appearance service is made as Main makes it (createBundledAppearanceService with the bundled
 * catalogues, src/main/index.ts). alpha.28's file schema is copied below as it was, so a step back to alpha.28 is
 * judged by what alpha.28 itself accepted, not by today's reader. Placeholder names only.
 */

class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

const legacyProvider = createCombinationProvider(BUNDLED_CATALOGUES);
const migrated = (id: string) =>
  nearestApprovedColour30(id, legacyProvider.preview('console', id).vars['--zone-left-surface'] ?? '').id;
const followed = (dark: boolean) =>
  APPROVED_APPEARANCES_30.find((entry) => entry.base === (dark ? 'dark' : 'light'))?.id;

const OWN = [
  { id: 'own-abc123', name: 'Placeholder own', base: 'dark' as const, accent: '#5aa2ff' },
  { id: 'own-def456xyz', name: 'Placeholder light', base: 'light' as const, accent: '#c04a1a' },
];

/** The file exactly as alpha.28's writeAppearance wrote it: these keys, in this order, two-space JSON. */
function alpha28File(choice: string, layout: string, motion: string, moving: boolean): string {
  return JSON.stringify(
    {
      version: 1,
      choice,
      motion,
      layout,
      own: OWN,
      seconds: { 'own-abc123': '#e0a040' },
      moving,
      favourites: ['white', 'own-abc123'],
    },
    null,
    2,
  );
}

/** alpha.28's own reader (d516cc4d0a src/main/appearance/appearance-file.ts fileSchema and ownSchema), unchanged. */
const alpha28Own = z
  .object({
    id: z.string().regex(/^own-[a-z0-9]{6,32}$/u),
    name: z.string().trim().min(1).max(40),
    base: z.enum(['dark', 'light']),
    accent: z.string().regex(/^#[0-9a-f]{6}$/u),
  })
  .strict();
const alpha28Schema = z.object({
  version: z.literal(1),
  choice: z.string().min(1).max(80),
  motion: z.enum(['calm', 'lively', 'off']),
  own: z.array(alpha28Own).max(20).default([]),
  seconds: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/u)).default({}),
  moving: z.boolean().default(true),
  favourites: z
    .array(z.string().regex(/^[a-z0-9-]{1,80}$/u))
    .max(200)
    .default([]),
  layout: z.enum(['saral', 'ek', 'rekha']).default('saral').catch('saral'),
});

function upgraded(file: string, dark = false) {
  const dir = mkdtempSync(join(tmpdir(), 'bh-upgrade-'));
  writeFileSync(join(dir, APPEARANCE_FILE), file);
  const said: string[] = [];
  const service = createBundledAppearanceService(
    { userData: dir, say: (line) => said.push(line) },
    BUNDLED_CATALOGUE_TEXTS,
    BUILD_CHECKED_CATALOGUES,
  );
  service.start(new Computer(dark));
  return { dir, service, said, onDisk: () => readFileSync(join(dir, APPEARANCE_FILE), 'utf8') };
}

const evidence = (what: string, detail: Record<string, unknown>) =>
  `P_EVIDENCE_V1 bh-upgrade ${what} ${JSON.stringify(detail)}`;

describe('alpha.28 -> alpha.29: this computer’s appearance file (bh-upgrade)', () => {
  it('starting alpha.29 rewrites none of the file alpha.28 left, whatever it chose', () => {
    for (const choice of ['follow', 'black', 'white', 'diya', 'own-abc123'])
      for (const layout of ['saral', 'ek', 'rekha'])
        for (const dark of [false, true]) {
          const before = alpha28File(choice, layout, 'lively', false);
          const { onDisk, said } = upgraded(before, dark);
          expect(onDisk(), evidence('rewritten-at-start', { choice, layout, dark, said })).toBe(before);
          expect(said.filter((l) => /could not be read|set aside/u.test(l))).toEqual([]);
        }
  });

  it('keeps the Layout, interface motion, Moving, starred ones and every own appearance with its second colour', () => {
    for (const layout of ['saral', 'ek', 'rekha'] as const)
      for (const motion of ['calm', 'lively', 'off'] as const)
        for (const moving of [true, false]) {
          const { service } = upgraded(alpha28File('black', layout, motion, moving));
          const view = service.view();
          expect(view, evidence('kept', { layout, motion, moving })).toMatchObject({
            layout: 'saral',
            motion,
            moving,
          });
          expect(service.own()).toEqual([{ ...OWN[0], second: '#e0a040' }, OWN[1]]);
          expect(view.favourites).toEqual(['own-abc123']);
          expect(service.choice).toBe(migrated('black'));
        }
  });

  it('one’s own appearance chosen in alpha.28 is still the one shown in alpha.29', () => {
    // alpha.29 still offers one's own appearances (View › Appearance, Your own) and keeps one chosen across starts;
    // alpha.20's notes promised "The appearance this computer had before the update stays chosen, your own ones too."
    for (const id of ['own-abc123', 'own-def456xyz'])
      for (const dark of [false, true]) {
        const { service } = upgraded(alpha28File(id, 'saral', 'calm', true), dark);
        const offered = service.list().some((a) => a.id === id);
        expect(offered, evidence('own-not-offered', { id })).toBe(true);
        expect(
          { choice: service.choice, shown: service.shown().id },
          evidence('own-choice-lost', { id, dark, choice: service.choice, shown: service.shown().id }),
        ).toEqual({ choice: id, shown: id });
      }
  });

  it('Black and White stay chosen, and every retired built-in opens on Follow the computer (the release notes’ line)', () => {
    // Every alpha.28 id, read alone, is in appearance-arrangement.test.ts; here the whole service, for Black, White
    // and a few retired ones (one service per row is slow).
    expect(legacy.baseline).toBe('d516cc4d0a39c50de81651aee58fbd55379af1d5');
    const retired = legacy.ids.filter((id) => id !== 'black' && id !== 'white');
    for (const id of ['black', 'white', 'diya', ...retired.slice(0, 3)])
      for (const dark of [false, true]) {
        const before = alpha28File(id, 'saral', 'calm', true);
        const { service, onDisk } = upgraded(before, dark);
        const kept = id === 'black' || id === 'white';
        expect(service.choice, evidence('built-in', { id, dark })).toBe(kept ? migrated(id) : 'follow');
        expect(service.shown().id).toBe(kept ? migrated(id) : followed(dark));
        expect(onDisk()).toBe(before);
      }
  });

  it('a file alpha.29 already kept (it has colourState) is read by its colourState, never by the old choice beside it', () => {
    // The own appearance kept from alpha.28 (BH-UP-1) is only for a file with no colourState: one alpha.29 wrote says
    // itself what each arrangement shows, and its old `choice` field never overrides that.
    for (const selection of [{ mode: 'system' }, { mode: 'chosen', id: 'black' }] as const)
      for (const dark of [false, true]) {
        const before = JSON.stringify(
          {
            ...(JSON.parse(alpha28File('own-abc123', 'saral', 'calm', true)) as Record<string, unknown>),
            arrangement: 'console',
            colourState: { version: 1, selections: { console: selection } },
          },
          null,
          2,
        );
        const { service, onDisk } = upgraded(before, dark);
        const expected = selection.mode === 'chosen' ? migrated(selection.id) : 'follow';
        expect(service.choice, evidence('colour-state-overridden', { selection, dark })).toBe(expected);
        expect(service.shown().id).toBe(
          selection.mode === 'chosen' ? migrated(selection.id) : followed(dark),
        );
        expect(onDisk()).toBe(before);
      }
  });

  it('a step back to alpha.28 after alpha.29 kept a change still reads every setting alpha.28 had', () => {
    const { service, onDisk } = upgraded(alpha28File('white', 'rekha', 'calm', false));
    expect(service.setMotion('lively')).toBe(true);
    const written: unknown = JSON.parse(onDisk());
    const back = alpha28Schema.safeParse(written);
    expect(back.success, evidence('alpha28-refuses', { issues: back.error?.issues })).toBe(true);
    expect(back.data).toMatchObject({
      choice: migrated('white'),
      motion: 'lively',
      layout: 'saral',
      moving: false,
      own: OWN,
      seconds: { 'own-abc123': '#e0a040' },
      favourites: ['white', 'own-abc123'],
    });
  });
});
