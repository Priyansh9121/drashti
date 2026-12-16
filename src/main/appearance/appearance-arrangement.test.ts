import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS } from '../../shared/appearance/arrangements';
import { arrangementChoiceCommand } from '../../shared/appearance/combination-selection';
import { APPEARANCE_FILE, readAppearance, writeAppearance } from './appearance-file';
import { AppearanceService, type ComputerTheme } from './appearance-service';
import legacy from './legacy-appearance-ids.v1.json';

const folder = () => mkdtempSync(join(tmpdir(), 'ui29-arrangement-'));
const old = (choice = 'follow', layout = 'saral') => ({
  version: 1,
  choice,
  layout,
  motion: 'off',
  moving: false,
  favourites: ['white', 'own-abc123'],
  own: [{ id: 'own-abc123', name: 'Own name', base: 'dark', accent: '#5aa2ff' }],
  seconds: { 'own-abc123': '#e0a040' },
});
const store = (dir: string, value: unknown) =>
  writeFileSync(join(dir, APPEARANCE_FILE), JSON.stringify(value));
class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

describe('existing appearance file arrangement and migration state', () => {
  it('starts at console with a versioned system colour choice and unchanged defaults', () => {
    const settings = readAppearance(folder(), () => undefined);
    expect(settings).toMatchObject({
      arrangement: 'console',
      layout: 'saral',
      choice: 'follow',
      colourState: { version: 1, selections: { console: { mode: 'system' } } },
    });
  });
  it('allows only twenty approved arrangement IDs; unknown values preserve every unrelated field', () => {
    const dir = folder();
    for (const arrangement of [
      ...ARRANGEMENT_IDS,
      'saral',
      'ek',
      'rekha',
      'night-studio',
      '../console',
      'console ',
      null,
      {},
    ]) {
      store(dir, { ...old('white', 'rekha'), arrangement });
      const settings = readAppearance(dir, () => {
        throw new Error('An unknown arrangement must not set aside the appearance file.');
      });
      expect(settings.arrangement).toBe(
        ARRANGEMENT_IDS.some((id) => id === arrangement) ? arrangement : 'console',
      );
      expect(settings).toMatchObject({
        layout: 'rekha',
        choice: 'white',
        motion: 'off',
        moving: false,
        favourites: ['white', 'own-abc123'],
        own: [{ id: 'own-abc123', name: 'Own name', base: 'dark', accent: '#5aa2ff', second: '#e0a040' }],
      });
    }
  });
  it('migrates EVERY independent legacy fixture id and leaves all three density settings untouched', () => {
    expect(legacy.baseline).toBe('d516cc4d0a39c50de81651aee58fbd55379af1d5');
    expect(legacy.ids).toContain('black');
    expect(legacy.ids).toContain('white');
    const dir = folder();
    for (const layout of ['saral', 'ek', 'rekha'])
      for (const choice of [...legacy.ids, 'follow', 'own-abc123', 'own-gone999', 'unknown']) {
        store(dir, old(choice, layout));
        const settings = readAppearance(dir, () => {
          throw new Error('The legacy file must remain readable.');
        });
        // Black, White and one's own appearance still in the file's own list stay chosen (lead ruling 22:04,
        // bh-upgrade BH-UP-1); an own id no longer in the list ('own-gone999') follows the computer, as retired ones do.
        const kept = choice === 'black' || choice === 'white' || choice === 'own-abc123';
        expect(settings.layout).toBe(layout);
        expect(settings.choice).toBe(kept ? choice : 'follow');
        expect(settings.colourState).toEqual({
          version: 1,
          selections: {
            console: kept ? { mode: 'chosen', id: choice } : { mode: 'system' },
          },
        });
      }
  });
  it('distinguishes new same-ID choices from retired appearances and filters bad memories individually', () => {
    const dir = folder();
    store(dir, {
      ...old('saffron'),
      arrangement: 'night',
      colourState: {
        version: 1,
        selections: {
          console: { mode: 'chosen', id: 'saffron' },
          night: { mode: 'chosen', id: 'teal' },
          studio: { mode: 'chosen', id: 'x'.repeat(81) },
          saral: { mode: 'chosen', id: 'black' },
          mirror: { mode: 'chosen', id: '../white' },
        },
      },
    });
    expect(readAppearance(dir, () => undefined).colourState).toEqual({
      version: 1,
      selections: { console: { mode: 'chosen', id: 'saffron' }, night: { mode: 'chosen', id: 'teal' } },
    });
  });
  it('round-trips arrangement and all memories on the existing path, preserving own seconds and every other field', () => {
    const dir = folder();
    store(dir, {
      ...old('white', 'ek'),
      arrangement: 'studio',
      colourState: {
        version: 1,
        selections: { console: { mode: 'chosen', id: 'plum' }, studio: { mode: 'system' } },
      },
    });
    const settings = readAppearance(dir, () => undefined);
    writeAppearance(dir, settings);
    expect(readAppearance(dir, () => undefined)).toEqual(settings);
    const raw = JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;
    expect(raw).toMatchObject({
      version: 1,
      arrangement: 'studio',
      layout: 'ek',
      seconds: { 'own-abc123': '#e0a040' },
      colourState: settings.colourState,
    });
  });
});

