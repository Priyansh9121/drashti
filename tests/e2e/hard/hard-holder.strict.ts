import { test } from '@playwright/test';
import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eveningMedia } from '../../soak/evening';
import { oneKind, pressed, smallHall, toldOf } from '../../soak/one-kind';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Which action holds memory (tests/soak/one-kind.ts). Started by hand only:
 *   A31_KINDS=slides,videos   which kinds, one after another in one app
 *   A31_LOOK=stream          a heap snapshot of that page after each block, left in A31_OUT
 *   A31_ROUNDS=2  A31_TIMES=60  A31_STREAM=0  A31_OUT=<folder>
 *   A31_MEDIA=<the longest sabha's media>   where left out, what is needed of it is made
 *   A31_COLLECT=0   nothing is collected before a reading: what an evening would have in memory then
 */
const kinds = (process.env['A31_KINDS'] ?? '').split(',').filter(Boolean);

test('which action holds memory', async () => {
  test.skip(kinds.length === 0, 'started by hand: A31_KINDS');
  test.setTimeout(3_600_000);
  const out = process.env['A31_OUT'] ?? join(process.cwd(), 'test-results', 'a31-holder');
  mkdirSync(out, { recursive: true });
  const media = process.env['A31_MEDIA'] ?? mkdtempSync(join(tmpdir(), 'drashti-a31-'));
  if (!process.env['A31_MEDIA']) eveningMedia(testFfmpeg() ?? 'ffmpeg', media, 3);
  const h = await smallHall(media, process.env['A31_STREAM'] !== '0');
  try {
    for (const name of kinds) {
      const from = Date.now();
      const { times, readings, faults } = await oneKind(
        h,
        name,
        out,
        Number(process.env['A31_ROUNDS'] ?? 2),
        process.env['A31_TIMES'] ? Number(process.env['A31_TIMES']) : undefined,
      );
      appendFileSync(join(out, 'readings.jsonl'), `${JSON.stringify({ name, times, readings, faults })}\n`);
      console.log(
        `${toldOf(name, times, readings)}\n  took ${String(Math.round((Date.now() - from) / 1000))} s; faults: ${String(faults.length)} ${faults.slice(0, 3).join(' | ')}`,
      );
    }
    const last = await pressed(h, out);
    console.log(`After every process was told that memory is short:\n${toldOf('nothing', 1, [last])}`);
  } finally {
    await h.close();
  }
});
