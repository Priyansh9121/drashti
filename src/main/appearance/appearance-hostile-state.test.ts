// Hostile-input regressions from the independent review of 59c653fd4 + 7e3040ea4; every original assertion is retained.
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS } from '../../shared/appearance/arrangements/arrangements';
import { parseArrangementChoiceCommand } from '../../shared/appearance/combinations/combination-selection';
import { APPEARANCE_FILE, readAppearance, writeAppearance, type AppearanceSettings } from './appearance-file';
import { type ComputerTheme, createConsoleAppearanceService } from './appearance-service';
import { readAppearance as readAppearance28 } from './alpha28-appearance-file.fixture';

const folder = () => mkdtempSync(join(tmpdir(), 'sec-ui29-'));
const base = {
  version: 1,
  choice: 'white',
  layout: 'rekha',
  motion: 'off',
  moving: false,
  favourites: ['white', 'own-abc123'],
  own: [{ id: 'own-abc123', name: 'Own name', base: 'dark', accent: '#5aa2ff' }],
  seconds: { 'own-abc123': '#e0a040' },
};
const keptFields = {
  layout: 'rekha',
  motion: 'off',
  moving: false,
  favourites: ['white', 'own-abc123'],
  own: [{ id: 'own-abc123', name: 'Own name', base: 'dark', accent: '#5aa2ff', second: '#e0a040' }],
};
const storeText = (dir: string, text: string) => writeFileSync(join(dir, APPEARANCE_FILE), text);
const store = (dir: string, value: unknown) => storeText(dir, JSON.stringify(value));
const raw = (dir: string) =>
  JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;
const noSay = () => {
  throw new Error('must not set the file aside');
};
class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}
const pristine = () => {
  const probe = {} as Record<string, unknown>;
  expect(probe['console']).toBeUndefined();
  expect(probe['mode']).toBeUndefined();
  expect(probe['id']).toBeUndefined();
  expect(probe['polluted']).toBeUndefined();
  expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
};

describe('hostile colourState values never set the file aside, never crash, keep every other field', () => {
  const hostile: unknown[] = [
    null,
    'x',
    42,
    true,
    [],
    [{ version: 1 }],
    {},
    { version: '1', selections: { console: { mode: 'chosen', id: 'black' } } },
    { version: 1 },
    { version: 1, selections: null },
    { version: 1, selections: [] },
    { version: 1, selections: [{ mode: 'chosen', id: 'black' }] },
    { version: 1, selections: 'console' },
    { version: 1, selections: { console: null } },
    { version: 1, selections: { console: 'black' } },
    { version: 1, selections: { console: { mode: 'chosen' } } },
    { version: 1, selections: { console: { mode: 'chosen', id: '' } } },
    { version: 1, selections: { console: { mode: 'chosen', id: 'Black' } } },
    { version: 1, selections: { console: { mode: 'chosen', id: 'black\n' } } },
    { version: 1, selections: { console: { mode: 'chosen', id: 'blаck' } } }, // Cyrillic a
    { version: 1, selections: { console: { mode: 'chosen', id: 'x'.repeat(200_000) } } },
    { version: 1, selections: { console: { mode: 'chosen', id: 'black', extra: 1 } } },
    { version: 1, selections: { console: { mode: 'system', id: 'black' } } },
    { version: 1, selections: { console: { mode: 'evil' } } },
    { version: 1, selections: { console: { mode: 'chosen', id: 42 } } },
    { version: 2, selections: { console: { mode: 'chosen', id: 'black' } } },
    {
      version: 1,
      selections: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, { mode: 'system' }])),
    },
  ];
  it.each(hostile.map((h, i) => [i, h] as const))('case %i', (_i, colourState) => {
    const dir = folder();
    store(dir, { ...base, arrangement: 'console', colourState });
    const s = readAppearance(dir, noSay);
    expect(s).toMatchObject(keptFields);
    expect(Object.keys(s.colourState).sort()).toEqual(['selections', 'version']);
    expect(
      Object.keys(s.colourState.selections).every((k) => (ARRANGEMENT_IDS as readonly string[]).includes(k)),
    ).toBe(true);
    // The active arrangement always has a memory, and a hostile one is never chosen.
    expect(s.colourState.selections.console).toBeDefined();
    // Either the hostile memory was refused (system), or the whole state was re-migrated from the legacy White.
    expect([{ mode: 'system' }, { mode: 'chosen', id: 'white' }]).toContainEqual(
      s.colourState.selections.console,
    );
    expect(['follow', 'white']).toContain(s.choice);
    writeAppearance(dir, s);
    const back = raw(dir);
    expect(Object.keys(back['colourState'] as object).sort()).toEqual(['selections', 'version']);
    expect(readAppearance(dir, noSay)).toEqual(s);
    pristine();
  });
});

