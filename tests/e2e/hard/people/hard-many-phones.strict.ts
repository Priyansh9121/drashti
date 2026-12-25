import { expect, test } from '@playwright/test';
import { hashToken } from '../../../../src/main/network/server/tokens';
import { BadWifi, chance, type Faults } from '../../network/bad-wifi';
import { DECK, hall, made, ModelPhone, ModelScreen, pause, portAt } from '../../network/hard-network';

/*
 * A full mandir on its worst Wi-Fi (alpha.31's hard tests), by hand: 40 phones and 10 second computers, each behind its
 * own seeded bad Wi-Fi, on Drashti's own servers and show engine. After every fault each has what LIVE has, none ever
 * went back to an older slide, no press is done twice or told wrongly, no screen forgot its pairing, and the servers'
 * memory is steady. No window: tests/e2e/a31-hard-network and a31-hard-node hold the real pages.
 *   A31_SEED=<n>         repeats a run's chance
 *   A31_BREAKS=600       the breaks, in seconds, in place of 1, 20 and 45 (600: the test takes 12 minutes)
 */

const SEED = Number(process.env['A31_SEED'] ?? 31);
const BREAKS = (process.env['A31_BREAKS'] ?? '1,20,45').split(',').map(Number);
const PHONES = 40;
const SCREENS = 10;
/** Each fault, how long the show goes on in it, and how soon after its last change all must have it (s). */
const FAULTS: [string, Faults, number, number][] = [
  ['a good Wi-Fi', {}, 5, 2],
  ['5 in 100 packets lost', { lossPct: 5, delayMs: 5 }, 15, 15],
  ['30 in 100 packets lost', { lossPct: 30, delayMs: 10 }, 20, 60],
  ['2 s late, there and back', { delayMs: 1000 }, 15, 10],
  ['4 s late, there and back', { delayMs: 2000 }, 15, 20],
  ['up to 0.4 s of jitter', { jitterMs: 400 }, 10, 5],
  ['20 kB a second', { bytesPerSecond: 20_000 }, 10, 20],
];

async function crowd() {
  console.log(`CROWD seed ${SEED}`);
  const roll = chance(SEED);
  const remotes = Array.from({ length: PHONES }, (_, i) => made('phone', i));
  const screens = Array.from({ length: SCREENS }, (_, i) => made('node', i));
  const at = await hall(
    remotes.map((key, i) => ({
      id: `p${i}`,
      name: `Phone ${i}`,
      kind: i % 4 === 3 ? 'stage' : 'remote',
      tokenHash: hashToken(key),
    })),
    screens,
  );
  const { engine } = at;
  const wifis = [...remotes, ...screens].map((_, i) => {
    const wifi = new BadWifi(i < PHONES ? at.phonesPort : at.nodesPort, SEED * 1000 + i);
    // Each phone at an address of its own, as the limits count them.
    if (i < PHONES) wifi.nextPort = () => portAt(`192.168.1.${10 + i}`);
    return wifi;
  });
  const ports = await Promise.all(wifis.map((w) => w.listen()));
  const phones = remotes.map((key, i) => new ModelPhone(ports[i] ?? 0, key));
  const nodes = screens.map((key, i) => new ModelScreen(at.main, ports[PHONES + i] ?? 0, key));
  const all = [...phones, ...nodes];
  const slide = (slideIndex: number) => engine.dispatch({ type: 'goLive', presentationId: DECK, slideIndex });
  return {
    engine,
    phones,
    nodes,
    wifis,
    roll,
    slide,
    faults: (f: Faults) => {
      for (const w of wifis) w.faults = f;
    },
    /** Until everyone has exactly what LIVE has: how long the slowest took (ms). */
    everyone: async (what: string, withinS: number) => {
      const from = Date.now();
      let behind = all;
      while (behind.length > 0 && Date.now() - from < withinS * 1000) {
        await pause(20);
        behind = behind.filter((one) => !one.copy.same(engine));
      }
      const took = Date.now() - from;
      console.log(
        `CROWD ${what}: ${behind.length === 0 ? `all the same as LIVE after ${took} ms` : `${behind.length} behind after ${took} ms`}, ${Math.round(process.memoryUsage().rss / 1e6)} MB`,
      );
      expect.soft(behind.length, `${what}: phones and screens not showing LIVE after ${withinS} s`).toBe(0);
    },
    /** The operator goes on: slides, now and then a black-out or a message. */
    goOn: async (seconds: number) => {
      const until = Date.now() + seconds * 1000;
      for (let i = 0; Date.now() < until; i++) {
        const what = roll();
        if (what < 0.7) slide(Math.floor(roll() * 400));
        else if (what < 0.85) engine.dispatch({ type: 'setBlackout', on: i % 2 === 0 });
        else engine.dispatch({ type: 'showMessage', message: { id: 'm', text: `Placeholder ${i}` } });
        await pause(100 + roll() * 400);
      }
    },
    end: async () => {
      const back = all.filter((one) => one.copy.wentBack > 0).length;
      const forgot = nodes.filter((n) => n.forgotten).length;
      const sentOff = [...new Set(phones.flatMap((p) => p.byes))];
      for (const one of all) one.stop();
      for (const w of wifis) await w.close();
      await at.close();
      expect(back, 'phones and screens that went back to an older slide').toBe(0);
      expect(forgot, 'screens that forgot their pairing').toBe(0);
      expect(sentOff, 'why phones were sent off').toEqual([]);
    },
  };
}

