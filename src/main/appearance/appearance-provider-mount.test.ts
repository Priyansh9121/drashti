import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/approved-appearance30';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createCombinationProvider,
  type CombinationProvider,
} from '../../shared/appearance/combination-provider.fixture';
import { deriveAppearance } from '../../shared/appearance/derive';
import {
  CLEAR_COLOUR_IDS,
  clearTokenName,
  COMBINATION_TOOL_IDS,
  TOOL_COLOUR_CONTEXTS,
  toolTokenName,
} from '../../shared/appearance/combination-contract';
import { DRAFT_ARRANGEMENTS, combinationManifest } from '../../shared/appearance/combination-manifest';
import { contrastRatio } from '../../shared/contrast';
import { APPEARANCE_FILE } from './appearance-file';
import { AppearanceService, type ComputerTheme } from './appearance-service';
import {
  createMountedAppearanceService,
  earlierColoursOf,
  REAL_MOUNT_CATALOGUES,
  REAL_MOUNT_IDS,
  mountUnitInput,
} from './combination-mount.fixture';

const folder = () => mkdtempSync(join(tmpdir(), 'drashti-provider-mount-'));
const own = { id: 'own-abc123', name: 'સાંજની સભા', base: 'dark' as const, accent: '#5aa2ff' };
const seeded = (arrangement = 'console', selections: Record<string, unknown> = {}) => ({
  version: 1,
  choice: 'follow',
  arrangement,
  motion: 'off',
  layout: 'rekha',
  moving: false,
  own: [own],
  seconds: { [own.id]: '#e0a040' },
  favourites: ['black', own.id],
  colourState: { version: 1, selections: { [arrangement]: { mode: 'system' }, ...selections } },
});
const store = (dir: string, data: unknown) => writeFileSync(join(dir, APPEARANCE_FILE), JSON.stringify(data));
class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}
let ready: CombinationProvider;
beforeAll(() => {
  ready = createCombinationProvider(mountUnitInput());
});
const start = (arrangement: string, dark: boolean, selections: Record<string, unknown> = {}) => {
  const dir = folder();
  store(dir, seeded(arrangement, selections));
  const service = new AppearanceService({
    userData: dir,
    say: () => undefined,
    earlier: earlierColoursOf(ready),
  });
  const computer = new Computer(dark);
  service.start(computer);
  return { dir, service, computer };
};

