import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { NETWORK_ENV } from '../helpers/shows/devices';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { BROWSERS_REFUSE, freePort, TEST_PORTS } from '../helpers/shows/stream-helpers';

/*
 * freePort's ports (a28-fix-freeport, 12 Dec 2026). A test chooses a port with freePort, lets it go, and Drashti (or a
 * stand-in) listens on it a moment later. In a28-prefinal-run, with four lanes running (load ~97), shastra :434's phone
 * server did not start in that moment: "The phone server did not start (EADDRINUSE)" on 59289. That port was one the
 * system had given by itself (a listen on port 0), and the system gives such ports to any program in that moment: an
 * outgoing connection's own end, another test's listen on port 0. freePort now chooses from TEST_PORTS, which no system
 * gives by itself (stream-helpers.ts).
 */

/** The ports this system gives programs by itself: an outgoing connection's own end, a listen on port 0. */
function systemsOwnPorts(): { from: number; to: number } {
  if (process.platform === 'darwin') {
    const [from = 0, to = 0] = execFileSync(
      'sysctl',
      ['-n', 'net.inet.ip.portrange.first', 'net.inet.ip.portrange.last'],
      { encoding: 'utf8' },
    )
      .trim()
      .split(/\s+/u)
      .map(Number);
    return { from, to };
  }
  if (process.platform === 'linux') {
    const [from = 0, to = 0] = readFileSync('/proc/sys/net/ipv4/ip_local_port_range', 'utf8')
      .trim()
      .split(/\s+/u)
      .map(Number);
    return { from, to };
  }
  const shown = execFileSync('netsh', ['int', 'ipv4', 'show', 'dynamicport', 'tcp'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  const start = /Start Port\s*:\s*(\d+)/u.exec(shown)?.[1];
  const count = /Number of Ports\s*:\s*(\d+)/u.exec(shown)?.[1];
  if (!start || !count) throw new Error(`Windows' own ports not read from netsh:\n${shown}`);
  return { from: Number(start), to: Number(start) + Number(count) - 1 };
}

/**
 * What a busy computer may do between freePort and the listen: give the port to another program, here a server of
 * this test's, if the port is one the system gives by itself. A port it does not give by itself is left alone.
 */
async function anotherProgramMayTake(port: number): Promise<Server | null> {
  const own = systemsOwnPorts();
  if (port < own.from || port > own.to) return null;
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

test('the phone server listens on the port freePort chose, though the system gives its own ports to other programs meanwhile', async () => {
  test.setTimeout(60_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const port = await freePort();
  const taken = await anotherProgramMayTake(port);
  try {
    await win.evaluate(async (p) => {
      const d = (globalThis as PageGlobals).drashti;
      const set = await d.network.setPort(p);
      if (!set.ok) throw new Error(set.message);
      const on = await d.network.setOn(true);
      if (!on.ok) throw new Error(on.message);
    }, port);
    await expect
      .poll(
        () => win.evaluate(async () => (await (globalThis as PageGlobals).drashti.network.status()).state),
        { message: `the phone server on ${String(port)}, chosen by freePort` },
      )
      .toBe('listening');
  } finally {
    await new Promise<void>((resolve) => {
      if (taken) taken.close(() => resolve());
      else resolve();
    });
    await app.close();
  }
});

test('freePort gives ports the system never gives by itself, the next one with each, none twice', async () => {
  const own = systemsOwnPorts();
  const ports: number[] = [];
  for (let n = 0; n < 40; n++) ports.push(await freePort(2));
  for (const port of ports) {
    expect(
      port + 1 < own.from || port > own.to,
      `${String(port)} and ${String(port + 1)}, outside the system's own ${String(own.from)}–${String(own.to)}`,
    ).toBe(true);
  }
  expect(new Set(ports.flatMap((port) => [port, port + 1])).size).toBe(80);
});

/** freePort's `random` that looks first at each port named (with `span`), then anywhere, as freePort does itself. */
function lookingFirstAt(span: number, ...ports: number[]): { random: () => number; looks: () => number } {
  const width = TEST_PORTS.to - span + 2 - TEST_PORTS.from;
  let n = 0;
  return {
    random: () => {
      const port = ports[n++];
      return port === undefined ? Math.random() : (port - TEST_PORTS.from + 0.5) / width;
    },
    looks: () => n,
  };
}

/*
 * GA28's Black ×3 (13 Dec 2026): phone-files :214's page.goto failed with net::ERR_UNSAFE_PORT at 127.0.0.1:10080,
 * a port freePort had chosen. Chromium refuses some ports whatever listens there, 10080 among them, so a phone page
 * on one never loads.
 */
test('freePort never gives a port the phones’ browsers refuse to open, 10080 among them, nor one just before it', async () => {
  const alone = lookingFirstAt(1, 10_080);
  const one = await freePort(1, alone.random);
  expect(one, 'freePort(1) looking first at 10080').not.toBe(10_080);
  expect(alone.looks(), 'it looked at 10080 first, then on').toBeGreaterThan(1);
  for (const at of [10_079, 10_080]) {
    const pair = lookingFirstAt(2, at);
    const first = await freePort(2, pair.random);
    expect([first, first + 1], `freePort(2) looking first at ${String(at)}`).not.toContain(10_080);
    expect(pair.looks(), `it looked at ${String(at)} first, then on`).toBeGreaterThan(1);
  }
});

test('freePort passes over every port the phones’ browsers refuse that its ports reach, and the one before each', async () => {
  const reached = [...BROWSERS_REFUSE].filter((port) => port >= TEST_PORTS.from && port <= TEST_PORTS.to);
  expect(reached, 'the browsers refuse 10080, one of freePort’s ports').toContain(10_080);
  for (const refused of reached) {
    expect(
      await freePort(1, lookingFirstAt(1, refused).random),
      `freePort(1) at ${String(refused)}`,
    ).not.toBe(refused);
    for (const at of [refused - 1, refused]) {
      const first = await freePort(2, lookingFirstAt(2, at).random);
      expect([first, first + 1], `freePort(2) at ${String(at)}`).not.toContain(refused);
    }
  }
});
