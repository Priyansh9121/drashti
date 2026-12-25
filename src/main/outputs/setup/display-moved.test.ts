import { beforeEach, describe, expect, it } from 'vitest';
import { NO_GEOMETRY } from '../../../shared/screens/screen-geometry';
import type { DisplayInfo, ScreensResult } from '../../../shared/screens/screens';
import { hallMayBeOn } from '../../../shared/screens/screens-summary';
import { type Db, openDatabase } from '../../db/base/database';
import { NodeRepo } from '../../db/show/nodes';
import { ScreenRepo } from '../../db/show/screens';
import { AutoScreens, NotUsedDisplays } from './auto-screens';
import { OutputManager, type OutputWindow } from '../output-manager';
import { type NodeScreens, ScreensService } from './screens-service';

/*
 * A projector pulled out, replaced, or behind another converter (alpha.31), in the screens themselves: the computer
 * moves the display beside it up to its place, and that one never gets the hall's picture; a new one in its place
 * does, with the corners and zoom set for it. All but the last have no serial number. Placeholder display names.
 */

function display(id: number, label: string, x: number, internal = false): DisplayInfo {
  const box = { x, y: 0, width: 1920, height: 1080 };
  const size = { pixelWidth: 1920, pixelHeight: 1080 };
  return {
    id,
    label,
    bounds: box,
    workArea: box,
    scaleFactor: 1,
    ...size,
    refreshHz: 60,
    rotation: 0,
    internal,
    primary: x === 0,
    key: { id, label, ...size, x, y: 0, internal, hardwareId: null },
  };
}

const LAPTOP = 1;
const laptop = display(LAPTOP, 'Built-in', 0, true);
const projector = display(2, 'PLACEHOLDER PJ', 1920);
const CORNERS = { ...NO_GEOMETRY, zoom: 1.2 };

let db: Db;
let displays: DisplayInfo[];
let notUsed: NotUsedDisplays;
let notUsedKept: unknown;
let repo: ScreenRepo;
let manager: OutputManager;
let service: ScreensService;
/** The display each screen's window is on, those kept hidden while theirs is away left out. */
let windows: Map<string, number>;
let laters: (() => void)[];
/** A node (it knows only its own screens: none sets itself, nothing is Not used), or Main. */
let node: boolean;
/** The nodes Main has paired. */
let nodes: NodeScreens | undefined;

/** Drashti started on these displays, with the library as it was left. */
function start(now: DisplayInfo[]): void {
  displays = now;
  windows = new Map();
  laters = [];
  repo = new ScreenRepo(db);
  notUsed = new NotUsedDisplays({ get: () => notUsedKept, set: (v) => (notUsedKept = v) });
  manager = new OutputManager({
    listDisplays: () => displays,
    screens: () => repo.screens(),
    saveDisplayKey: (id, key) => {
      repo.setDisplayKey(id, key);
    },
    ...(node ? {} : { others: (key) => service.others(key) }),
    openWindow: (sc, d): OutputWindow => {
      const on = (at: number) => windows.set(sc.id, at);
      let closed = false;
      on(d.id);
      return {
        webContentsId: d.id,
        setBounds: (b) => on(displays.find((x) => x.bounds.x === b.x)?.id ?? 0),
        close: () => {
          closed = true;
          windows.delete(sc.id);
        },
        isDestroyed: () => closed,
        hide: () => windows.delete(sc.id),
        show: () => undefined,
      };
    },
    onChange: () => undefined,
    later: (fn) => {
      laters.push(fn);
      return () => (laters = laters.filter((x) => x !== fn));
    },
  });
  service = new ScreensService(
    repo,
    manager,
    () => displays,
    () => LAPTOP,
    undefined,
    nodes,
    notUsed,
  );
  plugged(now);
}

