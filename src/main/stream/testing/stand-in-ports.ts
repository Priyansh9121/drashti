import { createServer, type Server } from 'node:net';

/*
 * Tests only: ports for FFmpeg stand-ins listening on 127.0.0.1 in YouTube's place (pipeline.test.ts). A stand-in's
 * port is chosen here and let go, and FFmpeg listens on it a moment later. A port the system had given by itself
 * (listen(0)) could be given again in that moment to another test file's server or connection, and the stand-in could
 * not listen. So the ports come from below the ranges a system gives ports from by itself, and nothing else on the
 * computer is given one: the same way rtmps.test.ts chooses its stand-ins' ports since run 47015113854 (rtmpsport).
 */

/** How standInPorts tries: STAND_IN_PORTS for the stand-ins, and its rows their own, to pin each answer. */
export interface PortTries {
  /** The range, both ends included. */
  from: number;
  to: number;
  /** A whole number from 0 to below n. */
  pick: (n: number) => number;
  /** Listen on this port and keep it: the server, or the error that refused it. */
  hold: (port: number) => Promise<Server | NodeJS.ErrnoException>;
}

/**
 * The stand-ins' ports: from 20000 to 32767, below the ranges a system gives ports from by itself (Linux 32768–60999,
 * macOS and Windows 49152–65535), so a port let go here cannot be given to anything else before its stand-in listens on
 * it.
 */
export const STAND_IN_PORTS: PortTries = {
  from: 20_000,
  to: 32_767,
  pick: (n) => Math.floor(Math.random() * n),
  hold: (port) =>
    new Promise((resolve) => {
      const server = createServer();
      server.once('error', (error: NodeJS.ErrnoException) => {
        resolve(error);
      });
      server.listen(port, '127.0.0.1', () => {
        resolve(server);
      });
    }),
};

/** Refusals that pass a port over: something holds it, or the system keeps it back (Windows' excluded ranges). */
const PASSED_OVER = ['EADDRINUSE', 'EACCES'];

/**
 * Ports for stand-ins, none the same: each is held until all are chosen, so one chosen twice is refused and passed over,
 * then all are let go together. Any other refusal ends it at once, and 100 tries end it with the last ports passed over
 * and why.
 */
export async function standInPorts(count: number, tries: PortTries = STAND_IN_PORTS): Promise<number[]> {
  const held: Server[] = [];
  const passedOver: string[] = [];
  try {
    for (let n = 0; held.length < count; n++) {
      if (n === 100) {
        throw new Error(
          `No ${String(count)} free ports from ${String(tries.from)} to ${String(tries.to)} in 100 tries; the last passed over: ${passedOver.slice(-3).join('; ')}`,
        );
      }
      const port = tries.from + tries.pick(tries.to - tries.from + 1);
      const got = await tries.hold(port);
      if (got instanceof Error) {
        if (!PASSED_OVER.includes(got.code ?? '')) throw got;
        passedOver.push(`${String(port)}: ${got.message}`);
      } else {
        held.push(got);
      }
    }
    return held.map((server) => {
      const a = server.address();
      return typeof a === 'object' && a ? a.port : 0;
    });
  } finally {
    await Promise.all(
      held.map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => {
              resolve();
            });
          }),
      ),
    );
  }
}

/**
 * A stand-in's port, checked: one from standInPorts, never one the system chose by itself. Each stand-in asks, so a
 * test that chose its port another way fails at once, saying so.
 */
export function standInPort(port: number): number {
  if (port < STAND_IN_PORTS.from || port > STAND_IN_PORTS.to) {
    throw new Error(
      `A stand-in’s port comes from standInPorts (${String(STAND_IN_PORTS.from)} to ${String(STAND_IN_PORTS.to)}), not ${String(port)}`,
    );
  }
  return port;
}
