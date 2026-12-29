import { test } from '@playwright/test';
import { appendFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eveningMedia } from '../../soak/evening';
import { madeOf, readPage, readProcesses } from '../../soak/meters';
import { allocated, dispatch, KINDS, smallHall } from '../../soak/one-kind';
import { letTimePass } from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * What Drashti holds, process by process and by what it is for (alpha.33; the owner, 30 Dec 2026: "memory is still an
 * issue for us"), in the room of an older iMac: a window of 2048 × 1152 at two pixels to a point, one hall. By hand:
 *   A31_TABLE=1  A31_ROUNDS=2 (hours made short, the same each time)  A31_SCALE=2  A31_PART=2 (1/2 of an hour's doings)
 * Nothing is collected before a reading but the last: what an evening has in memory is what counts.
 */
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? '2');
const PART = Number(process.env['A31_PART'] ?? '3');
const HOUR = [
  ...['slides', 'pictures', 'nextVideos', 'lowerThirds', 'timers', 'music'],
  ...['messages', 'tools', 'hands', 'appearance', 'simple'],
];

test('what Drashti holds, process by process, at rest and after hours made short', async () => {
  test.skip(process.env['A31_TABLE'] !== '1', 'started by hand: A31_TABLE=1');
  test.setTimeout(3_000_000);
  const out = mkdtempSync(join(tmpdir(), 'drashti-a33-'));
  eveningMedia(testFfmpeg() ?? 'ffmpeg', out, 3);
  const from = Date.now();
  const h = await smallHall(out, false, {
    stage: false,
    window: { width: 2048, height: 1152 },
    scale: Number(process.env['A31_SCALE'] ?? '2'),
  });
  const file = process.env['A31_OUT']?.replace(/[^/]+$/u, 'a33-lessmemory.jsonl');
  const look = async (when: string, whole = true) => {
    const all = await readProcesses(h.app);
    const line: Record<string, unknown> = {
      build: process.env['A31_BUILD'] ?? 'this',
      when,
      s: Math.round((Date.now() - from) / 1000),
      mb: Math.round(all.reduce((sum, p) => sum + p.mb, 0)),
      of: Object.fromEntries(all.map((p, i) => [`${p.name}#${String(i)}`, Math.round(p.mb)])),
    };
    if (whole) {
      const big = all.filter((p) => p.mb > 40);
      line['footprint'] = Object.fromEntries(
        await Promise.all(big.map(async (p) => [p.name, await madeOf(p.pid)] as const)),
      );
      line['allocators'] = await allocated(
        h.app,
        join(out, 'table.trace.json'),
        Object.fromEntries(big.map((p) => [p.name, p.pid])),
      ).catch((error: unknown) => String(error));
      line['pages'] = Object.fromEntries(
        await Promise.all(
          Object.entries(h.pages).map(async ([name, page]) => {
            const cdp = h.cdps[name];
            if (!cdp) return [name, null] as const;
            const own = await readPage(page, cdp);
            const videos = await page.evaluate(() =>
              [...document.querySelectorAll('video')].map(
                (v) =>
                  `${Object.keys(v.dataset).join(' ')} ${String(v.videoWidth)}x${String(v.videoHeight)} ready ${String(v.readyState)}`,
              ),
            );
            return [name, { ...own, long: undefined, videos }] as const;
          }),
        ),
      );
    }
    console.log(`TABLE ${JSON.stringify(line)}`);
    if (file) appendFileSync(file, `${JSON.stringify(line)}\n`);
  };
  try {
    for (let n = 0; n < 12; n++) {
      await look('the start', false);
      await letTimePass(h.win, 5000, 'what is made ready at the start');
    }
    await letTimePass(h.win, 60_000, 'nothing up');
    await look('at rest');
    await dispatch(h.win, { type: 'goLive', presentationId: h.songs[0] ?? '', slideIndex: 0 });
    await letTimePass(h.win, 15_000, 'a slide is up');
    await look('a slide up');
    for (let round = 1; round <= ROUNDS; round++) {
      for (const name of HOUR) {
        const kind = KINDS[name];
        if (!kind) throw new Error(`no kind ${name}`);
        const many = Math.ceil(kind.anHour / PART);
        let refused = 0;
        for (let i = 0; i < many; i++) await kind.once(h, i).catch(() => refused++);
        await look(
          `${String(round)} ${name} x${String(many)}${refused ? ` (${String(refused)} refused)` : ''}`,
          false,
        );
      }
      await look(`hour ${String(round)}, still in use`);
      for (const type of ['hideAudienceTimer', 'hideLowerThird', 'clearAll'] as const)
        await dispatch(h.win, { type });
      await letTimePass(h.win, 90_000, 'all is cleared');
      await look(`hour ${String(round)}, 90 s after Clear all`);
    }
    for (const cdp of Object.values(h.cdps)) await cdp.send('HeapProfiler.collectGarbage');
    await letTimePass(h.win, 5000, 'collected');
    await look('collected');
    for (const cdp of Object.values(h.cdps))
      await cdp.send('Memory.simulatePressureNotification', { level: 'critical' });
    await letTimePass(h.win, 10_000, 'told that memory is short');
    await look('told that memory is short');
  } finally {
    await h.close();
  }
});