/** These displays now: the outputs follow, then (on Main) those without a job are given one. */
function plugged(now: DisplayInfo[]): void {
  displays = now;
  manager.reconcile();
  if (node) return;
  new AutoScreens({
    on: true,
    displays: () => displays,
    uses: () => service.uses(),
    controlsDisplayId: () => LAPTOP,
    notUsed,
    give: (jobs) => service.giveJobs(jobs),
    said: () => undefined,
    mirroringEnded: () => undefined,
    mirroredOnto: () => [],
    platform: 'darwin',
    log: () => undefined,
  }).check();
}

/** What each display shows: "audience, corners", "stage", or nothing. */
const shown = () =>
  Object.fromEntries(
    displays.map((d) => [
      `${d.label || 'no name'} ${String(d.id)}`,
      repo
        .groups()
        .flatMap((g) =>
          g.screens
            .filter((sc) => windows.get(sc.id) === d.id)
            .map((sc) => `${g.role}${sc.geometry ? ', corners' : ''}`),
        )
        .join(' and '),
    ]),
  );

const ok = (r: ScreensResult) => {
  if (!r.ok) throw new Error(r.message);
};

/** The hall's projector, corners and zoom set for it, with any other displays there from the first day. */
function hall(beside: DisplayInfo[] = [], first = [laptop, projector, ...beside]): void {
  if (node) {
    repo.addScreen(repo.createGroup('Audience', 'audience'), 'Hall', projector.key);
    plugged(first);
  } else {
    plugged([laptop, projector]);
    plugged(first);
  }
  const screen = repo.screens()[0];
  ok(service.updateScreen(screen?.id, { geometry: CORNERS }));
}

/** The same display at the place another had, as the computer moves it up. */
const movedTo = (d: DisplayInfo, place: DisplayInfo) => display(d.id, d.label, place.bounds.x, d.internal);

beforeEach(() => {
  db = openDatabase(':memory:');
  notUsedKept = [];
  nodes = undefined;
});

describe.each([
  ['Main', false],
  ['a node', true],
])('the hall’s projector, on %s', (_where, isNode) => {
  beforeEach(() => {
    node = isNode;
    start([laptop]);
  });

  /** Another display there from the first day that shows nothing. */
  const withUnused = (other: DisplayInfo) => {
    hall([other]);
    if (!isNode) ok(service.setDisplayJob(other.id, 'none'));
  };

  it('on another converter, or replaced by another: found at its place, with its corners', () => {
    hall();
    const converter = display(9, 'PLACEHOLDER CONVERTER', projector.bounds.x);
    plugged([laptop, converter]);
    expect(shown()).toEqual({ 'Built-in 1': '', 'PLACEHOLDER CONVERTER 9': 'audience, corners' });
    start([laptop, converter]);
    expect(shown()).toEqual({ 'Built-in 1': '', 'PLACEHOLDER CONVERTER 9': 'audience, corners' });
    expect(repo.screens()).toHaveLength(1);
  });

  it.each([
    ['of another name', 'PLACEHOLDER TV'],
    ['with no name', ''],
    ['of the same name', projector.label],
  ])('pulled out, the display beside it (%s) moved up: that one never shows it', (_which, name) => {
    const other = display(3, name, 3840);
    const called = `${name || 'no name'} 3`;
    withUnused(other);
    const before = { 'Built-in 1': '', 'PLACEHOLDER PJ 2': 'audience, corners', [called]: '' };
    expect(shown()).toEqual(before);
    plugged([laptop, movedTo(other, projector)]);
    expect(shown()).toEqual({ 'Built-in 1': '', [called]: '' });
    for (const later of laters.splice(0)) later();
    expect(shown()).toEqual({ 'Built-in 1': '', [called]: '' });
    plugged([laptop, projector, other]);
    expect(shown()).toEqual(before);
  });

  it('not there at the start, another display in its place: back on the projector as soon as that is on', () => {
    const other = display(3, 'PLACEHOLDER TV', 3840);
    withUnused(other);
    start([laptop, movedTo(other, projector)]);
    // Main knows the other one as Not used; a node knows nothing of it, so it shows it meanwhile.
    expect(shown()['PLACEHOLDER TV 3']).toBe(isNode ? 'audience, corners' : '');
    start([laptop, movedTo(other, projector)]);
    plugged([laptop, projector, other]);
    expect(shown()).toEqual({
      'Built-in 1': '',
      'PLACEHOLDER PJ 2': 'audience, corners',
      'PLACEHOLDER TV 3': '',
    });
  });

  it('the main display, pulled out, the laptop with no name moved to its place: the controls are never covered', () => {
    const noName = display(LAPTOP, '', 1920, true);
    const main = display(2, projector.label, 0);
    start([noName]);
    if (isNode) repo.addScreen(repo.createGroup('Audience', 'audience'), 'Hall', main.key);
    plugged([main, noName]);
    expect(shown()).toEqual({ 'PLACEHOLDER PJ 2': 'audience', 'no name 1': '' });
    plugged([display(LAPTOP, '', 0, true)]);
    expect(shown()).toEqual({ 'no name 1': '' });
    start([display(LAPTOP, '', 0, true)]);
    expect(shown()).toEqual({ 'no name 1': '' });
    plugged([main, noName]);
    expect(shown()).toEqual({ 'PLACEHOLDER PJ 2': 'audience', 'no name 1': '' });
  });
});