describe('prototype keys from raw JSON text', () => {
  it('__proto__ / constructor / prototype keys in colourState, selections and choices are inert and not written back', () => {
    const dir = folder();
    storeText(
      dir,
      `{"version":1,"choice":"white","layout":"rekha","motion":"off","moving":false,
        "favourites":["white","own-abc123"],
        "own":[{"id":"own-abc123","name":"Own name","base":"dark","accent":"#5aa2ff"}],
        "seconds":{"own-abc123":"#e0a040"},
        "arrangement":"night",
        "colourState":{"version":1,"__proto__":{"polluted":1,"version":1},
          "constructor":{"prototype":{"polluted":1}},
          "selections":{"__proto__":{"console":{"mode":"chosen","id":"black"},"polluted":1},
            "constructor":{"mode":"chosen","id":"black"},
            "prototype":{"mode":"chosen","id":"black"},
            "hasOwnProperty":{"mode":"chosen","id":"black"},
            "night":{"mode":"chosen","id":"white","__proto__":{"polluted":1}},
            "studio":{"mode":"chosen","id":"black"}}}}`,
    );
    const s = readAppearance(dir, noSay);
    pristine();
    expect(s).toMatchObject(keptFields);
    expect(s.arrangement).toBe('night');
    // night's choice carried an own __proto__ key: a strict object must refuse it (zod v4 strict).
    expect(s.colourState.selections).toEqual({
      night: { mode: 'system' },
      studio: { mode: 'chosen', id: 'black' },
    });
    expect(Object.getPrototypeOf(s.colourState.selections)).toBe(Object.prototype);
    writeAppearance(dir, s);
    const text = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
    expect(text).not.toContain('__proto__');
    expect(text).not.toContain('constructor');
    expect(text).not.toContain('polluted');
    pristine();
  });
  it('a top-level __proto__ key in the file cannot set the arrangement or colours', () => {
    const dir = folder();
    storeText(
      dir,
      `{"__proto__":{"arrangement":"night","colourState":{"version":1,"selections":{"console":{"mode":"chosen","id":"black"}}}},
        "version":1,"choice":"follow","motion":"off"}`,
    );
    const s = readAppearance(dir, noSay);
    pristine();
    expect(s.arrangement).toBe('console');
    expect(s.choice).toBe('follow');
    expect(s.colourState).toEqual({ version: 1, selections: { console: { mode: 'system' } } });
  });
  it('arrangement values that are prototype names or other types fall back to console without setting aside', () => {
    const dir = folder();
    for (const arrangement of [
      '__proto__',
      'constructor',
      'toString',
      'hasOwnProperty',
      'CONSOLE',
      0,
      ['console'],
      true,
      'console\u0000',
    ]) {
      store(dir, { ...base, arrangement });
      const s = readAppearance(dir, noSay);
      expect(s.arrangement).toBe('console');
      expect(s).toMatchObject(keptFields);
    }
    pristine();
  });
});

describe('the write path re-validates whatever Main holds', () => {
  it('a forged in-memory arrangement or colourState is written as console / filtered selections', () => {
    const dir = folder();
    const forged = {
      ...readAppearance(dir, () => undefined),
      arrangement: '../../evil' as never,
      colourState: {
        version: 1,
        selections: {
          console: { mode: 'chosen', id: '../white' },
          night: { mode: 'chosen', id: 'white' },
          ['__proto__' as string]: { mode: 'chosen', id: 'black' },
          evil: { mode: 'chosen', id: 'black' },
        },
      } as never,
    } satisfies AppearanceSettings;
    writeAppearance(dir, forged);
    const back = raw(dir);
    expect(back['arrangement']).toBe('console');
    expect(back['colourState']).toEqual({
      version: 1,
      selections: { console: { mode: 'system' }, night: { mode: 'chosen', id: 'white' } },
    });
    expect(readdirSync(dir)).toEqual([APPEARANCE_FILE]);
  });
});