describe('prepared provider mount: real A-I/N data, unit-only invalid absent10, never runtime acceptance', () => {
  it('keeps the product all20 gate on and refuses actual partial data before writing settings', () => {
    const dir = folder();
    store(dir, seeded());
    const before = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
    expect(() =>
      createMountedAppearanceService(
        { userData: dir, say: () => undefined, newInstall: true },
        REAL_MOUNT_CATALOGUES,
      ),
    ).toThrow();
    expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')).toBe(before);
    expect(readdirSync(dir)).toEqual([APPEARANCE_FILE]);
  });

  it.each(REAL_MOUNT_IDS)(
    '%s: lists only its own100 plus saved custom entries, preserving actual family metadata',
    (id) => {
      const { service } = start(id, true);
      const entries = REAL_MOUNT_CATALOGUES[id].combinations;
      expect(service.list().map((entry) => entry.id)).toEqual([
        ...APPROVED_APPEARANCES_30.map((entry) => entry.id),
        own.id,
      ]);
      for (const entry of entries) {
        const shown = ready.list(id).find((item) => item.id === entry.id);
        expect(shown).toMatchObject({
          id: entry.id,
          name: entry.name,
          base: entry.base,
          family: entry.family,
        });
      }
    },
  );

  it.each(REAL_MOUNT_IDS)(
    '%s: resolves own Black/White for both OS defaults and retains every supplied payload value',
    (id) => {
      for (const dark of [false, true]) {
        const { service } = start(id, dark);
        const entry = REAL_MOUNT_CATALOGUES[id].combinations.find(
          (item) => item.id === (dark ? 'black' : 'white'),
        );
        if (!entry) throw new Error('Real source default is missing.');
        expect(service.shown().base).toBe(entry.base);
        expect(service.now()).toMatchObject({
          arrangement: 'console',
          motion: 'off',
          moving: false,
          layout: 'saral',
        });
        expect(ready.resolve(id, { mode: 'system' }, dark).vars).toMatchObject(entry.tokens);
        for (const explicit of ['black', 'white']) {
          expect(service.choose(explicit)).toBe(false);
          const actual = ready.preview(id, explicit).combination;
          expect(ready.resolve(id, { mode: 'chosen', id: explicit }, dark).vars).toMatchObject(actual.tokens);
        }
      }
    },
  );

  it('validates a remembered choice against the destination own catalogue, not the current list', () => {
    const target = REAL_MOUNT_CATALOGUES['video-watch'].combinations.at(-1);
    if (!target) throw new Error('N fixture missing.');
    const { service, dir } = start('console', false, { 'video-watch': { mode: 'chosen', id: target.id } });
    expect(service.choose('arrangement:video-watch')).toBe(false);
    expect(service.now().arrangement).toBe('console');
    expect(service.choose('s31')).toBe(true);
    const restarted = new AppearanceService({
      userData: dir,
      say: () => undefined,
      earlier: earlierColoursOf(ready),
    });
    restarted.start(new Computer(true));
    expect(restarted.choice).toBe('s31');
    expect(restarted.shown().id).toBe('s31');
  });

  it('preserves all ten core payloads and one ordinary choice on every real available arrangement', () => {
    for (const id of REAL_MOUNT_IDS) {
      const { service } = start(id, false);
      expect(service.now().arrangement).toBe('console');
      const entries = REAL_MOUNT_CATALOGUES[id].combinations;
      for (const entry of [...entries.slice(0, 10), entries[99]]) {
        if (!entry) throw new Error('Real hundred-entry fixture is incomplete.');
        expect(ready.preview(id, entry.id).combination).toMatchObject({
          id: entry.id,
          name: entry.name,
          base: entry.base,
          family: entry.family,
        });
        expect(ready.preview(id, entry.id).vars).toMatchObject(entry.tokens);
      }
    }
  });

  it('drops a stale destination memory even when the same ID belongs to the current catalogue', () => {
    const foreign = REAL_MOUNT_CATALOGUES.console.combinations.at(-1);
    if (!foreign) throw new Error('A fixture missing.');
    expect(ready.list('video-watch').some((item) => item.id === foreign.id)).toBe(false);
    const { service } = start('console', false, { 'video-watch': { mode: 'chosen', id: foreign.id } });
    expect(service.choose('arrangement:video-watch')).toBe(false);
    expect(service.choice).toBe('follow');
    expect(service.now().arrangement).toBe('console');
    expect(ready.resolve('video-watch', { mode: 'chosen', id: foreign.id }, false).vars).toMatchObject(
      ready.preview('video-watch', 'white').vars,
    );
  });

  it('follows later OS changes only in system mode, preserving an explicit own choice', () => {
    const { service, computer } = start('mirror', false);
    computer.shouldUseDarkColors = true;
    computer.emit('updated');
    expect(service.shown().base).toBe('dark');
    const light = APPROVED_APPEARANCES_30.find((entry) => entry.base === 'light');
    if (!light) throw new Error('No approved light palette');
    expect(service.choose(light.id)).toBe(true);
    computer.shouldUseDarkColors = true;
    computer.emit('updated');
    expect(service.shown().id).toBe(light.id);
    expect(computer.themeSource).toBe('light');
  });

  it('keeps custom, density, Motion, Moving, seconds and favourites while clearing previous combination-only roles', () => {
    const { service, dir } = start('video-watch', true);
    expect(service.choose(own.id)).toBe(true);
    expect(service.shown()).toEqual(deriveAppearance({ ...own, second: '#e0a040' }));
    expect(service.now().vars['--zone-right-next-edge']).toBe('initial');
    expect(service.view()).toMatchObject({
      layout: 'saral',
      motion: 'off',
      moving: false,
      favourites: [own.id],
    });
    const disk = JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;
    expect(disk).toMatchObject({
      version: 1,
      own: [own],
      seconds: { [own.id]: '#e0a040' },
      layout: 'saral',
      moving: false,
    });
  });

  it('refuses forged provider objects given for the catalogues', () => {
    for (const forged of [{}, { ...ready }, Object.create(ready) as object, null, [], 42]) {
      const dir = folder();
      expect(() => {
        createMountedAppearanceService({ userData: dir, say: () => undefined }, forged);
      }).toThrow();
      expect(readdirSync(dir)).toEqual([]);
    }
  });

  it('keeps native custom colours painted and R1-readable in every approved arrangement', () => {
    // No mark of a tool, a group or a clear, as in the 55 (approved-look30-runtime): these alone have no paint.
    const none = new Set<string>([
      ...COMBINATION_TOOL_IDS.flatMap((id) =>
        TOOL_COLOUR_CONTEXTS.map((context) => toolTokenName(id, context)),
      ),
      ...CLEAR_COLOUR_IDS.map(clearTokenName),
      ...combinationManifest('console').roles.filter((role) => role.startsWith('--group-')),
    ]);
    for (const base of ['dark', 'light'] as const) {
      const custom = { ...own, base };
      const appearance = deriveAppearance({ ...custom, second: '#e0a040' });
      for (const arrangement of DRAFT_ARRANGEMENTS) {
        const dir = folder();
        store(dir, { ...seeded(arrangement), own: [custom] });
        const service = new AppearanceService({
          userData: dir,
          say: () => undefined,
          earlier: earlierColoursOf(ready),
        });
        service.start(new Computer(base === 'dark'));
        expect(service.choose(custom.id)).toBe(true);
        const now = service.now();
        expect(now.vars['--zone-left-surface']).toBe(appearance.zones.left.panel);
        expect(now.vars['--zone-right-surface']).toBe(appearance.zones.right.panel);
        expect(now.vars['--zone-left-selected-edge']).toBe(appearance.decoration.second);
        expect(now.vars['--zone-left-on-band']).toBe(appearance.decoration.heading);
        const manifest = combinationManifest('console');
        for (const role of manifest.roles)
          if (none.has(role)) expect(now.vars[role], `${arrangement}/${role}`).toBe('initial');
          else expect(now.vars[role], `${arrangement}/${role}`).toMatch(/^#[0-9a-f]{6}$/iu);
        for (const pair of manifest.aaPairs) {
          if (none.has(pair.foreground) || none.has(pair.background)) continue;
          const fg = now.vars[pair.foreground];
          const bg = now.vars[pair.background];
          if (!fg || !bg) throw new Error('Custom role transport is incomplete.');
          expect(contrastRatio(fg, bg), `${base}/${arrangement}/${pair.id}`).toBeGreaterThanOrEqual(
            pair.floor,
          );
        }
      }
    }
  });
});
