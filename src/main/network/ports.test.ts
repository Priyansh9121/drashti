import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:tls';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../shared/engine/state';
import type * as Network from '../../shared/phones/network';
import type * as Nodes from '../../shared/nodes/nodes';
import { NOTHING_POINTED } from '../../shared/playlists/point-ahead';
import { openDatabase } from '../db/base/database';
import { DeviceRepo } from '../db/show/devices';
import { NodeRepo } from '../db/show/nodes';
import { ScreenRepo } from '../db/show/screens';
import { SettingsRepo } from '../db/base/settings';
import { pairWithMain } from '../node-mode/link-client';
import { certificateFingerprint, makeIdentity } from '../nodes/certificate';
import { NodeService } from '../nodes/node-service';
import { runLinkWorker } from '../nodes/worker/run';
import { standInPorts } from '../stream/testing/stand-in-ports';
import { NetworkService, type NetworkDeps } from './network-service';
import { WEB_PAGES } from './server/web-files';
import { START_AGAIN_MS, START_AGAIN_WORDS } from './start-again';
import { runNetworkWorker } from './worker/run';

/*
 * Main's two secure listeners on one computer (alpha.31): the phones' secure address and the link to the nodes. Both were
 * at 8741, so whichever started second did not listen at all: with Phones first no node could connect, and its hall
 * stayed dark. Both services as Main runs them, at their own defaults, with free ports of this computer in the place of
 * 8740 and those after it; the certificate each port shows says who listens there.
 */
const base = vi.hoisted(() => ({ port: 0 }));
vi.mock('../../shared/phones/network', async (original) => ({
  ...(await original<typeof Network>()),
  get DEFAULT_NETWORK_PORT() {
    return base.port;
  },
}));
vi.mock('../../shared/nodes/nodes', async (original) => ({
  ...(await original<typeof Nodes>()),
  get DEFAULT_NODE_PORT() {
    return base.port + 1;
  },
}));

const PHONES = makeIdentity('Placeholder phones');
const MAIN = makeIdentity('Placeholder Main');
const PHONE_FILES = {
  cert: PHONES.certPem,
  key: PHONES.keyPem,
  authority: PHONES.certPem,
  fingerprint: PHONES.fingerprint,
  expiresAt: Date.now() + 1e10,
};

/** A worker's work in this process, each message a turn later as a port would. */
function here<From, To>(run: (send: (message: From) => void) => (message: To) => void) {
  let hear: (message: From) => void = () => undefined;
  const handle = run((message) => setImmediate(() => hear(message)));
  return {
    send: handle,
    onMessage: (listener: (message: From) => void) => {
      hear = listener;
    },
    onExit: () => undefined,
    kill: () => undefined,
  };
}

let dir = '';
let db: ReturnType<typeof openDatabase>;
/** The phones' certificate was made (a Remote or Stage phone was paired once). */
let certificate = false;
let phones: NetworkService;
let nodes: NodeService;
const said: string[] = [];

beforeEach(async () => {
  // Four in a row, all free.
  for (let port = 0; base.port === 0;) {
    [port = 0] = await standInPorts(1);
    const free = await Promise.all([1, 2, 3].map((n) => holds(port + n)));
    for (const server of free) server?.close();
    if (free.every((server) => server !== null)) base.port = port;
  }
  dir = mkdtempSync(join(tmpdir(), 'drashti-ports31-'));
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  for (const file of Object.values(WEB_PAGES)) writeFileSync(join(dir, 'web', file), '<!doctype html>');
  db = openDatabase(':memory:');
  certificate = false;
  said.length = 0;
});
afterEach(async () => {
  await Promise.all([phones.close(), nodes.close()]);
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  base.port = 0;
});

/** Another program at this port, or null when something is there already. */
async function holds(port: number) {
  const server = createServer();
  server.listen(port, '127.0.0.1');
  return Promise.race([
    once(server, 'listening').then(() => server),
    once(server, 'error').then(() => null),
  ]).catch(() => null);
}

