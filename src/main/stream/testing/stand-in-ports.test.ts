import type { Server } from 'node:net';
import { describe, expect, it } from 'vitest';
import { STAND_IN_PORTS, standInPort, standInPorts } from './stand-in-ports';

/** Refused as a held port is, or as Windows refuses one it keeps back. */
const refused = (port: number, code: string) =>
  Object.assign(new Error(`listen ${code}: 127.0.0.1:${String(port)}`), { code });
/** Picks these ports, in turn. */
const picking = (ports: number[]) => {
  let i = 0;
  return () => (ports[i++] ?? 0) - STAND_IN_PORTS.from;
};
/** The real hold, each port it was asked for noted. */
const noting =
  (asked: number[], hold = STAND_IN_PORTS.hold) =>
  (port: number) => {
    asked.push(port);
    return hold(port);
  };

describe('the stand-ins’ ports (standInPorts)', () => {
  it('come from 20000 to 32767, below every range a system gives a port from by itself, both ends included', async () => {
    const chosen = (await Promise.all(Array.from({ length: 25 }, () => standInPorts(2)))).flat();
    expect(Math.min(...chosen)).toBeGreaterThanOrEqual(20_000);
    expect(Math.max(...chosen)).toBeLessThan(32_768);
    const asked: number[] = [];
    const refusing = noting(asked, (port) => Promise.resolve(refused(port, 'EADDRINUSE')));
    await expect(standInPorts(1, { ...STAND_IN_PORTS, pick: () => 0, hold: refusing })).rejects.toThrow(
      /100 tries/,
    );
    await expect(standInPorts(1, { ...STAND_IN_PORTS, pick: (n) => n - 1, hold: refusing })).rejects.toThrow(
      /100 tries/,
    );
    expect(new Set(asked)).toEqual(new Set([20_000, 32_767]));
  });

  it('none the same, each held until all are chosen, then all let go', async () => {
    const [a = 0, b = 0, c = 0] = (await standInPorts(3)).sort((x, y) => x - y);
    const kept: Server[] = [];
    const allHeld: boolean[] = [];
    const hold = async (port: number) => {
      allHeld.push(kept.every((server) => server.listening));
      const got = await STAND_IN_PORTS.hold(port);
      if (!(got instanceof Error)) kept.push(got);
      return got;
    };
    const ports = await standInPorts(3, { ...STAND_IN_PORTS, pick: picking([a, a, b, a, c]), hold });
    expect(ports).toEqual([a, b, c]);
    expect(allHeld).toEqual([true, true, true, true, true]);
    expect(kept.filter((server) => server.listening)).toEqual([]);
  });

  it('a port something already holds is passed over', async () => {
    const [a = 0, b = 0] = await standInPorts(2);
    const holder = await STAND_IN_PORTS.hold(a);
    expect(holder).not.toBeInstanceOf(Error);
    const asked: number[] = [];
    const ports = await standInPorts(1, { ...STAND_IN_PORTS, pick: picking([a, b]), hold: noting(asked) });
    if (!(holder instanceof Error)) holder.close();
    expect(asked).toEqual([a, b]);
    expect(ports).toEqual([b]);
  });

  it('a port Windows keeps back (EACCES) is passed over', async () => {
    const [a = 0, b = 0] = await standInPorts(2);
    const hold = (port: number) =>
      port === a ? Promise.resolve(refused(port, 'EACCES')) : STAND_IN_PORTS.hold(port);
    expect(await standInPorts(1, { ...STAND_IN_PORTS, pick: picking([a, b]), hold })).toEqual([b]);
  });

  it('100 tries refused end it, naming the last three and why, with every port it held let go', async () => {
    const [a = 0] = await standInPorts(1);
    const asked: number[] = [];
    const kept: Server[] = [];
    const hold = async (port: number) => {
      asked.push(port);
      if (asked.length > 1) return refused(port, 'EADDRINUSE');
      const got = await STAND_IN_PORTS.hold(port);
      if (!(got instanceof Error)) kept.push(got);
      return got;
    };
    const pick = picking([a, ...Array.from({ length: 200 }, (_, i) => 20_000 + (i % 7))]);
    await expect(standInPorts(2, { ...STAND_IN_PORTS, pick, hold })).rejects.toThrow(
      'No 2 free ports from 20000 to 32767 in 100 tries; the last passed over: 20005: listen EADDRINUSE: 127.0.0.1:20005; 20006: listen EADDRINUSE: 127.0.0.1:20006; 20000: listen EADDRINUSE: 127.0.0.1:20000',
    );
    expect(asked).toHaveLength(100);
    expect(kept.map((server) => server.listening)).toEqual([false]);
  });

  it('any other refusal ends it at once, with every port it held let go', async () => {
    const [a = 0, b = 0] = await standInPorts(2);
    const kept: Server[] = [];
    const asked: number[] = [];
    const hold = async (port: number) => {
      asked.push(port);
      if (port === b) return refused(port, 'EMFILE');
      const got = await STAND_IN_PORTS.hold(port);
      if (!(got instanceof Error)) kept.push(got);
      return got;
    };
    await expect(standInPorts(2, { ...STAND_IN_PORTS, pick: picking([a, b, b]), hold })).rejects.toThrow(
      `listen EMFILE: 127.0.0.1:${String(b)}`,
    );
    expect(asked).toEqual([a, b]);
    expect(kept.map((server) => server.listening)).toEqual([false]);
  });

  it('a stand-in asks for its port to be checked: one from 20000 to 32767 passes, any other fails at once, saying so', () => {
    expect(standInPort(20_000)).toBe(20_000);
    expect(standInPort(32_767)).toBe(32_767);
    expect(() => standInPort(19_999)).toThrow(
      "A stand-in's port comes from standInPorts (20000 to 32767), not 19999",
    );
    expect(() => standInPort(32_768)).toThrow(
      "A stand-in's port comes from standInPorts (20000 to 32767), not 32768",
    );
    expect(() => standInPort(51_234)).toThrow(/not 51234/);
  });
});
