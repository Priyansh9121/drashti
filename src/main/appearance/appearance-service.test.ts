import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPEARANCE_FILE, isNewInstall } from './appearance-file';
import { type Appearance, BLACK, BUILT_IN } from '../../shared/appearance/appearances';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/approved-appearance30';
import { hexToOklch } from '../../shared/appearance/oklch';
import { OWN_SAMPLES } from '../../shared/appearance/own-samples.fixture';
import {
  AppearanceService,
  type ComputerTheme,
  createConsoleAppearanceService,
  depthFor,
} from './appearance-service';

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
      send: (_channel: string, payload: unknown) => sent.push(payload),
    },
  };
  return {
    win,
    sent,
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

/** The owner's colours of one family (approved-appearance30.ts), by id. */
const idsOf = (family: string) => APPROVED_APPEARANCES_30.filter((a) => a.family === family).map((a) => a.id);

const fresh = () => mkdtempSync(join(tmpdir(), 'drashti-appearance-'));
const kept = (dir: string) =>
  JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;

describe('AppearanceService', () => {
  it('tells only the native window that hides or minimizes, even when page visibility stays visible', () => {
    const service = new AppearanceService({ userData: fresh(), say: () => undefined });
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

  it('includes native visibility in the first per-window snapshot, without changing global settings', () => {
    const service = new AppearanceService({ userData: fresh(), say: () => undefined });
    const operator = aWindow();
    expect(service.nowFor(operator.win as never)).toMatchObject({ windowVisible: true });
    operator.change('hide');
    expect(service.nowFor(operator.win as never)).toMatchObject({ windowVisible: false });
    expect(service.nowFor(null)).toMatchObject({ windowVisible: false });
    expect(service.now()).not.toHaveProperty('windowVisible');
  });

  it('follows the computer by default, turning with it, and tells each window at once', () => {
    const dir = fresh();
    const said: string[] = [];
    const service = new AppearanceService({ userData: dir, say: (l) => said.push(l) });
    const computer = new Computer(true);
    service.start(computer);
    const { win, sent, colours } = aWindow();
    service.track(win as never);
    expect(service.choice).toBe('follow');
    expect(computer.source).toBe('system');
    expect(service.shown().id).toBe('black');
    computer.turn(false);
    expect(service.shown().id).toBe('white');
    expect(colours.at(-1)).toBe(service.shown().colours.ink);
    expect((sent.at(-1) as { id: string }).id).toBe('white');
    expect(existsSync(join(dir, APPEARANCE_FILE))).toBe(false);
  });

  it('keeps a choice for the next start, and the native parts take its base', () => {
    const dir = fresh();
    const light = APPROVED_APPEARANCES_30.find((a) => a.base === 'light')?.id ?? '';
    const first = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    const computer = new Computer(true);
    first.start(computer);
    expect(first.choose(light)).toBe(true);
    expect(computer.source).toBe('light');
    expect(first.choose('no-such-one')).toBe(false);
    expect(kept(dir)).toMatchObject({ version: 1, choice: light, motion: 'calm', own: [] });
    const again = createConsoleAppearanceService({ userData: dir, say: () => undefined });
    again.start(new Computer(true));
    expect(again.shown().id).toBe(light);
    // The computer turning dark changes nothing while another is chosen.
    expect(again.background()).toBe(again.shown().colours.ink);
  });

  it('sets aside a file it cannot read and follows the computer, saying so', () => {
    const dir = fresh();
    writeFileSync(join(dir, APPEARANCE_FILE), '{"version":1,"choice":');
    const said: string[] = [];
    const service = new AppearanceService({ userData: dir, say: (l) => said.push(l) });
    expect(service.choice).toBe('follow');
    expect(said.join('\n')).toContain(`${APPEARANCE_FILE} could not be read`);
    expect(readdirSync(dir).some((f) => f.startsWith('drashti-appearance.unreadable-'))).toBe(true);
  });

  it('cleans one’s own name as Rename… cleans one: nothing visible is no name, a hidden mark is left out (X14)', () => {
    const service = new AppearanceService({ userData: fresh(), say: () => undefined });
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
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(false));
    const refused = service.make({ name: 'Placeholder near LIVE', base: 'dark', accent: '#d0302f' });
    expect(refused).toMatchObject({ ok: false });
    expect(refused.ok ? '' : refused.message).toContain('LIVE’s red');
    expect(service.make({ name: 'Black', base: 'dark', accent: '#5aa2ff' })).toEqual({
      ok: false,
      message: 'There is already one called “Black”: give it another name.',
    });
    const made = service.make({ name: 'Placeholder own', base: 'dark', accent: '#5aa2ff' });
    expect(made.ok).toBe(true);
    const id = made.ok ? made.id : '';
    expect(service.choice).toBe(id);
    expect(service.shown().colours.primary).toBe('#5aa2ff');
    expect(service.list().map((a) => a.id)).toContain(id);
    expect(service.remove('black')).toBe(false);
    expect(service.remove(id)).toBe(true);
    expect(service.choice).toBe('follow');
    expect(kept(dir)).toMatchObject({ choice: 'follow', own: [] });
  });

  it('keeps one’s own second colour beside the list, so a Drashti from before Session 42 still reads the file', () => {
    const dir = fresh();
    const service = new AppearanceService({ userData: dir, say: () => undefined });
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
    const again = new AppearanceService({ userData: dir, say: () => undefined });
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
    for (const [choice, shown] of [
      ['follow', 'black'],
      ['white', 'white'],
      ['saffron', 'black'],
      // One's own, still in the file's own list, stays chosen; an own id no longer there follows the computer (lead
      // ruling 22:04, bh-upgrade BH-UP-1).
      ['own-a1b2c3d4e5f6', 'own-a1b2c3d4e5f6'],
      ['own-gone999', 'black'],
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
      const service = new AppearanceService({ userData: dir, say: (l) => said.push(l) });
      service.start(new Computer(true));
      expect(said, choice).toEqual([]);
      expect(service.choice).toBe(choice === 'white' || choice === 'own-a1b2c3d4e5f6' ? choice : 'follow');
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
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    expect(service.setMotion('lively')).toBe(true);
    expect(service.setMotion('bouncy')).toBe(false);
    expect(service.now().motion).toBe('lively');
    expect(kept(dir)).toMatchObject({ motion: 'lively' });
  });

  it('the Layout (alpha.28 UI pass, the owner\'s "we put layout selection as well"): Saral until chosen, kept for the next start, every window told, an unknown one refused', () => {
    const dir = fresh();
    const said: string[] = [];
    const service = new AppearanceService({ userData: dir, say: (l) => said.push(l), newInstall: true });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    // Saral is the default, for a new install as for every computer that had Drashti before.
    expect(service.now().layout).toBe('saral');
    expect(service.view().layout).toBe('saral');
    expect(new AppearanceService({ userData: fresh(), say: () => undefined }).now().layout).toBe('saral');
    expect(service.setLayout('ek')).toBe(true);
    expect(service.setLayout('bouncy')).toBe(false);
    expect(service.setLayout('')).toBe(false);
    expect(service.now().layout).toBe('ek');
    expect(service.view().layout).toBe('ek');
    expect((sent.at(-1) as { layout: string }).layout).toBe('ek');
    expect(kept(dir)).toMatchObject({ version: 1, layout: 'ek', motion: 'lively' });
    expect(said.join('\n')).toContain('Appearance: layout ek');
    // The next start keeps it, and choosing again keeps the new one.
    const again = new AppearanceService({ userData: dir, say: () => undefined, newInstall: false });
    expect(again.now().layout).toBe('ek');
    expect(again.setLayout('rekha')).toBe(true);
    expect(new AppearanceService({ userData: dir, say: () => undefined }).now().layout).toBe('rekha');
    // Choosing the Layout changes nothing else that was chosen.
    expect(kept(dir)).toMatchObject({ choice: 'follow', motion: 'lively', moving: true, layout: 'rekha' });
  });

  it('a test may start in a Layout (DRASHTI_E2E_LAYOUT, never packaged: switches.ts): drawn from the start, nothing kept; a name it does not know is none', () => {
    const dir = fresh();
    const service = new AppearanceService({ userData: dir, say: () => undefined, layoutIn: 'rekha' });
    expect(service.now().layout).toBe('rekha');
    expect(service.view().layout).toBe('rekha');
    // Never kept by itself: the next start without it is the file's own (Saral, a new one's).
    expect(new AppearanceService({ userData: dir, say: () => undefined }).now().layout).toBe('saral');
    // Over a Layout the file keeps: this start draws the test's, the next the file's again.
    const chosen = fresh();
    expect(new AppearanceService({ userData: chosen, say: () => undefined }).setLayout('ek')).toBe(true);
    expect(
      new AppearanceService({ userData: chosen, say: () => undefined, layoutIn: 'saral' }).now().layout,
    ).toBe('saral');
    expect(new AppearanceService({ userData: chosen, say: () => undefined }).now().layout).toBe('ek');
    // A name it does not know, or none, changes nothing.
    for (const other of ['bouncy', 'Rekha', '', ' ek'])
      expect(
        new AppearanceService({ userData: chosen, say: () => undefined, layoutIn: other }).now().layout,
        other,
      ).toBe('ek');
  });

  it('a file from before the Layout reads as Saral; a Layout it does not know reads as Saral, and the rest of the file is kept', () => {
    const before = fresh();
    writeFileSync(
      join(before, APPEARANCE_FILE),
      JSON.stringify({ version: 1, choice: 'black', motion: 'lively', own: [], moving: false }),
    );
    const old = new AppearanceService({ userData: before, say: () => undefined });
    expect(old.now().layout).toBe('saral');
    expect(old.now().motion).toBe('lively');
    expect(old.now().moving).toBe(false);
    expect(old.choice).toBe('black');
    const later = fresh();
    const said: string[] = [];
    writeFileSync(
      join(later, APPEARANCE_FILE),
      JSON.stringify({ version: 1, choice: 'black', motion: 'off', own: [], layout: 'from-a-later-drashti' }),
    );
    const read = new AppearanceService({ userData: later, say: (l) => said.push(l) });
    expect(read.now().layout).toBe('saral');
    expect(read.now().motion).toBe('off');
    expect(read.choice).toBe('black');
    // Nothing was set aside.
    expect(readdirSync(later)).toEqual([APPEARANCE_FILE]);
    expect(said.join('\n')).not.toContain('could not be read');
  });

  it('a new install starts in Lively and keeps it; a computer that had Drashti before stays as it was, Calm until chosen (alpha.24)', () => {
    // The owner's QA24-UI-3 ("more interactive and more animated"), lead 2's recommendation answered as recommended.
    const dir = fresh();
    const said: string[] = [];
    const first = new AppearanceService({ userData: dir, say: (l) => said.push(l), newInstall: true });
    first.start(new Computer(true));
    expect(first.now().motion).toBe('lively');
    expect(first.view().motion).toBe('lively');
    expect(first.choice).toBe('follow');
    expect(kept(dir)).toMatchObject({ version: 1, choice: 'follow', motion: 'lively', own: [] });
    expect(said.join('\n')).toContain('interface motion lively');
    // Its next start is no new install: what was kept stands.
    expect(isNewInstall(dir)).toBe(false);
    const again = new AppearanceService({ userData: dir, say: () => undefined, newInstall: false });
    expect(again.now().motion).toBe('lively');
    // Chosen Calm, it stays Calm.
    expect(again.setMotion('calm')).toBe(true);
    expect(new AppearanceService({ userData: dir, say: () => undefined }).now().motion).toBe('calm');
    // A computer that had Drashti before, with nothing chosen: Calm, and nothing written.
    const old = fresh();
    const before = new AppearanceService({ userData: old, say: () => undefined, newInstall: false });
    expect(before.now().motion).toBe('calm');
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
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    const { win, sent } = aWindow();
    service.track(win as never);
    expect(service.now().moving).toBe(true);
    expect(service.view().moving).toBe(true);
    expect(service.setMoving(false)).toBe(true);
    expect(service.now().moving).toBe(false);
    expect((sent.at(-1) as { moving: boolean }).moving).toBe(false);
    expect(kept(dir)).toMatchObject({ moving: false });
    expect(new AppearanceService({ userData: dir, say: () => undefined }).now().moving).toBe(false);
  });

  it('a pre-Session60 file retains Moving On and no favourites while its retired colour follows the system', () => {
    const dir = fresh();
    writeFileSync(
      join(dir, APPEARANCE_FILE),
      JSON.stringify({ version: 1, choice: 'diwali', motion: 'calm', own: [], seconds: {} }),
    );
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    service.start(new Computer(true));
    expect(service.choice).toBe('follow');
    expect(service.shown().id).toBe('black');
    expect(service.now().moving).toBe(true);
    expect(service.view().favourites).toEqual([]);
  });

  it('favourites (Session 60): starred and unstarred, kept in the order starred, one there is not refused', () => {
    const dir = fresh();
    const [first = '', second = ''] = idsOf('Master');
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
    slow.choose(idsOf('Extreme master')[0] ?? '');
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
    const service = new AppearanceService({ userData: dir, say: () => undefined, chip: () => chip });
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

  it('uses Depth in Follow and named choices while retaining their palettes and native notifications', () => {
    const dir = fresh();
    const service = new AppearanceService({ userData: dir, say: () => undefined });
    const computer = new Computer(true);
    service.start(computer);
    const { win, sent } = aWindow();
    service.track(win as never);
    // Follow the computer, the default: Black's or White's colours, in Depth.
    expect(service.now()).toMatchObject({ id: 'black', depth: true });
    computer.turn(false);
    expect(service.now()).toMatchObject({ id: 'white', depth: true });
    expect((sent.at(-1) as { depth: boolean }).depth).toBe(true);
    // Black, White and one's own keep Depth, and every window is told at once.
    const own = service.make({ name: 'Placeholder own', base: 'light', accent: '#0b5c7a' });
    if (!own.ok) throw new Error(own.message);
    for (const id of ['black', 'white', own.id]) {
      expect(service.choose(id)).toBe(true);
      expect(service.now()).toMatchObject({ id, depth: true });
      expect((sent.at(-1) as { depth: boolean }).depth).toBe(true);
    }
    expect(service.choose('follow')).toBe(true);
    expect((sent.at(-1) as { depth: boolean }).depth).toBe(true);
    // A test's own start in Black (CI's Black job, DRASHTI_TEST_APPEARANCE) is a choice by name and keeps Depth.
    expect(
      new AppearanceService({ userData: fresh(), say: () => undefined, startIn: 'black' }).now().depth,
    ).toBe(true);
  });

  it('draws a palette with no measured readable Depth states flat, with every Depth paint reset, instead of throwing', () => {
    const failures: string[] = [];
    // A made-up palette whose words cannot reach 4.5:1 on any of its own surfaces or their mixes.
    const unmeasured: Appearance = {
      ...BLACK,
      id: 'own-unmeasured',
      name: 'Placeholder unmeasured',
      colours: { ...BLACK.colours, fg: '#6b6b6b' },
    };
    const flat = depthFor(unmeasured, (message) => failures.push(message));
    expect(flat.depth).toBe(false);
    expect(Object.keys(flat.vars)).toHaveLength(26);
    expect(Object.values(flat.vars).every((paint) => paint === 'initial')).toBe(true);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('own-unmeasured');
    // A measured palette keeps Depth and its own paints, and says nothing.
    const [own] = OWN_SAMPLES;
    if (!own) throw new Error('Missing samples');
    const measured = depthFor(own, (message) => failures.push(message));
    expect(measured.depth).toBe(true);
    expect(measured.vars['--depth-window-state-fill']).toMatch(/^#[0-9a-f]{6}$/u);
    expect(failures).toHaveLength(1);
  });

  it('draws Black, White and every sample of one’s own in Depth: none reaches the flat path', () => {
    // targets-24.spec.ts covers named Black in Depth for this reason; the flat path is the test above's alone.
    const failures: string[] = [];
    const every = [...BUILT_IN, ...OWN_SAMPLES];
    expect(every.length).toBeGreaterThanOrEqual(84);
    const flat = every
      .filter((a) => !depthFor(a, (message) => failures.push(message)).depth)
      .map((a) => a.id);
    expect(flat).toEqual([]);
    expect(failures).toEqual([]);
  });

  it('starts in the appearance a test names (never kept unless chosen)', () => {
    const dir = fresh();
    const service = new AppearanceService({ userData: dir, say: () => undefined, startIn: 'black' });
    service.start(new Computer(false));
    expect(service.shown().id).toBe('black');
    expect(new AppearanceService({ userData: dir, say: () => undefined, startIn: 'nothing' }).choice).toBe(
      'follow',
    );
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
