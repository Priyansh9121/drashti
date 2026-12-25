import { describe, expect, it } from 'vitest';
import { ACCESS_STOP_AFTER_MS } from '../../shared/access/access-protocol';
import { MainAccess, NODE_HEARD_MAIN_WITHIN_MS } from './main-access';

/** The node's own 2 minutes, about the local network to its Main (never Main's hour without the internet). */
const TWO_MINUTES = 2 * 60_000;

/*
 * A node shows only while it hears a Main that is let in (Session 54, access by Gmail): black at once when Main says
 * it is not, and 2 minutes after it last heard one (from its start, its last picture for those 2 minutes); showing
 * again when it hears one. On a clock the test moves.
 */

describe('the node’s own 2 minutes', () => {
  it('are 2 minutes, whatever Main keeps working for without the internet (15 days since 29 Oct 2026; an hour from 28 Oct)', () => {
    expect(NODE_HEARD_MAIN_WITHIN_MS).toBe(TWO_MINUTES);
    expect(ACCESS_STOP_AFTER_MS).toBe(15 * 24 * 60 * 60_000);
  });
});

function setup() {
  let t = 5_000;
  let engine = 1_000_000;
  let timers: { at: number; run: () => void }[] = [];
  let changes = 0;
  const access = new MainAccess({
    engineNow: () => engine,
    setTimer: (ms, run) => {
      const timer = { at: t + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((x) => x !== timer);
      };
    },
    changed: () => {
      changes++;
    },
    log: () => undefined,
  });
  const move = (ms: number) => {
    t += ms;
    engine += ms;
    for (const timer of timers.filter((x) => x.at <= t)) {
      timers = timers.filter((x) => x !== timer);
      timer.run();
    }
  };
  return { access, move, changes: () => changes, engine: () => engine };
}

describe('a node and its Main’s access (Session 54)', () => {
  it('started while Main is away, shows its last picture for 2 minutes, then black until it hears a Main let in', () => {
    const { access, move, engine } = setup();
    expect(access.stopped).toBeNull();
    expect(access.stop).toBeNull();
    move(TWO_MINUTES - 1);
    expect(access.stopped).toBeNull();
    move(1);
    expect(access.stopped).toBe('not-heard');
    expect(access.stop).toEqual({ at: engine() });
    move(30_000);
    access.heard(true);
    expect(access.stopped).toBeNull();
    expect(access.stop).toBeNull();
  });

  it('goes black at once when Main says it is not let in, from that moment, and shows again when it is', () => {
    const { access, move, engine, changes } = setup();
    access.heard(true);
    move(10_000);
    const before = changes();
    access.heard(false);
    expect(access.stopped).toBe('main-stopped');
    expect(access.stop).toEqual({ at: engine() });
    expect(changes()).toBe(before + 1);
    access.heard(true);
    expect(access.stopped).toBeNull();
  });

  it('goes black 2 minutes after it last heard a Main let in, and not before', () => {
    const { access, move } = setup();
    access.heard(true);
    move(60_000);
    access.heard(true);
    move(TWO_MINUTES - 1);
    expect(access.stopped).toBeNull();
    move(1);
    expect(access.stopped).toBe('not-heard');
  });

  it('says why when the reason changes, and stops waiting when it goes', () => {
    const { access, move, changes } = setup();
    access.heard(true);
    move(TWO_MINUTES);
    expect(access.stopped).toBe('not-heard');
    const before = changes();
    access.heard(false);
    expect(access.stopped).toBe('main-stopped');
    expect(changes()).toBe(before + 1);
    access.dispose();
    move(TWO_MINUTES * 2);
    expect(access.stopped).toBe('main-stopped');
  });
});

describe('an explicitly enabled controller’s screens', () => {
  it('hold the last show beyond a link loss, but obey an explicit stop from Main', () => {
    const { access, move, changes } = setup();
    access.heard(true);
    access.setController(true);
    const before = changes();
    move(TWO_MINUTES * 5);
    expect(access.stopped).toBeNull();
    expect(access.stop).toBeNull();
    expect(changes()).toBe(before);
    access.heard(false);
    expect(access.stopped).toBe('main-stopped');
    move(TWO_MINUTES * 5);
    expect(access.stopped).toBe('main-stopped');
    access.heard(true);
    move(TWO_MINUTES * 5);
    expect(access.stopped).toBeNull();
  });

  it('restores the ordinary node timeout when Main removes the controller permission', () => {
    const { access, move } = setup();
    access.heard(true);
    access.setController(true);
    move(TWO_MINUTES * 5);
    access.setController(false);
    move(TWO_MINUTES - 1);
    expect(access.stopped).toBeNull();
    move(1);
    expect(access.stopped).toBe('not-heard');
  });

  it('does not lift an existing stop just because controller permission arrives', () => {
    const { access, move } = setup();
    access.heard(false);
    access.setController(true);
    move(TWO_MINUTES * 5);
    expect(access.stopped).toBe('main-stopped');
    access.heard(true);
    expect(access.stopped).toBeNull();
  });
});

it('does not turn a controller grant into access before Main has allowed it', () => {
  const { access, move } = setup();
  access.setController(true);
  move(TWO_MINUTES);
  expect(access.stopped).toBe('not-heard');
  access.heard(true);
  move(TWO_MINUTES * 5);
  expect(access.stopped).toBeNull();
});
