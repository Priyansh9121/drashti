import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { APPEARANCE_FILE, isNewInstall } from './appearance-file';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import { hexToOklch } from '../../shared/appearance/colours/oklch';
import { IPC } from '../../shared/bridge/ipc';
import { type ComputerTheme, createConsoleAppearanceService } from './appearance-service';

/*
 * The appearance this computer shows (Sessions 39–40), in the main process: kept per computer in its file, read
 * at the start (one that cannot be read set aside, the computer followed), Follow the computer following it
 * turning light or dark, one's own made only when every rule is met and deleted (the computer followed again
 * if it was in use), and interface motion kept with it. A stand-in computer theme and window; made-up names.
 */

class Computer extends EventEmitter implements ComputerTheme {
  source: 'system' | 'light' | 'dark' = 'system';
  constructor(public dark: boolean) {
    super();
  }
  get themeSource() {
    return this.source;
  }
  set themeSource(s: 'system' | 'light' | 'dark') {
    this.source = s;
    this.emit('updated');
  }
  get shouldUseDarkColors() {
    return this.source === 'system' ? this.dark : this.source === 'dark';
  }
  /** The computer turning light or dark by itself. */
  turn(dark: boolean) {
    this.dark = dark;
    this.emit('updated');
  }
}

/** A window of Drashti's own, as the service sees it. */
function aWindow() {
  const sent: unknown[] = [];
  const channels: string[] = [];
  const colours: string[] = [];
  const events = new EventEmitter();
  let visible = true;
  let minimized = false;
  const win = {
    isDestroyed: () => false,
    isVisible: () => visible,
    isMinimized: () => minimized,
    on: events.on.bind(events),
    setBackgroundColor: (c: string) => colours.push(c),
    once: events.once.bind(events),
    webContents: {
      isDestroyed: () => false,
      send: (channel: string, payload: unknown) => {
        channels.push(channel);
        sent.push(payload);
      },
    },
  };
  return {
    win,
    sent,
    channels,
    colours,
    change: (event: 'hide' | 'show' | 'minimize' | 'restore' | 'closed') => {
      if (event === 'hide') visible = false;
      if (event === 'show') visible = true;
      if (event === 'minimize') minimized = true;
      if (event === 'restore') minimized = false;
      events.emit(event);
    },
  };
}

/** The owner's colours of one family (approved-appearance.ts), by id. */
const idsOf = (family: string) => APPROVED_APPEARANCES_30.filter((a) => a.family === family).map((a) => a.id);

/** What Follow the computer shows on a dark computer and on a light one: the first approved colour of each. */
const DARK = APPROVED_APPEARANCES_30.find((a) => a.base === 'dark')?.id ?? '';
const LIGHT = APPROVED_APPEARANCES_30.find((a) => a.base === 'light')?.id ?? '';

const fresh = () => mkdtempSync(join(tmpdir(), 'drashti-appearance-'));
const kept = (dir: string) =>
  JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;

