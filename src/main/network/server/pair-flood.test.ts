import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { PairAnswer } from '../../../shared/phones/network-api';
import { NetworkServer } from './server';

/*
 * Codes guessed at Drashti in a flood (alpha.33): many requests in one go down one connection, each sent before the
 * first is answered. Every one that passes the limits is the main process's to answer, and it carries the show.
 */

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function start(answer: (code: string) => PairAnswer, answersInMs: number) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-pair-flood-'));
  mkdirSync(join(dir, 'web'));
  writeFileSync(join(dir, 'web', 'pair.html'), '<!doctype html>');
  const asked: string[] = [];
  server = new NetworkServer({
    request: () => Promise.resolve({ status: 200, body: {} }),
    pair: async (code) => {
      asked.push(code);
      await new Promise((resolve) => setTimeout(resolve, answersInMs));
      return answer(code);
    },
    mediaSource: () => Promise.resolve(null),
    connected: () => undefined,
    seen: () => undefined,
    resync: () => undefined,
    log: () => undefined,
  });
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
  });
  if (!started.ok) throw new Error(started.message);
  server.setLetIn(true);
  return { port: started.port, asked };
}

/** Every code down one connection at once; the answers' statuses, in turn. */
function inOneGo(port: number, codes: readonly string[]): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    let said = '';
    const statuses = () => [...said.matchAll(/HTTP\/1\.1 (\d{3})/gu)].map((m) => Number(m[1]));
    socket.on('data', (data: Buffer) => {
      said += data.toString('latin1');
      if (statuses().length >= codes.length) socket.destroy();
    });
    socket.on('error', reject);
    socket.on('close', () => resolve(statuses()));
    socket.write(
      codes
        .map((code) => {
          const body = JSON.stringify({ code });
          return `POST /api/v1/pair HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body}`;
        })
        .join(''),
    );
  });
}

const codes = (count: number, from = 100_000) => Array.from({ length: count }, (_, i) => String(from + i));
const wrong: PairAnswer = { ok: false, status: 403, message: 'That code is wrong or has expired.' };

it('three hundred wrong codes sent before the first is answered: five are tried, as one after another', async () => {
  const { port, asked } = await start(() => wrong, 50);
  const statuses = await inOneGo(port, codes(300));
  expect(asked).toHaveLength(5);
  expect(statuses.filter((s) => s === 403)).toHaveLength(5);
  expect(statuses.filter((s) => s === 429)).toHaveLength(295);
});

it('a code that is no wrong try (an ended Chat QR’s) asked for without end stops at the address’s allowance', async () => {
  const { port, asked } = await start(() => ({ ok: false, status: 410, message: 'That code has ended.' }), 0);
  const before = performance.now();
  for (let i = 0; i < 300; i++) await inOneGo(port, codes(5).fill('123456'));
  const seconds = (performance.now() - before) / 1000;
  // 200 at once, then 50 a second (server.ts, perAddress).
  expect(asked.length).toBeLessThanOrEqual(200 + Math.ceil(seconds * 50));
});

it('phones pairing at the same moment are all let through, whoever is slow', async () => {
  const { port, asked } = await start(
    (code) => (code === '100003' ? { ok: false, status: 410, message: 'Ended.' } : wrong),
    20,
  );
  expect(await inOneGo(port, codes(4))).toEqual([403, 403, 403, 410]);
  // What is answered as no wrong try gives its place back: three counted, so two more.
  expect(await inOneGo(port, codes(3, 200_000))).toEqual([403, 403, 429]);
  expect(asked).toHaveLength(6);
});
