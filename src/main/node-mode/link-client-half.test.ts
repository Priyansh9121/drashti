import type { ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import { afterEach, expect, it } from 'vitest';
import { makeIdentity } from '../nodes/certificate';
import { pairWithMain } from './link-client';

/* Main goes in the middle of its answer to a node that pairs (alpha.33): its Drashti stopped, its cable pulled. */

const MAIN = makeIdentity('Placeholder Main');
let server: Server | null = null;
afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

/** A node pairing with a Main that begins its answer, and then does this. */
async function pairWith(then: (res: ServerResponse) => void) {
  const main = createServer({ cert: MAIN.certPem, key: MAIN.keyPem, minVersion: 'TLSv1.3' }, (req, res) => {
    req.resume();
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': 500 });
    res.write('{"ok":true,', () => then(res));
  });
  server = main;
  await new Promise<void>((resolve) => main.listen(0, '127.0.0.1', resolve));
  const address = main.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  let late: NodeJS.Timeout | undefined;
  const answer = await Promise.race([
    pairWithMain({
      address: `127.0.0.1:${port}`,
      defaultPort: 8741,
      code: '123456',
      name: 'Placeholder node',
      version: '1.0.0-test',
    }),
    new Promise<'still waiting'>((resolve) => {
      late = setTimeout(() => resolve('still waiting'), 13_000);
    }),
  ]);
  clearTimeout(late);
  return answer;
}

it('goes at once: the node says that Main could not be reached, and can pair again', async () => {
  expect(await pairWith((res) => res.destroy())).toMatchObject({ ok: false });
});

it('stays open and says no more: the node gives up within its 10 seconds', async () => {
  expect(await pairWith(() => undefined)).toMatchObject({ ok: false });
}, 20_000);