/** Main starts, as it did last time: its settings, phones and nodes are kept in its library. */
function start(first: 'phones' | 'nodes') {
  const settings = new SettingsRepo(db);
  const snapshot = {
    kind: 'snapshot' as const,
    version: ENGINE_STATE_VERSION,
    rev: 0,
    state: initialEngineState(),
    sentAt: 0,
    session: 'placeholder',
  };
  const log = (_level: string, line: string) => {
    said.push(line);
  };
  phones = new NetworkService({
    devices: new DeviceRepo(db),
    settings,
    spawn: () => here(runNetworkWorker),
    serverOptions: (port: number) => ({
      port,
      bind: '127.0.0.1',
      webDir: join(dir, 'web'),
      ffmpeg: null,
      previewDir: join(dir, 'previews'),
      localName: null,
    }),
    phoneTls: {
      kept: () => (certificate ? PHONE_FILES : null),
      prepare: () => {
        certificate = true;
        return { ok: true, files: PHONE_FILES, made: 'kept' };
      },
    },
    nodePort: () => nodes.portInUse,
    localName: () => null,
    interfaceAddresses: () => ['127.0.0.1'],
    engine: { snapshot: () => snapshot, state: () => snapshot.state },
    changed: () => undefined,
    log,
    now: Date.now,
  } as unknown as NetworkDeps);
  nodes = new NodeService({
    nodes: new NodeRepo(db),
    settings,
    screens: new ScreenRepo(db),
    pointed: () => NOTHING_POINTED,
    spawn: () => here(runLinkWorker),
    identity: () => ({
      cert: MAIN.certPem,
      key: MAIN.keyPem,
      fingerprint: MAIN.fingerprint,
      id: 'main',
      name: 'Placeholder Main',
    }),
    newIdentity: () => undefined,
    version: '1.0.0-test',
    phonePorts: () => phones.ports,
    addresses: () => ['127.0.0.1'],
    bind: '127.0.0.1',
    engine: {
      snapshot: () => snapshot,
      state: () => snapshot.state,
      rev: () => snapshot.rev,
      acceptsPress: () => false,
      session: snapshot.session,
    },
    wanted: () => [],
    mediaFile: () => null,
    onAir: () => false,
    changed: () => undefined,
    screensChanged: () => undefined,
    thumbs: () => undefined,
    localOutputs: () => [],
    log,
    now: Date.now,
  });
  nodes.tellAccess(true);
  for (const service of first === 'phones' ? [phones, nodes] : [nodes, phones]) service.resume();
}
const restart = async (first: 'phones' | 'nodes') => {
  await Promise.all([phones.close(), nodes.close()]);
  start(first);
  await answered();
};
const answered = () =>
  vi.waitFor(() => {
    expect(phones.status().state).not.toBe('starting');
    expect(phones.status().secure?.state).not.toBe('starting');
    expect(nodes.status().state).not.toBe('starting');
  });

/** Who answers at each of the ports after Drashti's own: by the certificate it shows. */
const listening = () =>
  Promise.all(
    [1, 2, 3].map(
      (n) =>
        new Promise<string | null>((resolve) => {
          const socket = connect(
            { host: '127.0.0.1', port: base.port + n, rejectUnauthorized: false },
            () => {
              const shown = certificateFingerprint(socket.getPeerCertificate().raw);
              socket.end();
              resolve(shown === MAIN.fingerprint ? 'nodes' : shown === PHONES.fingerprint ? 'phones' : '?');
            },
          );
          socket.once('error', () => resolve(null));
        }),
    ),
  );

async function pairPhone(): Promise<string> {
  phones.setOn(true);
  await answered();
  expect(await phones.startPairingReady('remote', 'Placeholder phone')).toMatchObject({ ok: true });
  await vi.waitFor(() => expect(phones.status().pairing).not.toBeNull());
  return new URL(phones.status().pairing?.url ?? '').origin;
}

/** A node pairs with what Nodes shows: the address, with the port when it is not the usual one, and the code. */
async function pairNode(): Promise<number> {
  nodes.startPairing();
  await answered();
  const offer = nodes.status().pairing;
  if (!offer) throw new Error('No code');
  const usual = base.port + 1;
  const paired = await pairWithMain({
    address: `${offer.addresses[0] ?? ''}${offer.port === usual ? '' : `:${String(offer.port)}`}`,
    defaultPort: usual,
    code: offer.code,
    name: 'Placeholder node',
    version: '1.0.0-test',
  });
  expect(paired).toMatchObject({ ok: true, main: { port: offer.port } });
  return offer.port - base.port;
}

/** Paired before alpha.31: nothing in the settings says a port. */
const pairedBefore = (kind: 'nodes' | 'phones') => {
  if (kind === 'nodes')
    new NodeRepo(db).add({
      name: 'Placeholder node',
      tokenHash: 'a'.repeat(64),
      address: '127.0.0.1',
      version: '1',
    });
  else {
    new SettingsRepo(db).set('network.on', true);
    certificate = true;
  }
};

