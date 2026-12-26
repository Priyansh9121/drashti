import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { Socket } from 'node:net';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { API_ROUTES } from '../../../src/main/network/server/server';
import { hashToken } from '../../../src/main/network/server/tokens';
import { ENGINE_STATE_VERSION } from '../../../src/shared/engine/state';
import type { DeviceAuth } from '../../../src/shared/phones/network-api';
import { chance } from '../network/bad-wifi';
import {
  frame,
  hall,
  type Hall,
  http,
  inTurns,
  made,
  pause,
  portAt,
  type Said,
  statusOf,
  talk,
  unlimited,
  upgrade,
} from '../network/hard-network';

/*
 * The clever teenager on the mandir's Wi-Fi (alpha.31's hard tests), by hand, only ever against servers of this
 * process on this computer's loopback: every request without a key and with a wrong one, paths that climb out, every
 * kind of broken feed message, and connections without end. Nothing answers that should not, nothing crashes, and a
 * paired phone is served all the while. A31_SEED=<n> repeats a run's chance, A31_ROUNDS=<n> sends
 * a paired phone's and node's rubbish that many times over.
 */

const SEED = Number(process.env['A31_SEED'] ?? 31);
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? 3);
const KEYS = {
  remote: made('remote', 1),
  stage: made('stage', 1),
  chat: made('chat', 1),
  old: made('old', 1),
};
/** Four computers: as many as one address has places for, as one node's new connection takes its old one's. */
const NODE_KEYS = [1, 2, 3, 4].map((i) => made('node', i));
const NODE_KEY = NODE_KEYS[0] ?? '';
const bearer = (key: string) => `Authorization: Bearer ${key}`;

let roll = chance(SEED);
const pick = <T>(of: readonly T[]): T => of[Math.floor(roll() * of.length)] as T;
let at: Hall;
const uncaught: string[] = [];
const caught = (error: unknown) => {
  uncaught.push(error instanceof Error ? (error.stack ?? error.message) : String(error));
};

test.beforeEach(async () => {
  test.setTimeout(10 * 60_000);
  console.log(`ATTACK seed ${SEED}`);
  roll = chance(SEED);
  uncaught.length = 0;
  process.on('uncaughtException', caught);
  process.on('unhandledRejection', caught);
  const devices = Object.entries(KEYS).map(([kind, key]): DeviceAuth => ({
    id: `d-${kind}`,
    name: kind,
    kind: kind === 'old' ? 'remote' : (kind as 'remote' | 'stage' | 'chat'),
    tokenHash: hashToken(key),
  }));
  at = await hall(devices, NODE_KEYS);
  // One of them unpaired since.
  at.phones.setDevices(devices.filter((d) => d.id !== 'd-old'));
});
test.afterEach(async () => {
  await at.close();
  process.off('uncaughtException', caught);
  process.off('unhandledRejection', caught);
  expect(uncaught, 'errors nobody caught').toEqual([]);
});

const filled = (route: string) => {
  const [method = '', path = ''] = route.split(' ');
  return {
    method,
    path: path.replaceAll(/:\w+/gu, 'placeholder'),
    body: method === 'POST' ? '{"code":"123456"}' : '',
  };
};