test('40 phones and 10 screens show LIVE through every fault, and again when all come back in the same second', async () => {
  test.setTimeout(20 * 60_000);
  const c = await crowd();
  await c.everyone('the first picture', 20);
  for (const [name, faults, seconds, within] of FAULTS) {
    c.faults(faults);
    await c.goOn(seconds);
    await c.everyone(name, within);
    // The router starts again, and all come at once over the same Wi-Fi.
    for (const w of c.wifis) w.cut();
    c.slide(1);
    await c.everyone(`${name}, every connection cut`, 60);
    c.faults({});
    c.slide(2);
    await c.everyone(`${name}, over`, 60);
  }
  await c.end();
});

test('40 phones and 10 screens show LIVE again after breaks in which nobody is told anything', async () => {
  test.setTimeout((BREAKS.reduce((a, b) => a + b + 100, 0) + 60) * 1000);
  const c = await crowd();
  await c.everyone('the first picture', 20);
  const memory: number[] = [];
  for (const [i, seconds] of BREAKS.entries()) {
    for (const w of c.wifis) w.goAway();
    c.slide(10 * i + 3);
    await pause(seconds * 1000);
    memory.push(Math.round(process.memoryUsage().rss / 1e6));
    c.slide(10 * i + 4);
    for (const w of c.wifis) w.comeBack();
    await c.everyone(`a break of ${seconds} s`, 20);
  }
  console.log(`CROWD memory at the end of each break: ${memory.join(', ')} MB`);
  await c.end();
});

test('a phone’s Next over a bad Wi-Fi moves one slide or none, and says which; 30 at once move one', async () => {
  test.setTimeout(8 * 60_000);
  const c = await crowd();
  await c.everyone('the first picture', 20);
  c.faults({ lossPct: 20, delayMs: 20 });
  const remotes = c.phones.filter((_, i) => i % 4 !== 3);
  const now = () => c.engine.current.live.slideIndex ?? 0;
  c.slide(100);
  const said = { done: 0, nothing: 0, noAnswer: 0 };
  for (let i = 0; i < 40; i++) {
    const phone = remotes[Math.floor(c.roll() * remotes.length)];
    const before = now();
    const answer = await phone?.press('/api/v1/trigger/next');
    if (!answer) continue;
    said[answer.changed ? 'done' : answer.status === 0 ? 'noAnswer' : 'nothing'] += 1;
    if (answer.status !== 0)
      expect(now() - before, 'slides moved by one Next, as the phone was told').toBe(answer.changed ? 1 : 0);
  }
  await c.everyone('after 40 presses', 60);
  const before = now();
  const answers = await Promise.all(remotes.map((p) => p.press('/api/v1/trigger/next')));
  console.log(`CROWD Next over 20 in 100 lost: ${JSON.stringify(said)}; 30 at once moved ${now() - before}`);
  expect(now() - before, 'slides moved by 30 phones pressing Next together').toBe(1);
  expect(answers.filter((a) => a.changed).length, 'phones told that theirs was done').toBe(1);
  await c.end();
});