it('a node’s display moved up to its missing projector’s place can be given the picture by hand, once', () => {
  node = false;
  const tv = movedTo(display(3, 'PLACEHOLDER TV', 3840), projector);
  const { id: foyer } = new NodeRepo(db).add({
    name: 'Foyer',
    tokenHash: 'x'.repeat(64),
    address: null,
    version: '0',
  });
  nodes = {
    displays: () => [{ id: foyer, name: 'Foyer', online: true, displays: [tv] }],
    screenStatus: () =>
      repo.nodeScreens(foyer).map(({ id }) => ({ screenId: id, state: 'missing-display', displayId: null })),
  };
  start([laptop]);
  const group = repo.createGroup('Audience', 'audience');
  repo.addScreen(group, 'Hall', projector.key, foyer);
  ok(service.assignNodeDisplay(group, foyer, tv.id));
  // Given it, but not reported by the node yet: never twice.
  expect(service.assignNodeDisplay(group, foyer, tv.id).ok).toBe(false);
});

describe('Main’s other displays', () => {
  beforeEach(() => {
    node = false;
    start([laptop]);
  });

  it('the hall’s second projector on another converter shows the audience picture still, never the stage’s', () => {
    const second = display(3, 'PLACEHOLDER PJ B', 3840);
    hall([second]);
    ok(service.setDisplayJob(second.id, 'audience'));
    plugged([laptop, projector, display(9, 'PLACEHOLDER CONVERTER', 3840)]);
    expect(shown()).toEqual({
      'Built-in 1': '',
      'PLACEHOLDER PJ 2': 'audience, corners',
      'PLACEHOLDER CONVERTER 9': 'audience',
    });
  });

  it('a display set Not used shows nothing still on another converter', () => {
    const office = display(3, 'PLACEHOLDER OFFICE', 3840);
    hall([office]);
    ok(service.setDisplayJob(office.id, 'none'));
    plugged([laptop, projector, display(9, 'PLACEHOLDER DOCK', 3840)]);
    expect(shown()['PLACEHOLDER DOCK 9']).toBe('');
  });

  it('two of one name, the projector in the socket the other one had: dark, said, and one press has the hall’s picture on it', () => {
    const twin = display(3, projector.label, 3840);
    hall([twin]);
    ok(service.setDisplayJob(twin.id, 'none'));
    expect(hallMayBeOn(service.snapshot(), LAPTOP).size).toBe(0);
    // The computer says the same as when the projector is pulled out and the other one moves up: never a guess.
    plugged([laptop, movedTo(twin, projector)]);
    expect(shown()).toEqual({ 'Built-in 1': '', 'PLACEHOLDER PJ 3': '' });
    const said = [...hallMayBeOn(service.snapshot(), LAPTOP)];
    expect(said.map(([id, d]) => [id, d.id])).toEqual([[repo.screens()[0]?.id, twin.id]]);
    ok(service.setDisplayJob(said[0]?.[1].id, 'audience'));
    expect(shown()).toEqual({ 'Built-in 1': '', 'PLACEHOLDER PJ 3': 'audience, corners' });
    expect(hallMayBeOn(service.snapshot(), LAPTOP).size).toBe(0);
    // It was only the cable: the hall's projector, back, shows the audience picture too, never the stage's.
    plugged([laptop, projector, twin]);
    expect(shown()).toEqual({
      'Built-in 1': '',
      'PLACEHOLDER PJ 2': 'audience, corners',
      'PLACEHOLDER PJ 3': 'audience, corners',
    });
    expect(repo.screens()).toHaveLength(2);
  });

  it('another display given the audience picture while the hall’s is away: a screen of its own, without its corners', () => {
    const office = display(3, 'PLACEHOLDER OFFICE', 3840);
    hall([office]);
    ok(service.setDisplayJob(office.id, 'none'));
    plugged([laptop, movedTo(office, projector)]);
    expect(hallMayBeOn(service.snapshot(), LAPTOP).size).toBe(0);
    ok(service.setDisplayJob(office.id, 'audience'));
    expect(shown()['PLACEHOLDER OFFICE 3']).toBe('audience');
    expect(repo.screens()).toHaveLength(2);
  });

  it('the controls on a monitor of the projector’s name: never offered for the hall', () => {
    const monitor = display(LAPTOP, projector.label, 0);
    start([monitor]);
    plugged([monitor, projector]);
    plugged([monitor]);
    expect(hallMayBeOn(service.snapshot(), LAPTOP).size).toBe(0);
  });

  it('a start without the projector, the controls’ own monitor in its place: the controls are never covered', () => {
    const main = display(2, projector.label, 0);
    const monitor = display(LAPTOP, 'PLACEHOLDER MONITOR', 1920);
    start([monitor]);
    plugged([main, monitor]);
    start([display(LAPTOP, 'PLACEHOLDER MONITOR', 0)]);
    expect(shown()).toEqual({ 'PLACEHOLDER MONITOR 1': '' });
    start([main, monitor]);
    expect(shown()).toEqual({ 'PLACEHOLDER PJ 2': 'audience', 'PLACEHOLDER MONITOR 1': '' });
  });

  it('a start without the projector, the display of a screen turned off in its place: nothing there, then right', () => {
    const second = display(3, 'PLACEHOLDER TV', 3840);
    hall([second]);
    ok(service.updateScreen(repo.screens()[1]?.id, { enabled: false }));
    start([laptop, movedTo(second, projector)]);
    expect(shown()).toEqual({ 'Built-in 1': '', 'PLACEHOLDER TV 3': '' });
    plugged([laptop, projector, second]);
    expect(shown()['PLACEHOLDER PJ 2']).toBe('audience, corners');
    expect(repo.screens()).toHaveLength(2);
  });

  it('a screen turned off, its display with no name changing its size: still its own, and none is made beside it', () => {
    const noName = display(2, '', 1920);
    plugged([laptop, noName]);
    ok(service.updateScreen(repo.screens()[0]?.id, { enabled: false }));
    const size = { pixelWidth: 1280, pixelHeight: 720 };
    plugged([laptop, { ...noName, ...size, key: { ...noName.key, ...size } }]);
    expect(repo.screens()).toHaveLength(1);
  });

  it('a projector replaced for good is known from then on: moved, it keeps its corners', () => {
    hall();
    plugged([laptop, display(9, 'PLACEHOLDER NEW PJ', projector.bounds.x)]);
    start([laptop, display(9, 'PLACEHOLDER NEW PJ', 2560)]);
    expect(shown()).toEqual({ 'Built-in 1': '', 'PLACEHOLDER NEW PJ 9': 'audience, corners' });
    expect(repo.screens()).toHaveLength(1);
  });
});