test('no request is answered without a good key, and another kind of device’s key reaches only its own', async () => {
  unlimited(at.phones);
  const bad: Record<string, string[]> = {
    none: [],
    'an unpaired phone’s': [bearer(KEYS.old)],
    guessed: [bearer(randomBytes(27).toString('base64url'))],
    empty: ['Authorization: Bearer '],
    'its hash': [bearer(hashToken(KEYS.remote))],
    'one letter off': [bearer(`${KEYS.remote.slice(0, -1)}1`)],
    'half of it': [bearer(KEYS.remote.slice(0, 20))],
    'as a password': [`Authorization: Basic ${Buffer.from(`x:${KEYS.remote}`).toString('base64')}`],
    'in a cookie': [`Cookie: token=${KEYS.remote}`],
    'after a bad one': [bearer('x'), bearer(KEYS.remote)],
    'a name every object has': [bearer('__proto__')],
    'another such name': [bearer('constructor')],
  };
  const jobs = API_ROUTES.filter((r) => !r.endsWith('/pair')).flatMap((r) =>
    Object.entries(bad).map(([key, headers]) => ({ r, key, headers })),
  );
  const answered: string[] = [];
  await inTurns(jobs, 20, async ({ r, key, headers }) => {
    const { method, path, body } = filled(r);
    // In the address too, where a key never counts for a change or a reading.
    const query = method === 'GET' ? `?key=${KEYS.remote}` : '';
    const status = statusOf(
      await talk(at.phonesPort, http(method, `${path}${query}`, at.phonesPort, headers, body)),
    );
    if (status !== 401) answered.push(`${r} with ${key}: ${status}`);
  });
  console.log(`ATTACK ${jobs.length} requests with bad keys, ${answered.length} answered otherwise than 401`);
  expect(answered).toEqual([]);
  expect(at.asked, 'what reached the main process').toEqual([]);

  const through = async (key: string) => {
    const let_: string[] = [];
    await inTurns(API_ROUTES, 20, async (r) => {
      const { method, path } = filled(r);
      const answer = await talk(
        at.phonesPort,
        http(method, path, at.phonesPort, [bearer(key)], method === 'POST' ? '{}' : ''),
      );
      if (statusOf(answer) === 200) let_.push(r);
    });
    return let_.sort();
  };
  const own = ['GET /api/v1/me', 'GET /api/v1/stage', 'GET /api/v1/state', 'GET /api/v1/status'];
  expect(
    (await through(KEYS.stage)).filter((r) => !own.includes(r)),
    'a stage display’s key',
  ).toEqual([]);
  expect(
    (await through(KEYS.chat)).filter((r) => r !== 'GET /api/v1/me' && !r.includes('/api/v1/chat')),
    'a chat phone’s key',
  ).toEqual([]);
});