describe('the choose-string route (the existing IPC argument)', () => {
  it('only the eight exact commands parse; everything else is null', () => {
    for (const id of ARRANGEMENT_IDS) expect(parseArrangementChoiceCommand(`arrangement:${id}`)).toBe(id);
    for (const bad of [
      'arrangement:',
      'arrangement:__proto__',
      'arrangement:constructor',
      'arrangement:toString',
      'arrangement:hasOwnProperty',
      'arrangement:Console',
      'arrangement:console\u0000',
      'arrangement: console',
      'ARRANGEMENT:console',
      ' arrangement:console',
      'arrangement:console'.padEnd(81, ' '),
      `arrangement:${'a'.repeat(1_000_000)}`,
      'arrangement:saral',
      'arrangement:../console',
      42,
      null,
      undefined,
      { toString: () => 'arrangement:console' },
      ['arrangement:console'],
    ])
      expect(parseArrangementChoiceCommand(bad)).toBeNull();
  });
  it('service.choose refuses every non-command, non-appearance string and changes nothing on disk', () => {
    const dir = folder();
    store(dir, {
      ...base,
      arrangement: 'studio',
      colourState: { version: 1, selections: { studio: { mode: 'chosen', id: 'white' } } },
    });
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    const before = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
    for (const bad of [
      'arrangement:__proto__',
      'arrangement:constructor',
      '__proto__',
      'constructor',
      'toString',
      'arrangement:',
      'own-',
      'x'.repeat(100_000),
    ])
      expect(service.choose(bad)).toBe(false);
    expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')).toBe(before);
    expect(service.view().arrangement).toBe('console');
    // White's nearest of the approved ones, worked out as the file is read: the file itself stays as it was.
    expect(service.choice).toBe('s59');
    pristine();
  });
  it('a deleted own appearance another arrangement remembered is chosen by nothing any more, now or after a restart', () => {
    const dir = folder();
    store(dir, {
      ...base,
      choice: 'follow',
      arrangement: 'console',
      colourState: {
        version: 1,
        selections: { console: { mode: 'system' }, night: { mode: 'chosen', id: 'own-abc123' } },
      },
    });
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    expect(service.remove('own-abc123')).toBe(true);
    expect(service.choose('arrangement:night')).toBe(false);
    expect(service.choice).toBe('follow');
    expect(service.shown().base).toBe('light');
    expect(raw(dir)['colourState']).toEqual({ version: 1, selections: { console: { mode: 'system' } } });
    const again = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    expect(again.choice).toBe('follow');
  });
  it('an arrangement asked for says nothing in the log', () => {
    const dir = folder();
    const said: string[] = [];
    const service = createConsoleAppearanceService({ userData: dir, say: (l) => said.push(l) });
    service.start(new Computer(false));
    said.length = 0;
    service.choose('arrangement:big-live');
    service.choose('arrangement:console');
    expect(said).toEqual([]);
  });
});

describe('migration: idempotent, interruption-safe', () => {
  it('reading a legacy file twice without a write gives the same result; read-write-read is a fixed point', () => {
    for (const choice of ['saffron', 'black', 'white', 'follow', 'own-abc123', 'diwali']) {
      const dir = folder();
      store(dir, { ...base, choice });
      const legacyText = readFileSync(join(dir, APPEARANCE_FILE), 'utf8');
      const a = readAppearance(dir, noSay);
      const b = readAppearance(dir, noSay);
      expect(b).toEqual(a);
      expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')).toBe(legacyText); // reading never writes
      writeAppearance(dir, a);
      const c = readAppearance(dir, noSay);
      expect(c).toEqual(a);
      writeAppearance(dir, c);
      expect(readAppearance(dir, noSay)).toEqual(a);
      expect(a).toMatchObject(keptFields);
    }
  });
  it('a write cut short (a left-over .writing file) leaves the old file read, and the next write replaces both', () => {
    const dir = folder();
    store(dir, { ...base, choice: 'saffron' });
    writeFileSync(join(dir, `${APPEARANCE_FILE}.writing`), '{"version":1,"choice":"bla');
    const s = readAppearance(dir, noSay);
    expect(s.choice).toBe('follow');
    expect(s).toMatchObject(keptFields);
    writeAppearance(dir, { ...s, arrangement: 'mirror' });
    expect(existsSync(join(dir, `${APPEARANCE_FILE}.writing`))).toBe(false);
    expect(readAppearance(dir, noSay).arrangement).toBe('mirror');
  });
  it('a corrupt (cut short) file is set aside as before and Main starts on defaults', () => {
    const dir = folder();
    storeText(dir, '{"version":1,"choice":"white","arrangement":"night","colourState":{"version":1,"sel');
    const said: string[] = [];
    const s = readAppearance(dir, (l) => said.push(l));
    expect(s.arrangement).toBe('console');
    expect(s.choice).toBe('follow');
    expect(said.length).toBe(1);
    expect(said[0]).not.toMatch(/Users|night|white/u);
  });
});

describe('downgrade: the real alpha.28 reader (d516cc4d0 appearance-file.ts) on files this commit writes', () => {
  it('reads every field it knows, ignores arrangement and colourState, never sets the file aside', () => {
    for (const choice of ['follow', 's31', 's55', 'own'] as const) {
      const dir = folder();
      const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
      service.start(new Computer(true));
      service.make({ name: 'Own name', base: 'dark', accent: '#5aa2ff' });
      const own = service.own()[0];
      if (!own) throw new Error('The custom appearance must exist for the independent downgrade check.');
      service.setFavourite('s31', true);
      service.setMotion('off');
      service.setSwitches('tide');
      const chosen = choice === 'own' ? own.id : choice;
      expect(service.choose(chosen)).toBe(true);
      const old = readAppearance28(dir, noSay);
      expect(old).toMatchObject({ choice: chosen, layout: 'saral', motion: 'off', favourites: ['s31'] });
      expect(old.own.map((o) => o.id)).toEqual([own.id]);
      expect('arrangement' in old).toBe(false);
      expect('colourState' in old).toBe(false);
      expect('switches' in old).toBe(false);
    }
  });
});