describe.each(['phones', 'nodes'] as const)('Main’s phones and nodes, %s started first', (first) => {
  it('both paired before alpha.31: the nodes stay where they were paired, the phones’ secure address is the port after', async () => {
    pairedBefore('nodes');
    pairedBefore('phones');
    start(first);
    await answered();
    expect(await listening()).toEqual(['nodes', 'phones', null]);
    expect(phones.status().secure).toMatchObject({ state: 'on', port: base.port + 2 });
    await restart(first === 'phones' ? 'nodes' : 'phones');
    expect(await listening()).toEqual(['nodes', 'phones', null]);
  });

  it('a phone paired, then the first node: the phones stay and the node takes the port after, for good', async () => {
    start(first);
    expect(await pairPhone()).toBe(`https://127.0.0.1:${String(base.port + 1)}`);
    nodes.startPairing();
    await answered();
    // Typed without the port Nodes shows, it is the phones' address that answers.
    const usual = { address: '127.0.0.1', defaultPort: base.port + 1, code: '123456' };
    expect(await pairWithMain({ ...usual, name: 'Placeholder node', version: '1.0.0-test' })).toEqual({
      ok: false,
      message:
        'Main does not take nodes at 127.0.0.1. Type its address exactly as it shows it, with the number after the colon.',
    });
    expect(await pairNode()).toBe(2);
    expect(await listening()).toEqual(['phones', 'nodes', null]);
    expect(phones.status().secure?.state).toBe('on');
    await restart(first);
    expect(await listening()).toEqual(['phones', 'nodes', null]);
    // The node gone, a phone's code asked for again: nothing moves.
    nodes.remove(nodes.status().nodes[0]?.id);
    expect(await pairPhone()).toBe(`https://127.0.0.1:${String(base.port + 1)}`);
  });

  it('a node paired, then the first phone: the node stays, the phones take the port after and keep it with no node left', async () => {
    start(first);
    expect(await pairNode()).toBe(1);
    expect(await pairPhone()).toBe(`https://127.0.0.1:${String(base.port + 2)}`);
    expect(await listening()).toEqual(['nodes', 'phones', null]);
    await restart(first);
    expect(await listening()).toEqual(['nodes', 'phones', null]);
    nodes.remove(nodes.status().nodes[0]?.id);
    await restart(first);
    expect(await listening()).toEqual([null, 'phones', null]);
  });

  it('phones paired before alpha.31 and off now: the first node leaves them their port', async () => {
    pairedBefore('phones');
    new SettingsRepo(db).set('network.on', false);
    start(first);
    expect(await pairNode()).toBe(2);
    phones.setOn(true);
    await answered();
    expect(await listening()).toEqual(['phones', 'nodes', null]);
  });

  it('another program at the port: the first node pairs at the next free one and is found there again', async () => {
    const other = await holds(base.port + 1);
    start(first);
    expect(await pairNode()).toBe(2);
    other?.close();
    await restart(first);
    expect(await listening()).toEqual([null, 'nodes', null]);
  });

  it('another program at the paired nodes’ port: Nodes says what to do, and names no setting; that program closed, the nodes listen by themselves', async () => {
    pairedBefore('nodes');
    const other = await holds(base.port + 1);
    start(first);
    await answered();
    expect(nodes.status()).toMatchObject({
      state: 'failed',
      message: `Port ${String(base.port + 1)} is in use by another program on this computer, so nodes cannot connect. Close that program and start Drashti again, or restart the computer.${START_AGAIN_WORDS}`,
    });
    other?.close();
    await vi.waitFor(
      () => {
        expect(nodes.status()).toMatchObject({ state: 'listening', message: null });
      },
      { timeout: 3 * (START_AGAIN_MS[0] ?? 0) },
    );
    expect((await listening())[0]).toBe('nodes');
  }, 20_000);

  it('Phones never takes the nodes’ port as its own, whichever was there first', async () => {
    pairedBefore('nodes');
    const own = `Port ${String(base.port + 1)} is the one this computer’s nodes use. Choose another port for Drashti.`;
    start(first);
    expect(phones.setPort(base.port + 1)).toEqual({ ok: false, message: own });
    // Set so before alpha.31.
    new SettingsRepo(db).set('network.port', base.port + 1);
    new SettingsRepo(db).set('network.on', true);
    await restart(first);
    expect(phones.status()).toMatchObject({ state: 'failed', message: own });
    expect(await listening()).toEqual(['nodes', null, null]);
    expect(phones.setPort(base.port)).toMatchObject({ ok: true });
    await vi.waitFor(() =>
      expect(phones.status()).toMatchObject({ state: 'listening', port: base.port, message: null }),
    );
  });

  it('a secure port kept that is Drashti’s own: the phones’ secure address takes the next all the same', async () => {
    pairedBefore('phones');
    new SettingsRepo(db).set('network.securePort', base.port);
    start(first);
    await answered();
    expect(phones.status()).toMatchObject({ state: 'listening', port: base.port, message: null });
    expect(phones.status().secure).toMatchObject({ state: 'on', port: base.port + 1 });
  });

  it('a port changed as Drashti quits: nothing listens after', async () => {
    pairedBefore('phones');
    start(first);
    await answered();
    expect(phones.setPort(base.port + 2)).toMatchObject({ ok: true });
    await Promise.all([phones.close(), nodes.close()]);
    // Long enough for a phones' worker to have come up.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await listening()).toEqual([null, null, null]);
  });
});