describe('the existing choose-string Main path', () => {
  it('applies every legacy choice on both real system preferences before the first snapshot', () => {
    const dir = folder();
    for (const dark of [false, true])
      for (const choice of legacy.ids) {
        store(dir, { ...old(choice, 'rekha'), own: [], seconds: {} });
        const service = new AppearanceService({ userData: dir, say: () => undefined });
        const computer = new Computer(dark);
        service.start(computer);
        expect(service.choice).toBe(choice === 'black' || choice === 'white' ? choice : 'follow');
        expect(service.shown().id).toBe(
          choice === 'black' || choice === 'white' ? choice : dark ? 'black' : 'white',
        );
        expect(service.view()).toMatchObject({
          arrangement: 'console',
          layout: 'rekha',
          motion: 'off',
          moving: false,
        });
      }
  });
  it('turns stale active new memories back into system mode without pinning native light/dark', () => {
    const dir = folder();
    store(dir, {
      ...old('unknown'),
      colourState: {
        version: 1,
        selections: { console: { mode: 'chosen', id: 'unknown' }, night: { mode: 'chosen', id: 'white' } },
      },
    });
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    const computer = new Computer(false);
    service.start(computer);
    expect(service.choice).toBe('follow');
    expect(computer.themeSource).toBe('system');
    computer.shouldUseDarkColors = true;
    computer.emit('updated');
    expect(service.shown().id).toBe('black');
    expect(service.choose(arrangementChoiceCommand('night'))).toBe(true);
    expect(service.choice).toBe('white');
  });
  it('remembers explicit Black/White by arrangement through switches and restart, and uses system mode otherwise', () => {
    const dir = folder();
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    expect(service.choose('black')).toBe(true);
    expect(service.choose(arrangementChoiceCommand('night'))).toBe(true);
    expect(service.choice).toBe('follow');
    expect(service.shown().id).toBe('white');
    expect(service.choose('white')).toBe(true);
    expect(service.choose(arrangementChoiceCommand('console'))).toBe(true);
    expect(service.choice).toBe('black');
    const again = new AppearanceService({ userData: dir, say: () => undefined });
    again.start(new Computer(true));
    expect(again.choice).toBe('black');
    expect(again.choose(arrangementChoiceCommand('night'))).toBe(true);
    expect(again.choice).toBe('white');
    expect(again.setLayout('ek')).toBe(true);
    expect(again.choose(arrangementChoiceCommand('mirror'))).toBe(true);
    expect(again.choice).toBe('follow');
    expect(again.now().layout).toBe('ek');
  });
  it('persists only valid arrangement commands and exposes changes through existing snapshots', () => {
    const dir = folder();
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    for (const id of ARRANGEMENT_IDS) {
      expect(service.choose(arrangementChoiceCommand(id))).toBe(true);
      expect(service.view().arrangement).toBe(id);
      expect(service.now().arrangement).toBe(id);
      expect(readAppearance(dir, () => undefined).arrangement).toBe(id);
      expect(new AppearanceService({ userData: dir, say: () => undefined }).view().arrangement).toBe(id);
    }
    for (const command of [
      'arrangement:saral',
      'arrangement:../console',
      'arrangement:night-studio',
      'arrangement:console ',
    ])
      expect(service.choose(command)).toBe(false);
    expect(service.view().arrangement).toBe('paired-bays');
  });
});