test('no path climbs out of the pages Drashti serves', async () => {
  unlimited(at.phones);
  const up = [
    '..',
    '%2e%2e',
    '%252e%252e',
    '..%2f',
    '..%5c',
    '..\\',
    '%c0%ae%c0%ae',
    '..;',
    '.%00.',
    '....//',
    '%u002e%u002e',
    '\uff0e\uff0e',
  ];
  const ends = ['drashti.sqlite', 'secret.txt', 'etc/passwd', 'web/secret.txt', 'x.map'];
  const from = [
    '/',
    '/assets/',
    '//assets/',
    '/assets//',
    '/assets/a.js/',
    '/pair/',
    '/api/v1/media/',
    '/api/v1/',
    '/remote/../',
    'http://127.0.0.1/assets/',
    'file:///',
    '/assets/a.js?/',
    '/assets/a.js#/',
    '\\assets\\',
  ];
  const parts = [
    ...up,
    ...ends,
    'assets',
    '/',
    '\\',
    '%2f',
    '%00',
    'a.js',
    '?',
    '#',
    ';',
    ':',
    '%',
    '%zz',
    '~',
    'CON',
    '::$DATA',
    '*',
  ];
  const paths = [
    ...from.flatMap((f) =>
      up.flatMap((u) => ends.flatMap((e) => [1, 3].map((n) => `${f}${`${u}/`.repeat(n)}${e}`))),
    ),
    ...Array.from(
      { length: 1500 },
      () =>
        `/${Array.from({ length: 1 + Math.floor(roll() * 6) }, () => pick(parts)).join(pick(['/', '', '%2f']))}`,
    ),
    ...[
      `/${'a'.repeat(9000)}`,
      `/${'%41'.repeat(5000)}`,
      `/${'../'.repeat(2500)}`,
      '*',
      '/',
      '/\u0000',
      '/assets',
      '/assets/',
      '/secret.txt',
      '/assets/x.map',
    ],
  ];
  const leaks: string[] = [];
  await inTurns(paths, 25, async (path) => {
    for (const method of [
      'GET',
      pick(['HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'TRACE', 'CONNECT', 'PROPFIND']),
    ]) {
      const { text } = await talk(at.phonesPort, http(method, path, at.phonesPort, [bearer(KEYS.remote)]));
      if (text.includes(at.secret) || text.includes('root:')) leaks.push(`${method} ${path}`);
    }
  });
  console.log(`ATTACK ${paths.length} paths, each two ways`);
  expect(leaks, 'files that are not Drashti’s pages').toEqual([]);
  expect(
    statusOf(await talk(at.phonesPort, http('GET', '/assets/a.js', at.phonesPort))),
    'its own are served',
  ).toBe(200);
});

function rubbish(depth = 0): unknown {
  const kind = Math.floor(roll() * (depth > 4 ? 6 : 9));
  if (kind === 0) return null;
  if (kind === 1) return roll() < 0.5;
  if (kind === 2) return pick([0, -1, 1e308, -1e308, 2 ** 53, 0.1, 1e-320]);
  if (kind < 5)
    return pick([
      '',
      '\u0000',
      '\ud800',
      'x'.repeat(3000),
      '__proto__',
      'hello',
      'clock',
      'resync',
      '../../etc',
      '\u202e',
    ]);
  if (kind === 5) return pick([[], {}]);
  if (kind === 6) return Array.from({ length: Math.floor(roll() * 6) }, () => rubbish(depth + 1));
  const names = [
    'type',
    't0',
    'token',
    '__proto__',
    'constructor',
    'chat',
    'rev',
    'session',
    'lowerThirdMotions',
    'id',
    '0',
    'toString',
    'code',
  ];
  return Object.fromEntries(
    Array.from({ length: Math.floor(roll() * 6) }, () => [pick(names), rubbish(depth + 1)]),
  );
}
// JSON writes nothing for what is not there.
const written = (v: unknown): string | undefined => JSON.stringify(v);
const json = (v: unknown) => written(v) ?? 'null';
/** One thing no phone and no node ever sends. */
function broken(): Buffer[] {
  switch (Math.floor(roll() * 12)) {
    case 0:
      return [frame(1, '['.repeat(4000))];
    case 1:
      return [frame(1, '{"type":"hello","token":')];
    case 2:
      return [frame(1, Buffer.alloc(5_000_000, 65))];
    case 3:
      return [frame(1, 'x', { claim: 2 ** 40 })];
    case 4:
      return [frame(2, randomBytes(200))];
    case 5:
      return [frame(1, Buffer.from([0xff, 0xfe, 0xc0, 0x80]))];
    case 6:
      return [frame(1, '{"type":"hello"}', { mask: false })];
    case 7:
      return [
        frame(1, '{"type":', { fin: false }),
        ...Array.from({ length: 200 }, () => frame(0, ' ', { fin: false })),
      ];
    case 8:
      return [frame(pick([3, 7, 11, 15]), 'x'), frame(1, '{}', { rsv: 0x40 })];
    case 9:
      return [frame(8, Buffer.from([0]))];
    case 10:
      return [frame(9, Buffer.alloc(400))];
    default:
      return Array.from({ length: 1 + Math.floor(roll() * 5) }, () => frame(1, json(rubbish())));
  }
}
/** What this process still holds once its rubbish is collected, in MB: the whole of it swings by 100 MB and more. */
function heldMB(): number {
  setFlagsFromString('--expose-gc');
  const collect = runInNewContext('gc') as () => void;
  collect();
  collect();
  const { heapUsed, external } = process.memoryUsage();
  return Math.round((heapUsed + external) / 1e6);
}
const letIn = (said: Said) => said.text.includes('"welcome"') || said.text.includes('"engine"');

for (const [who, path, secure, key] of [
  ['the phones’ server', '/api/v1/feed', false, KEYS.remote],
  ['the node link', '/node/v1/feed', true, NODE_KEY],
] as const)
  test(`broken feed messages: ${who} lets nobody in, and nobody down`, async () => {
    const server = secure ? at.nodes : at.phones;
    const port = secure ? at.nodesPort : at.phonesPort;
    unlimited(server);
    const hello = (token: unknown) =>
      frame(1, json({ type: 'hello', token, version: 'v', protocol: 1, engine: ENGINE_STATE_VERSION }));
    const feed = (then: Buffer[], headers: string[] = []) =>
      talk(port, upgrade(path, port, headers), { ms: 400, secure, then });
    const all = Array.from({ length: 600 }, broken);
    const wrong: string[] = [];
    await inTurns(all, 9, async (then) => {
      if (letIn(await feed(then))) wrong.push('a broken message');
    });
    for (const token of [
      KEYS.old,
      hashToken(key),
      '',
      5,
      [key],
      { a: 1 },
      'x'.repeat(3000),
      null,
      '__proto__',
    ])
      if (letIn(await feed([hello(token)]))) wrong.push(`the key ${json(token).slice(0, 40)}`);
    expect(wrong, 'let in with').toEqual([]);
    let paired = 0;
    const pairedFeed = async (then: Buffer[]) => {
      const orders = ['health', 'thumb', 'video-cue', 'cannot-play', 'controller-action', 'resync', 'clock'];
      const odd = frame(
        1,
        json({
          type: pick(orders),
          health: rubbish(),
          request: rubbish(),
          report: rubbish(),
          screenId: rubbish(),
          jpeg: rubbish(),
          t0: rubbish(),
        }),
      );
      if (letIn(await feed([hello(key), odd, ...then]))) paired += 1;
    };
    const held = [heldMB()];
    for (let round = 0; round < ROUNDS; round++) {
      await inTurns(all, 5, pairedFeed);
      held.push(heldMB());
    }
    console.log(
      `ATTACK ${who}: ${all.length} broken feeds unpaired, ${ROUNDS} times ${all.length} paired, ${paired} of them let in first; MB held before and after each round: ${held.join(' ')}`,
    );
    expect(paired, 'paired feeds that were let in first').toBeGreaterThan(ROUNDS * all.length * 0.9);
    expect((held.at(-1) ?? 0) - (held[0] ?? 0), 'MB more held after all of it').toBeLessThan(100);
    expect(
      (held.at(-1) ?? 0) - (held[1] ?? 0),
      'MB more held after the last round than the first',
    ).toBeLessThan(20);
    expect(at.asked, 'what reached the main process').toEqual([]);
    // Another site's page in a paired phone's browser.
    if (!secure) expect(statusOf(await feed([hello(key)], ['Origin: http://placeholder.example']))).toBe(403);
    expect(letIn(await feed([hello(key)])), 'a good feed is let in after all that').toBe(true);
  });

// In one piece, a broken frame is read even when the connection has just been refused (alpha.31: it ended every
// wireless camera). Each door with room, and with all of one address's places held.
test('a broken message in one piece with its request ends nothing but its own connection, refused or not', async () => {
  for (const [who, path, secure, keys] of [
    ['the phones’ server', '/api/v1/feed', false, [KEYS.remote]],
    ['the node link', '/node/v1/feed', true, NODE_KEYS],
  ] as const) {
    const port = secure ? at.nodesPort : at.phonesPort;
    unlimited(secure ? at.nodes : at.phones);
    const hello = (i: number) =>
      frame(
        1,
        json({
          type: 'hello',
          token: keys[i % keys.length],
          version: 'v',
          protocol: 1,
          engine: ENGINE_STATE_VERSION,
        }),
      );
    const answers = new Map<number, number>();
    for (const full of [false, true]) {
      const from = full ? '192.168.1.60' : '192.168.1.61';
      const on = new AbortController();
      // Let in, so that they keep their places: one after another, for a node keeps one place only, and two of one key
      // among the first would leave a place free.
      const held: ReturnType<typeof talk>[] = [];
      for (let i = 0; i < (full ? 12 : 0); i++)
        await new Promise<void>((settled) => {
          held.push(
            talk(port, upgrade(path, port), {
              ms: 60_000,
              secure,
              localPort: portAt(from),
              then: [hello(i)],
              until: on.signal,
              settled,
            }),
          );
        });
      await pause(500);
      const tries = Array.from({ length: 300 }, () => ({
        request: pick([
          upgrade(path, port),
          upgrade(path, port),
          upgrade(path, port),
          upgrade('/elsewhere', port),
          upgrade(path, port, ['Origin: http://placeholder.example']),
          upgrade(path, port).replace('Version: 13', 'Version: 12'),
          upgrade(path, port).replace(/Key: .*/u, 'Key: x'),
          upgrade(path, port).replace('GET', 'POST'),
          upgrade(path, port).replace('websocket', 'h2c'),
        ]),
        behind: pick([Buffer.from([0xff, 0xff, 0, 0]), Buffer.from([0x81, 0xff]), ...broken()]),
      }));
      await inTurns(tries, 3, async ({ request, behind }) => {
        const { text } = await talk(port, Buffer.concat([Buffer.from(request), behind]), {
          ms: 100,
          secure,
          localPort: portAt(from),
        });
        const status = statusOf({ text, closed: true });
        answers.set(status, (answers.get(status) ?? 0) + 1);
        if (uncaught.length > 0) throw new Error(`${who}, ${full ? 'full' : 'with room'}: ${uncaught[0]}`);
      });
      on.abort();
      await Promise.all(held);
    }
    console.log(`ATTACK ${who}, in one piece: answers ${json([...answers].sort())}`);
    expect(answers.get(101), 'connections made').toBeGreaterThan(20);
    expect(answers.get(503), 'connections refused for want of a place').toBeGreaterThan(20);
    const good = await talk(port, upgrade(path, port), { secure, then: [hello(0)], ms: 1500 });
    expect(letIn(good), `${who} lets a good one in after all that`).toBe(true);
  }
});

test('connections without end from 40 addresses never shut a paired phone out', async () => {
  const port = at.phonesPort;
  const phone = () => portAt('192.168.1.50');
  for (const perSecond of [100, 500]) {
    const held = new Set<Socket>();
    let count = 0;
    let on = true;
    const goesOn = () => on;
    const flood = (async () => {
      while (goesOn()) {
        for (let i = 0; i < perSecond / 50; i++) {
          count += 1;
          const s = new Socket();
          s.on('error', () => held.delete(s));
          s.on('close', () => held.delete(s));
          s.connect({ port, host: '127.0.0.1', localPort: portAt(`fe80::${(count % 40).toString(16)}`) });
          s.write(count % 2 ? 'GET /pair HT' : upgrade('/api/v1/feed', port));
          held.add(s);
        }
        await pause(20);
      }
    })();
    let lost = 0;
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      const from = Date.now();
      const answer = await talk(port, http('GET', '/api/v1/state', port, [bearer(KEYS.remote)]), {
        ms: 3000,
        localPort: phone(),
      });
      if (statusOf(answer) === 200) worst = Math.max(worst, Date.now() - from);
      else lost += 1;
      await pause(50);
    }
    const told = await talk(port, upgrade('/api/v1/feed', port), {
      ms: 1500,
      localPort: phone(),
      then: [frame(1, json({ type: 'hello', token: KEYS.remote }))],
    });
    on = false;
    await flood;
    for (const s of held) s.destroy();
    console.log(
      `ATTACK ${perSecond} connections a second (${count}): ${lost} of 40 requests lost, the slowest ${worst} ms`,
    );
    expect(lost, `a paired phone’s requests lost at ${perSecond} connections a second`).toBe(0);
    expect(letIn(told), 'its feed is let in').toBe(true);
  }
});