describe('AppearanceService', () => {
  it('tells only the native window that hides or minimizes, even when page visibility stays visible', () => {
    const service = createConsoleAppearanceService({ userData: fresh(), say: () => undefined });
    const operator = aWindow();
    const other = aWindow();
    service.track(operator.win as never);
    service.track(other.win as never);
    service.setMotion('lively');
    expect(operator.sent.at(-1)).toMatchObject({ windowVisible: true });
    const otherCount = other.sent.length;
    for (const event of ['hide', 'show', 'minimize', 'restore'] as const) {
      const before = operator.sent.length;
      operator.change(event);
      expect(operator.sent).toHaveLength(before + 1);
      expect(operator.sent.at(-1)).toMatchObject({ windowVisible: event === 'show' || event === 'restore' });
      // Not as a change of the look, for which the page is drawn anew (alpha.33).
      expect(operator.channels.at(-1)).toBe(IPC.appearance.seen);
      expect(other.sent).toHaveLength(otherCount);
    }
    operator.change('hide');
    service.setMoving(false);
    expect(operator.sent.at(-1)).toMatchObject({ moving: false, windowVisible: false });
    expect(other.sent.at(-1)).toMatchObject({ moving: false, windowVisible: true });
    operator.change('closed');
    const closedCount = operator.sent.length;
    service.setMoving(true);
    expect(operator.sent).toHaveLength(closedCount);
  });

  it('draws the window first and the native parts a while later, once however many are tried; Follow asks the computer first', () => {
    vi.useFakeTimers();
    try {
      const service = createConsoleAppearanceService({
        userData: fresh(),
        say: () => undefined,
        nativeAfter: 1000,
      });
      const computer = new Computer(true);
      service.start(computer);
      const told = vi.fn();
      computer.on('updated', told);
      const operator = aWindow();
      service.track(operator.win as never);
      service.choose(LIGHT);
      expect(operator.sent.at(-1)).toMatchObject({ id: LIGHT, base: 'light' });
      vi.advanceTimersByTime(900);
      service.choose(DARK);
      vi.advanceTimersByTime(900);
      service.choose(LIGHT);
      vi.advanceTimersByTime(999);
      expect(computer.themeSource).toBe('system');
      expect(told).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(computer.themeSource).toBe('light');
      expect(told).toHaveBeenCalledOnce();
      service.choose(DARK);
      service.choose('follow');
      expect(computer.themeSource).toBe('system');
      expect(operator.sent.at(-1)).toMatchObject({ id: DARK, base: 'dark' });
      // What was still to come for a colour left again is not done over it, nor after the end.
      vi.advanceTimersByTime(5000);
      expect(computer.themeSource).toBe('system');
      service.choose(LIGHT);
      service.stop();
      vi.advanceTimersByTime(5000);
      expect(computer.themeSource).toBe('system');
    } finally {
      vi.useRealTimers();
    }
  });

  it('includes native visibility in the first per-window snapshot, without changing global settings', () => {
    const service = createConsoleAppearanceService({ userData: fresh(), say: () => undefined });
    const operator = aWindow();
    expect(service.nowFor(operator.win as never)).toMatchObject({ windowVisible: true });
    operator.change('hide');
    expect(service.nowFor(operator.win as never)).toMatchObject({ windowVisible: false });
    expect(service.nowFor(null)).toMatchObject({ windowVisible: false });
    expect(service.now()).not.toHaveProperty('windowVisible');
  });

  it('draws the access page in the colour it keeps to, whatever is chosen, and nothing else in it', () => {
    const service = createConsoleAppearanceService({ userData: fresh(), say: () => undefined });
    service.start(new Computer(false));
    const { win } = aWindow();
    for (const chosen of ['s82', 's75']) {
      expect(service.choose(chosen)).toBe(true);
      expect(service.nowFor(win as never, 's83')).toMatchObject({ id: 's83', base: 'dark' });
      expect(service.nowFor(win as never, 's83').vars['--console-mat']).toBe('glass');
      expect(service.background('s83')).toBe('#060505');
      expect(service.now().id).toBe(chosen);
      expect(service.nowFor(win as never).id).toBe(chosen);
      expect(service.background()).not.toBe('#060505');
    }
    // One there is not: the colour chosen, as every other window.
    expect(service.nowFor(win as never, 'none').id).toBe('s75');
  });

  it('tells the access page what comes after it was drawn, the graphics chip’s word too, in the colour it keeps to', () => {
    let chip: 'unknown' | 'yes' = 'unknown';
    const service = createConsoleAppearanceService({
      userData: fresh(),
      say: () => undefined,
      chip: () => chip,
    });
    service.start(new Computer(false));
    expect(service.choose('s82')).toBe(true);
    const access = aWindow();
    const other = aWindow();
    service.track(access.win as never, 's83');
    service.track(other.win as never);
    chip = 'yes';
    service.chipMayHaveChanged();
    expect(access.sent.at(-1)).toMatchObject({ id: 's83', base: 'dark', chip: 'yes' });
    expect(access.colours.at(-1)).toBe('#060505');
    expect(other.sent.at(-1)).toMatchObject({ id: 's82', chip: 'yes' });
    expect(other.colours.at(-1)).not.toBe('#060505');
    // Another colour chosen, and its window shown: it stays in its own.
    expect(service.choose('s75')).toBe(true);
    expect(access.sent.at(-1)).toMatchObject({ id: 's83' });
    // The same page looked again (it was loaded anew): its window is still told once of each thing.
    service.track(access.win as never, 's83');
    const told = access.sent.length;
    access.change('show');
    expect(access.sent.slice(told)).toMatchObject([{ id: 's83' }]);
  });

  it('follows the computer by default, turning with it, and tells each window at once', () => {
    const dir = fresh();
    const said: string[] = [];
    const service = createConsoleAppearanceService({ userData: dir, say: (l) => said.push(l) });
    const computer = new Computer(true);
    service.start(computer);
    const { win, sent, colours } = aWindow();
    service.track(win as never);
    expect(service.choice).toBe('follow');
    expect(computer.source).toBe('system');
    expect(service.shown().id).toBe(DARK);
    computer.turn(false);
    expect(service.shown().id).toBe(LIGHT);
    expect(colours.at(-1)).toBe(service.shown().colours.ink);
    expect((sent.at(-1) as { id: string }).id).toBe(LIGHT);
    expect(existsSync(join(dir, APPEARANCE_FILE))).toBe(false);
  });

  it('keeps a choice for the next start, and the native parts take its base', () => {
    const dir = fresh();
    const first = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    const computer = new Computer(true);
    first.start(computer);
    expect(first.choose(LIGHT)).toBe(true);
    expect(computer.source).toBe('light');
    expect(first.choose('no-such-one')).toBe(false);
    expect(kept(dir)).toMatchObject({ version: 1, choice: LIGHT, motion: 'calm', own: [] });
    const again = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    again.start(new Computer(true));
    expect(again.shown().id).toBe(LIGHT);
    // The computer turning dark changes nothing while another is chosen.
    expect(again.background()).toBe(again.shown().colours.ink);
  });

  it('tells the windows of a choice before the file has it, and keeps it though one cannot be told', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    service.choose(DARK);
    const { win } = aWindow();
    const onDisk: unknown[] = [];
    win.webContents.send = () => onDisk.push(kept(dir)['choice']);
    service.track(win as never);
    expect(service.choose(LIGHT)).toBe(true);
    expect(onDisk).toEqual([DARK]);
    expect(kept(dir)['choice']).toBe(LIGHT);
    service.onChanged(() => {
      throw new Error('a menu that cannot be told');
    });
    expect(() => service.choose(DARK)).toThrow('cannot be told');
    expect(kept(dir)['choice']).toBe(DARK);
  });

  it('a choice that cannot be written stands until Drashti closes, and the log says so', () => {
    const dir = fresh();
    const said: string[] = [];
    const service = createConsoleAppearanceService({ userData: dir, say: (l) => said.push(l) });
    service.start(new Computer(true));
    service.choose(DARK);
    // What is written first and then moved to its place: a folder there lets nothing be written, on any computer.
    mkdirSync(join(dir, `${APPEARANCE_FILE}.writing`));
    const { win, sent } = aWindow();
    service.track(win as never);
    expect(service.choose(LIGHT)).toBe(true);
    expect(service.shown().id).toBe(LIGHT);
    expect(sent.at(-1)).toMatchObject({ id: LIGHT });
    expect(said.join('\n')).toContain('the choice could not be kept for the next start');
    // The next start has the one before, whole.
    const again = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    again.start(new Computer(true));
    expect(again.shown().id).toBe(DARK);
    // Unless it can be written as Drashti quits: nobody was told to choose again.
    expect(service.setSwitches('tide')).toBe(true);
    rmSync(join(dir, `${APPEARANCE_FILE}.writing`), { recursive: true });
    service.stop();
    expect(kept(dir)).toMatchObject({ choice: LIGHT, switches: 'tide' });
    // Written, a quit writes nothing more.
    rmSync(join(dir, APPEARANCE_FILE));
    service.stop();
    expect(existsSync(join(dir, APPEARANCE_FILE))).toBe(false);
  });

  it('sets aside a file it cannot read and follows the computer, saying so', () => {
    const dir = fresh();
    writeFileSync(join(dir, APPEARANCE_FILE), '{"version":1,"choice":');
    const said: string[] = [];
    const service = createConsoleAppearanceService({ userData: dir, say: (l) => said.push(l) });
    expect(service.choice).toBe('follow');
    expect(said.join('\n')).toContain(`${APPEARANCE_FILE} could not be read`);
    expect(readdirSync(dir).some((f) => f.startsWith('drashti-appearance.unreadable-'))).toBe(true);
  });

  it('cleans one’s own name as Rename… cleans one: nothing visible is no name, a hidden mark is left out (X14)', () => {
    const service = createConsoleAppearanceService({ userData: fresh(), say: () => undefined });
    service.start(new Computer(false));
    expect(service.make({ name: '\u200B\u2060\u00AD', base: 'dark', accent: '#5aa2ff' })).toMatchObject({
      ok: false,
    });
    const made = service.make({ name: 'Placeholder\u200E\town', base: 'dark', accent: '#5aa2ff' });
    expect(made.ok).toBe(true);
    expect(service.own().map((a) => a.name)).toEqual(['Placeholder own']);
  });

  it('makes one’s own only when every rule is met, chooses it, and deletes it back to the computer’s', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    const refused = service.make({ name: 'Placeholder near LIVE', base: 'dark', accent: '#d0302f' });
    expect(refused).toMatchObject({ ok: false });
    expect(refused.ok ? '' : refused.message).toContain('LIVE’s red');
    const taken = APPROVED_APPEARANCES_30[0]?.name ?? '';
    expect(service.make({ name: taken.toUpperCase(), base: 'dark', accent: '#5aa2ff' })).toEqual({
      ok: false,
      message: `There is already one called “${taken.toUpperCase()}”: give it another name.`,
    });
    const made = service.make({ name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' });
    expect(made.ok).toBe(true);
    const id = made.ok ? made.id : '';
    expect(service.choice).toBe(id);
    expect(service.shown().colours.primary).toBe('#5aa2ff');
    expect(service.list().map((a) => a.id)).toContain(id);
    expect(service.remove(DARK)).toBe(false);
    expect(service.remove(id)).toBe(true);
    expect(service.choice).toBe('follow');
    expect(kept(dir)).toMatchObject({ choice: 'follow', own: [] });
  });

  it('keeps one’s own second colour beside the list, so a Drashti from before Session 42 still reads the file', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    const refused = service.make({
      name: 'Placeholder marks near LIVE',
      base: 'dark',
      accent: '#5aa2ff',
      second: '#d0302f',
    });
    expect(refused.ok ? '' : refused.message).toContain('This second colour is too close to');
    const made = service.make({
      name: 'Placeholder second',
      base: 'dark',
      accent: '#5aa2ff',
      second: '#3aa0d8',
    });
    expect(made.ok).toBe(true);
    const id = made.ok ? made.id : '';
    // The list's entries keep exactly what they kept before (alpha.7 refuses any other field in them).
    const file = kept(dir) as { own: Record<string, unknown>[]; seconds: Record<string, string> };
    expect(Object.keys(file.own[0] ?? {}).sort()).toEqual(['accent', 'base', 'id', 'name']);
    expect(file.seconds).toEqual({ [id]: '#3aa0d8' });
    const again = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    again.start(new Computer(false));
    expect(again.own()).toEqual([
      { id, name: 'Placeholder second', base: 'dark', accent: '#5aa2ff', second: '#3aa0d8' },
    ]);
    const shown = again.shown();
    expect(shown.id).toBe(id);
    // Its own hue, moved in lightness only as far as its rules need.
    expect(Math.abs(hexToOklch(shown.decoration.second).h - hexToOklch('#3aa0d8').h)).toBeLessThan(6);
    // Deleted, its second colour goes with it.
    expect(again.remove(id)).toBe(true);
    expect(kept(dir)).toMatchObject({ own: [], seconds: {} });
  });

  it('reads the independent alpha.7 fixture, migrates retired colour choices and retains custom recipes and motion', () => {
    for (const [choice, chosen, shown] of [
      ['follow', 'follow', DARK],
      // The nearest of the approved ones to White's own ground.
      ['white', 's59', 's59'],
      ['saffron', 'follow', DARK],
      // One's own, still in the file's own list, stays chosen; an own id no longer there follows the computer (lead
      // ruling 22:04, bh-upgrade BH-UP-1).
      ['own-a1b2c3d4e5f6', 'own-a1b2c3d4e5f6', 'own-a1b2c3d4e5f6'],
      ['own-gone999', 'follow', DARK],
    ] as const) {
      const dir = fresh();
      writeFileSync(
        join(dir, APPEARANCE_FILE),
        JSON.stringify({
          version: 1,
          choice,
          motion: 'lively',
          own: [{ id: 'own-a1b2c3d4e5f6', name: 'Placeholder kept', base: 'light', accent: '#0b5c7a' }],
        }),
      );
      const said: string[] = [];
      const service = createConsoleAppearanceService({ userData: dir, say: (l) => said.push(l) });
      service.start(new Computer(true));
      expect(said, choice).toEqual([]);
      expect(service.choice).toBe(chosen);
      expect(service.shown().id).toBe(shown);
      expect(service.view().arrangement).toBe('console');
      expect(service.now().motion).toBe('lively');
      expect(service.own()).toEqual([
        { id: 'own-a1b2c3d4e5f6', name: 'Placeholder kept', base: 'light', accent: '#0b5c7a' },
      ]);
    }
  });

  it('keeps the interface motion with it, and refuses one it does not know', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    expect(service.setMotion('lively')).toBe(true);
    expect(service.setMotion('bouncy')).toBe(false);
    expect(service.now().motion).toBe('lively');
    expect(kept(dir)).toMatchObject({ motion: 'lively' });
  });

  it('has one Layout, Saral (alpha.30): one kept before opens in it, and nothing is written', () => {
    const dir = fresh();
    const text = JSON.stringify({ version: 1, choice: 'follow', motion: 'lively', own: [], layout: 'rekha' });
    writeFileSync(join(dir, APPEARANCE_FILE), text);
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    expect(service.now().layout).toBe('saral');
    expect(service.view().layout).toBe('saral');
    expect(sent).toEqual([]);
    expect(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')).toBe(text);
  });

  it('a file from before the Layout reads as Saral; a Layout it does not know reads as Saral, and the rest of the file is kept', () => {
    const before = fresh();
    writeFileSync(
      join(before, APPEARANCE_FILE),
      JSON.stringify({ version: 1, choice: 'black', motion: 'lively', own: [], moving: false }),
    );
    const old = createConsoleAppearanceService({ userData: before, say: () => undefined });
    expect(old.now().layout).toBe('saral');
    expect(old.now().motion).toBe('lively');
    expect(old.now().moving).toBe(false);
    // Black's nearest of the approved ones.
    expect(old.choice).toBe('s55');
    const later = fresh();
    const said: string[] = [];
    writeFileSync(
      join(later, APPEARANCE_FILE),
      JSON.stringify({ version: 1, choice: 'black', motion: 'off', own: [], layout: 'from-a-later-drashti' }),
    );
    const read = createConsoleAppearanceService({ userData: later, say: (l) => said.push(l) });
    expect(read.now().layout).toBe('saral');
    expect(read.now().motion).toBe('off');
    expect(read.choice).toBe('s55');
    // Nothing was set aside.
    expect(readdirSync(later)).toEqual([APPEARANCE_FILE]);
    expect(said.join('\n')).not.toContain('could not be read');
  });

  it('a new install starts in Lively with the Ink switches and keeps them; a computer that had Drashti before stays as it was until chosen (alpha.24, alpha.32)', () => {
    // The owner's QA24-UI-3 ("more interactive and more animated"), lead 2's recommendation answered as recommended.
    const dir = fresh();
    const said: string[] = [];
    const first = createConsoleAppearanceService({
      userData: dir,
      say: (l) => said.push(l),
      newInstall: true,
    });
    first.start(new Computer(true));
    expect(first.now().motion).toBe('lively');
    expect(first.view().motion).toBe('lively');
    expect(first.choice).toBe('follow');
    expect(first.now()).toMatchObject({ switches: 'ink', moving: true });
    expect(kept(dir)).toMatchObject({
      version: 1,
      choice: 'follow',
      motion: 'lively',
      moving: true,
      switches: 'ink',
      own: [],
    });
    expect(said.join('\n')).toContain('interface motion lively, switches ink');
    // Its next start is no new install: what was kept stands.
    expect(isNewInstall(dir)).toBe(false);
    const again = createConsoleAppearanceService({ userData: dir, say: () => undefined, newInstall: false });
    expect(again.now().motion).toBe('lively');
    // Chosen Calm, it stays Calm.
    expect(again.setMotion('calm')).toBe(true);
    expect(createConsoleAppearanceService({ userData: dir, say: () => undefined }).now().motion).toBe('calm');
    // Chosen as the colour has them, they are never Ink again by themselves.
    expect(again.setSwitches('colour')).toBe(true);
    expect(createConsoleAppearanceService({ userData: dir, say: () => undefined }).now().switches).toBe(
      'glass',
    );
    // A computer that had Drashti before, with nothing chosen: Calm, and nothing written.
    const old = fresh();
    const before = createConsoleAppearanceService({ userData: old, say: () => undefined, newInstall: false });
    expect(before.now()).toMatchObject({ motion: 'calm', switches: 'glass' });
    expect(existsSync(join(old, APPEARANCE_FILE))).toBe(false);
  });

  it('a new install is a data folder with no role, no library and no appearance kept', () => {
    const dir = fresh();
    expect(isNewInstall(dir)).toBe(true);
    expect(isNewInstall(join(dir, 'not-made-yet'))).toBe(true);
    for (const name of ['drashti-role.json', 'drashti.sqlite', APPEARANCE_FILE]) {
      const had = fresh();
      writeFileSync(join(had, name), '{}');
      expect(isNewInstall(had), name).toBe(false);
    }
  });

  it('Moving is On until turned Off (Session 60, his safety rule), kept for the next start, and every window told', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    expect(service.now().moving).toBe(true);
    expect(service.view().moving).toBe(true);
    expect(service.setMoving(false)).toBe(true);
    expect(service.now().moving).toBe(false);
    expect((sent.at(-1) as { moving: boolean }).moving).toBe(false);
    expect(kept(dir)).toMatchObject({ moving: false });
    expect(createConsoleAppearanceService({ userData: dir, say: () => undefined }).now().moving).toBe(false);
  });

  it('Switches (alpha.31): each colour’s own until one is chosen, then that one in every window and at every start', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    // This computer's colour is one of glass, and so are the first of the list: the later ones are of metal.
    expect(service.now()).toMatchObject({ switches: 'glass', vars: { '--console-mat': 'glass' } });
    // Another thing kept says nothing of them: nobody has chosen.
    service.setMoving(false);
    expect(kept(dir)).not.toHaveProperty('switches');
    for (const [id, own] of [
      ['s82', 'glass'],
      ['s100', 'glass'],
      ['s76', 'plain'],
      ['s75', 'plain'],
      ['s02', 'plain'],
    ] as const) {
      expect(service.choose(id)).toBe(true);
      expect(service.now().switches, id).toBe(own);
    }
    // The window says that none is chosen, and which the colour has.
    expect(service.view()).toMatchObject({ switches: undefined, coloursSwitches: 'plain' });
    expect(service.setSwitches('tide')).toBe(true);
    expect(service.now().switches).toBe('tide');
    expect(service.view()).toMatchObject({ switches: 'tide', coloursSwitches: 'plain' });
    expect((sent.at(-1) as { switches: string }).switches).toBe('tide');
    expect(kept(dir)).toMatchObject({ switches: 'tide' });
    // Chosen, it stays whatever the colour, Plain as well.
    service.choose(LIGHT);
    expect(service.now().switches).toBe('tide');
    const next = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    expect(next.now().switches).toBe('tide');
    expect(next.setSwitches('plain')).toBe(true);
    expect(createConsoleAppearanceService({ userData: dir, say: () => undefined }).now().switches).toBe(
      'plain',
    );
  });

  it('Switches as the colour has them: the way back from a chosen one, whose word leaves the file', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    service.choose('s76');
    expect(service.setSwitches('neon')).toBe(true);
    expect(kept(dir)).toMatchObject({ switches: 'neon' });
    expect(service.setSwitches('colour')).toBe(true);
    expect(kept(dir)).not.toHaveProperty('switches');
    expect(service.now().switches).toBe('plain');
    // And they go with the colour again: the four-stop switch changes it.
    service.choose('s82');
    expect(service.now().switches).toBe('glass');
    expect(service.view()).toMatchObject({ switches: undefined, coloursSwitches: 'glass' });
    // A page that keeps to a colour of its own has that one's.
    expect(service.now('s76').switches).toBe('plain');
    const next = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    expect(next.view().switches).toBeUndefined();
  });

  it('Switches chosen again as they are: no file is written and no window is told', () => {
    const dir = fresh();
    const said: string[] = [];
    const service = createConsoleAppearanceService({ userData: dir, say: (line) => said.push(line) });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    const file = join(dir, APPEARANCE_FILE);
    // Never chosen, as the colour has them is what there is: not even a file is made for it.
    said.length = 0;
    const told = sent.length;
    expect(service.setSwitches('colour')).toBe(true);
    expect(existsSync(file)).toBe(false);
    expect([sent.length, said.length]).toEqual([told, 0]);
    expect(service.setSwitches('ink')).toBe(true);
    expect([sent.length, said.length]).toEqual([told + 1, 1]);
    // What a held key would do: the file is taken away, and nothing puts it back.
    rmSync(file);
    for (let i = 0; i < 5; i++) expect(service.setSwitches('ink')).toBe(true);
    expect(existsSync(file)).toBe(false);
    expect([sent.length, said.length]).toEqual([told + 1, 1]);
  });

  it('Switches there are none of are refused, and ones only a later Drashti knows are Plain, with all else kept', () => {
    const dir = fresh();
    const said: string[] = [];
    const service = createConsoleAppearanceService({ userData: dir, say: (line) => said.push(line) });
    service.start(new Computer(true));
    expect(service.setSwitches('neon')).toBe(true);
    for (const other of ['', 'lava', '__proto__', 'Neon', 'neon '])
      expect(service.setSwitches(other), other).toBe(false);
    expect(service.now().switches).toBe('neon');
    service.setFavourite(LIGHT, true);
    for (const later of ['lava-lamp', 7, null, { style: 'neon' }]) {
      writeFileSync(join(dir, APPEARANCE_FILE), JSON.stringify({ ...kept(dir), switches: later }));
      const next = createConsoleAppearanceService({ userData: dir, say: (line) => said.push(line) });
      expect(next.now().switches).toBe('plain');
      expect(next.view().favourites).toEqual([LIGHT]);
    }
    expect(said.join('\n')).not.toContain('could not be read');
  });

  it('a pre-Session60 file retains Moving On and no favourites while its retired colour follows the system', () => {
    const dir = fresh();
    writeFileSync(
      join(dir, APPEARANCE_FILE),
      JSON.stringify({ version: 1, choice: 'diwali', motion: 'calm', own: [], seconds: {} }),
    );
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    expect(service.choice).toBe('follow');
    expect(service.shown().id).toBe(DARK);
    expect(service.now().moving).toBe(true);
    expect(service.view().favourites).toEqual([]);
  });

  it('favourites (Session 60): starred and unstarred, kept in the order starred, one there is not refused', () => {
    const dir = fresh();
    const [first = '', second = ''] = idsOf('Classic');
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    expect(service.setFavourite(first, true)).toBe(true);
    expect(service.setFavourite(second, true)).toBe(true);
    expect(service.setFavourite(first, true)).toBe(true);
    expect(service.view().favourites).toEqual([first, second]);
    expect(service.setFavourite(first, false)).toBe(true);
    expect(service.setFavourite('nothing-at-all', true)).toBe(false);
    expect(service.view().favourites).toEqual([second]);
    expect(kept(dir)).toMatchObject({ favourites: [second] });
    expect(createConsoleAppearanceService({ userData: dir, say: () => undefined }).view().favourites).toEqual(
      [second],
    );
  });

  it('says what the shown appearance moves and whether this computer is slow (four logical cores or fewer)', () => {
    const dir = fresh();
    const slow = createConsoleAppearanceService({ userData: dir, say: () => undefined, cores: 4 });
    slow.start(new Computer(true));
    expect(slow.now().slow).toBe(true);
    slow.choose(idsOf('Jewels and metals')[0] ?? '');
    expect(slow.now().look).toEqual(['light', 'sweep']);
    slow.choose(idsOf('Simple')[0] ?? '');
    expect(slow.now().look).toEqual([]);
    // One's own has a metal's sheen on its bar, so the light passes over it too (alpha.31).
    expect(slow.make({ name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' }).ok).toBe(true);
    expect(slow.now().look).toEqual(['sweep']);
    const fast = createConsoleAppearanceService({ userData: dir, say: () => undefined, cores: 8 });
    fast.start(new Computer(true));
    expect(fast.now().slow).toBe(false);
  });

  it('says whether Chromium draws with a graphics chip: unknown until it has said, and every window told when it does', () => {
    const dir = fresh();
    let chip: 'unknown' | 'yes' | 'no' = 'unknown';
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined, chip: () => chip });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    expect(service.now().chip).toBe('unknown');
    chip = 'no';
    service.chipMayHaveChanged();
    expect(service.now().chip).toBe('no');
    expect((sent.at(-1) as { chip: string }).chip).toBe('no');
    // Told once: a second word that changes nothing tells no window again.
    const told = sent.length;
    service.chipMayHaveChanged();
    expect(sent.length).toBe(told);
  });

  it('tells a window made before Chromium named its GPU which one draws it, once', () => {
    const dir = fresh();
    const said: { gpu?: 'discrete' } = {};
    const service = createConsoleAppearanceService({
      userData: dir,
      say: () => undefined,
      chip: () => 'yes',
      gpu: () => said.gpu,
    });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    service.chipMayHaveChanged();
    expect((sent.at(-1) as { gpu?: string }).gpu).toBeUndefined();
    said.gpu = 'discrete';
    service.chipMayHaveChanged();
    expect(sent.at(-1)).toMatchObject({ chip: 'yes', gpu: 'discrete' });
    const told = sent.length;
    service.chipMayHaveChanged();
    expect(sent.length).toBe(told);
  });

  it('uses Depth in Follow and named choices while retaining their palettes and native notifications', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    const computer = new Computer(true);
    service.start(computer);
    const { win, sent } = aWindow();
    service.track(win as never);
    // Follow the computer, the default: the approved dark one or light one, in Depth.
    expect(service.now()).toMatchObject({ id: DARK, depth: true });
    computer.turn(false);
    expect(service.now()).toMatchObject({ id: LIGHT, depth: true });
    expect((sent.at(-1) as { depth: boolean }).depth).toBe(true);
    // An approved one and one's own keep Depth, and every window is told at once.
    const own = service.make({ name: 'Placeholder own', base: 'light', accent: '#0b5c7a' });
    if (!own.ok) throw new Error(own.message);
    for (const id of [DARK, LIGHT, own.id]) {
      expect(service.choose(id)).toBe(true);
      expect(service.now()).toMatchObject({ id, depth: true });
      expect((sent.at(-1) as { depth: boolean }).depth).toBe(true);
    }
    expect(service.choose('follow')).toBe(true);
    expect((sent.at(-1) as { depth: boolean }).depth).toBe(true);
    // A test's own start (CI's Black job, DRASHTI_TEST_APPEARANCE) is a choice by name and keeps Depth.
    expect(
      createConsoleAppearanceService({ userData: fresh(), say: () => undefined, startIn: DARK }).now().depth,
    ).toBe(true);
  });

  it('starts in the appearance a test names (never kept unless chosen)', () => {
    const dir = fresh();
    const service = createConsoleAppearanceService({ userData: dir, say: () => undefined, startIn: DARK });
    service.start(new Computer(false));
    expect(service.shown().id).toBe(DARK);
    expect(
      createConsoleAppearanceService({ userData: dir, say: () => undefined, startIn: 'nothing' }).choice,
    ).toBe('follow');
  });
});

describe('the two simple colours stay as they are chosen, and still', () => {
  it.each(idsOf('Simple'))(
    '%s is selectable, kept over restart, and keeps Depth without animated decoration',
    (id) => {
      const userData = fresh();
      const first = createConsoleAppearanceService({ userData, say: () => undefined });
      expect(first.choose(id)).toBe(true);
      expect(first.now()).toMatchObject({ id, depth: true, look: [] });
      expect(first.view().list.some((a) => a.id === id)).toBe(true);
      const again = createConsoleAppearanceService({ userData, say: () => undefined });
      expect(again.choice).toBe(id);
      expect(again.now()).toMatchObject({ id, depth: true, look: [] });
      expect(again.choose('follow')).toBe(true);
      expect(again.now().depth).toBe(true);
    },
  );
});
