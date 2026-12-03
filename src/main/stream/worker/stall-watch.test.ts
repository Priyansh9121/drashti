import { readFileSync } from 'node:fs';
import type * as Os from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Progress } from './progress';
import {
  endWord,
  type HostSample,
  LAG_SAMPLES,
  LINE_MAX,
  LINES_PER_WINDOW,
  REPEAT_MS,
  REPORTS,
  safeLine,
  SLOW_TRY_MS,
  STALL_AFTER_MS,
  StallWatch,
  type WatchedEncoder,
  type WatchedPlace,
  WINDOW_MS,
} from './stall-watch';

/*
 * The stream's stall watch on its own (./stall-watch.ts): what it says is its own words and numbers, never a key,
 * an address, a host's user or a user name; how much it says is bounded; and which cause a stall looks like. Every
 * made-up value is put together from words when the test runs, so nothing here looks like a key to the secret scan
 * (an address's last part of 16 characters or more always holds "placeholder" or "made-up").
 */

/** While on, this computer has no home folder and no user to be had: Node throws for both. */
const nobody = vi.hoisted(() => ({ on: false }));
vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof Os>();
  const none = () => {
    if (nobody.on) throw new Error('placeholder: none to be had');
  };
  const homedir = () => {
    none();
    return actual.homedir();
  };
  const userInfo = () => {
    none();
    return actual.userInfo();
  };
  return { ...actual, homedir, userInfo, default: { ...actual, homedir, userInfo } };
});

const words = (...w: string[]) => w.join('-');
/** A "+" between its words, so its address form (encodeURIComponent) is another string to hide. */
const KEY = [words('made', 'up', 'stream'), words('key', 'placeholder')].join('+');
const USER = words('made', 'up', 'operator');
const HOME = ['', 'Users', USER].join('/');
const PASSWORD = words('placeholder', 'password');
const HOST = ['ingest', 'example', 'test'].join('.');
const WHO = { home: HOME, user: USER };
/** What must never be on a line. */
const SECRETS = [KEY, encodeURIComponent(KEY), USER, PASSWORD, HOST, '://'];
/** Every shape of address a key or a user can come in. */
const ADDRESSES = [
  `rtmp://${HOST}/live2/${KEY}`,
  `rtmps://${HOST}:443/live2/${KEY}`,
  `rtmps://${USER}:${PASSWORD}@${HOST}/live2/${KEY}`,
  `rtmp://${USER}@${HOST}/app/${encodeURIComponent(KEY)}?token=${KEY}`,
  `srt://${HOST}:9000?streamid=${KEY}`,
];

const calm: HostSample = { load1: 1.5, cores: 8, freeMemoryPct: 40 };
const progress = (o: Partial<Progress> = {}): Progress => ({
  frame: null,
  fps: null,
  bitrateKbps: null,
  speed: null,
  dropFrames: 0,
  dupFrames: 0,
  totalSize: null,
  outTimeMs: null,
  ...o,
});

/** A watch on a made-up clock, its lines kept. */
function watched(host: () => HostSample = () => calm) {
  const clock = { now: 1_000_000 };
  const lines: { level: string; line: string }[] = [];
  const watch = new StallWatch({
    say: (level, line) => {
      lines.push({ level, line });
    },
    keys: () => [KEY],
    now: () => clock.now,
    host,
    who: WHO,
  });
  const encoder: WatchedEncoder = { running: true, queued: 0, dropped: 0 };
  /** Ticks, a second apart (or `late` ms later), for `seconds`; each tick the encoder gives what `each` says. */
  const run = (seconds: number, places: () => WatchedPlace[], each?: (second: number) => void, late = 0) => {
    for (let s = 0; s < seconds; s++) {
      clock.now += 1000 + late;
      each?.(s);
      watch.tick(places(), encoder);
    }
  };
  return { clock, lines, watch, encoder, run, said: () => lines.map((l) => l.line) };
}

/** A healthy encoder: progress every second, a keyframe cluster every 2 s and another cluster between. */
function healthy(watch: StallWatch, clock: { now: number }) {
  return (second: number) => {
    watch.encoderProgress(progress({ frame: second * 30, fps: 30, speed: 1 }));
    watch.encoderCluster(second % 2 === 0, clock.now);
  };
}

describe('what the stall watch says never holds a key, an address, a host’s user or a user name', () => {
  it('safeLine takes out every address whole, anything with an @, each key in both forms, the home folder and the user’s name', () => {
    for (const address of ADDRESSES) {
      const line = `Stall watch: place 1 ${address} ${KEY} ${encodeURIComponent(KEY)} ${USER}@${HOST} ${HOME}/Movies (${USER})`;
      const out = safeLine(line, [KEY], WHO);
      for (const secret of SECRETS)
        expect(out, `${secret} in what was said of one address`).not.toContain(secret);
      expect(out).toContain('[address]');
      expect(out).toContain('~/Movies');
      expect(out).toContain('([user])');
    }
  });

  it('safeLine with no home folder or user to be had still takes out an address with its user:password@, an @ token and a key in both forms', () => {
    const address = `rtmps://${USER}:${PASSWORD}@${HOST}/live2/${KEY}`;
    const token = [words('made', 'up', 'token'), HOST].join('@');
    const line = `Stall watch: place 1 ${address} ${token} ${KEY} ${encodeURIComponent(KEY)} stage=dial.`;
    const out = safeLine(line, [KEY], { home: '', user: null });
    for (const secret of [...SECRETS, '@'])
      expect(out, `${secret} in what was said with no home or user`).not.toContain(secret);
    expect(out).toBe('Stall watch: place 1 [address] [hidden] [stream key] [stream key] stage=dial.');
  });

  it('safeLine takes out a user’s name with letters beyond A–Z, and leaves the watch’s own words', () => {
    const user = ['Jos', 'é'].join('');
    const out = safeLine(`Stall watch: place 2 stage=dial looks=net ${user}.`, [], { home: HOME, user });
    expect(out).toBe('Stall watch: place 2 stage=dial looks=net [user].');
  });

  it('says how an FFmpeg ended in its own words only: an exit code, a signal or an error code, else "?"', () => {
    expect(endWord(1)).toBe('exit1');
    expect(endWord(-2)).toBe('exit-2');
    expect(endWord('SIGKILL')).toBe('sigkill');
    expect(endWord('ENOENT')).toBe('enoent');
    expect(endWord(null)).toBe('gone');
    for (const odd of [KEY, USER, HOME, 1.5, ...ADDRESSES]) expect(endWord(odd)).toBe('?');
  });

  it('every kind of line it says, even for an FFmpeg that ends with a key or an address, holds none of them', () => {
    const { clock, watch, run, said } = watched();
    const [one, two, three, four] = [{}, {}, {}, {}];
    const [first, second, third, fourth] = [{}, {}, {}, {}];
    const places: WatchedPlace[] = [
      { key: one, place: 1, child: first, retryAt: null, queued: 0 },
      { key: two, place: 2, child: second, retryAt: null, queued: 2048 },
      { key: three, place: 3, child: third, retryAt: null, queued: 0 },
    ];
    watch.encoderStarted();
    for (const [key, child, n] of [
      [one, first, 1],
      [two, second, 2],
      [three, third, 3],
    ] as const)
      watch.tryStarted(key, child, n, 1);
    watch.tryProgress(one, first, progress({ totalSize: 100 }));
    watch.tryKeyframe(two, second);
    // On air, a stall while on air, and one not on air; then the encoder goes quiet: its own stall.
    run(20, () => places, healthy(watch, clock));
    run(10, () => places);
    // The first place ends after being on air, given a key as its "code"; the third after 30 s, given an address.
    watch.tryEnded(one, first, KEY);
    watch.tryEnded(three, third, ADDRESSES[2] ?? '');
    // A retry that comes late, and an FFmpeg that ended with no retry planned.
    const late = clock.now + 1000;
    run(10, () => [
      { key: one, place: 1, child: null, retryAt: late, queued: 0 },
      { key: three, place: 3, child: null, retryAt: null, queued: 0 },
    ]);
    // A fourth place, refused fast: says nothing.
    watch.tryStarted(four, fourth, 4, 1);
    clock.now += 500;
    watch.tryEnded(four, fourth, 1);
    const lines = said();
    for (const kind of [
      'not on air',
      'on air, but nothing more sent',
      'the encoder gave no cluster',
      'after going on air',
      'never on air',
      'its retry is',
      'no retry is planned',
    ])
      expect(
        lines.some((l) => l.includes(kind)),
        `a line that says "${kind}"`,
      ).toBe(true);
    for (const line of lines) {
      for (const secret of SECRETS) expect(line, line).not.toContain(secret);
      expect(line).toMatch(/^Stall watch: /u);
    }
    expect(lines.filter((l) => l.includes('place 4'))).toEqual([]);
  });
});

describe('how much the stall watch says', () => {
  it('says each line in at most LINE_MAX characters, whatever the numbers', () => {
    const huge: HostSample = { load1: Number.MAX_VALUE, cores: 1e300, freeMemoryPct: Number.NaN };
    const { clock, watch, encoder, run, said } = watched(() => huge);
    encoder.queued = 1e300;
    encoder.dropped = Number.POSITIVE_INFINITY;
    const places: WatchedPlace[] = [];
    watch.encoderStarted();
    watch.encoderProgress(progress({ frame: 1e300, fps: -1e300, speed: Number.NaN }));
    for (let n = 1; n <= 3; n++) {
      const key = {};
      const child = {};
      watch.tryStarted(key, child, n * 1e15, 1e300);
      watch.tryProgress(key, child, progress({ speed: 1e300 }));
      places.push({ key, place: n * 1e15, child, retryAt: null, queued: 1e300 });
    }
    run(STALL_AFTER_MS / 1000 + 1, () => places, undefined, 1e12);
    clock.now += 1e15;
    watch.tick(places, encoder);
    const lines = said();
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(LINE_MAX);
      // Whole: the cut never took the computer's part, at the end (the evidence for C).
      expect(line).toMatch(/ \| computer late-max=\S+ load=\S+ cores=-?\d+ free-memory=-?\d+%$/u);
    }
  });

  it('cuts a longer line at LINE_MAX, ending it "…", after taking out what must not be said (no half key left)', () => {
    const filler = 'x'.repeat(LINE_MAX - 30);
    const out = safeLine(`Stall watch: ${filler} ${KEY} ${encodeURIComponent(KEY)} ${HOME}`, [KEY], WHO);
    expect(out.length).toBeLessThanOrEqual(LINE_MAX);
    expect(out.endsWith('…')).toBe(true);
    expect(out.startsWith(`Stall watch: ${filler} [`)).toBe(true);
    for (const part of [KEY.slice(0, 4), USER, HOME]) expect(out).not.toContain(part);
  });

  it('says at most LINES_PER_WINDOW lines in WINDOW_MS, however many places stall; the next line says how many it held back', () => {
    const { clock, watch, encoder, run, said } = watched();
    encoder.running = false;
    const many = 200;
    const places: WatchedPlace[] = Array.from({ length: many }, (_, i) => {
      const key = {};
      const child = {};
      watch.tryStarted(key, child, i + 1, 1);
      return { key, place: i + 1, child, retryAt: null, queued: 0 };
    });
    // REPORTS each: 600 stalls said in the first minute, if nothing held them back.
    run(60, () => places);
    expect(said()).toHaveLength(LINES_PER_WINDOW);
    const held = many * REPORTS - LINES_PER_WINDOW;
    // Until the window has passed, nothing more.
    const late = {};
    const lateChild = {};
    watch.tryStarted(late, lateChild, 999, 1);
    clock.now += WINDOW_MS - 61_000 - 1;
    watch.tick([{ key: late, place: 999, child: lateChild, retryAt: null, queued: 0 }], encoder);
    expect(said()).toHaveLength(LINES_PER_WINDOW);
    // Then room again, and the line says what it held back (the one just above too).
    clock.now += 60_000;
    watch.tick([{ key: late, place: 999, child: lateChild, retryAt: null, queued: 0 }], encoder);
    const last = said().at(-1) ?? '';
    expect(said()).toHaveLength(LINES_PER_WINDOW + 1);
    expect(last).toMatch(
      new RegExp(`^Stall watch \\(${String(held + 1)} held back before this\\): place 999 `, 'u'),
    );
  });

  it('says one stall at most REPORTS times, REPEAT_MS apart, however long it lasts', () => {
    const { watch, run, lines } = watched();
    const key = {};
    const child = {};
    const at: number[] = [];
    watch.tryStarted(key, child, 1, 1);
    run(
      600,
      () => [{ key, place: 1, child, retryAt: null, queued: 0 }],
      (second) => {
        if (lines.length > at.length) at.push(second);
      },
    );
    expect(lines).toHaveLength(REPORTS);
    expect(lines.every((l) => l.level === 'warn')).toBe(true);
    // Said at 15 s, 30 s and 45 s (each seen at the tick after it, which counts from 1 s).
    expect(at.map((s) => s * 1000)).toEqual([
      STALL_AFTER_MS,
      STALL_AFTER_MS + REPEAT_MS,
      STALL_AFTER_MS + 2 * REPEAT_MS,
    ]);
  });

  it('says a try on air that stalls again anew only once it has sent steadily for REPEAT_MS: a stutter stays one stall', () => {
    const { clock, watch, run, said } = watched();
    const key = {};
    const child = {};
    const places = () => [{ key, place: 1, child, retryAt: null, queued: 0 }];
    let size = 1000;
    const send = () => {
      size += 1000;
      watch.tryProgress(key, child, progress({ totalSize: size }));
    };
    watch.encoderStarted();
    watch.tryStarted(key, child, 1, 1);
    watch.tryProgress(key, child, progress({ totalSize: size }));
    // On air, then nothing more: said at 5 s, 20 s and 35 s.
    run(36, places, healthy(watch, clock));
    expect(said()).toHaveLength(REPORTS);
    // It sends once at 36 s, then nothing again: the same stall, not said again.
    send();
    run(24, places, healthy(watch, clock));
    expect(said()).toHaveLength(REPORTS);
    // It sends every second for REPEAT_MS (61–76 s), then nothing: a new stall, said 5 s later.
    run(16, places, (s) => {
      healthy(watch, clock)(s);
      send();
    });
    run(5, places, healthy(watch, clock));
    expect(said()).toHaveLength(REPORTS + 1);
    expect(said()[REPORTS]).toMatch(
      /^Stall watch: place 1 try 1: on air, but nothing more sent for 5000ms; /u,
    );
  });

  describe('a stutter all hour keeps the hour’s lines for other stalls: a place that stalls at 50 minutes is still said', () => {
    /** 50 minutes of ticks with `each` and `others`, then a ninth place that never gets on air: the lines said. */
    const hour = (
      w: ReturnType<typeof watched>,
      each: (second: number) => void,
      others: WatchedPlace[] = [],
    ) => {
      w.run(50 * 60, () => others, each);
      const key = {};
      const child = {};
      w.watch.tryStarted(key, child, 9, 1);
      w.run(20, () => [...others, { key, place: 9, child, retryAt: null, queued: 0 }], each);
      const lines = w.said();
      expect(
        lines.filter((l) => l.startsWith('Stall watch: place 9 try 1: not on air 15.0 s ')),
      ).toHaveLength(1);
      expect(lines.filter((l) => l.includes('held back'))).toEqual([]);
      return lines;
    };

    it('an encoder that gives one cluster after each 5 s of quiet: one stall, said REPORTS times', () => {
      const w = watched();
      w.watch.encoderStarted();
      const lines = hour(w, (s) => {
        w.watch.encoderProgress(progress({ frame: s * 30, fps: 30, speed: 1 }));
        if (s % 6 === 0) w.watch.encoderCluster(true, w.clock.now);
      });
      expect(lines.filter((l) => l.startsWith('Stall watch: the encoder gave no cluster'))).toHaveLength(
        REPORTS,
      );
    });

    it('an encoder that starts again every 9 s and never gives a cluster: one stall, said REPORTS times', () => {
      const w = watched();
      w.watch.encoderStarted();
      const lines = hour(w, (s) => {
        if (s % 9 === 8) {
          w.watch.encoderEnded(1);
          w.watch.encoderStarted();
        }
      });
      expect(lines.filter((l) => l.startsWith('Stall watch: the encoder gave no cluster'))).toHaveLength(
        REPORTS,
      );
    });

    it('a place on air that sends a little after each 5 s of quiet: one stall, said REPORTS times', () => {
      const w = watched();
      const key = {};
      const child = {};
      let size = 1000;
      w.watch.encoderStarted();
      w.watch.tryStarted(key, child, 1, 1);
      w.watch.tryProgress(key, child, progress({ totalSize: size }));
      const lines = hour(
        w,
        (s) => {
          healthy(w.watch, w.clock)(s);
          if (s % 6 === 0) {
            size += 1000;
            w.watch.tryProgress(key, child, progress({ totalSize: size }));
          }
        },
        [{ key, place: 1, child, retryAt: null, queued: 0 }],
      );
      expect(
        lines.filter((l) => l.startsWith('Stall watch: place 1 try 1: on air, but nothing more sent')),
      ).toHaveLength(REPORTS);
    });
  });

  it('remembers a late tick for the last LAG_SAMPLES ticks, and not one more', () => {
    const { watch, run, said } = watched();
    const [a, b] = [{}, {}];
    const places = (...keys: object[]): WatchedPlace[] =>
      keys.map((key, i) => ({ key, place: i + 1, child: key, retryAt: null, queued: 0 }));
    watch.tryStarted(a, a, 1, 1);
    watch.tryStarted(b, b, 2, 1);
    // The first tick has none before it to be late after; the second comes 1.5 s late; then LAG_SAMPLES - 1 on time.
    run(1, () => places(a, b));
    run(1, () => places(a, b), undefined, 1500);
    run(LAG_SAMPLES - 1, () => places(a, b));
    // The late one is still the oldest kept: C.
    watch.tryEnded(a, a, 1);
    expect(said().at(-1)).toMatch(
      /^Stall watch: place 1 try 1 ended \(exit1\) .* never on air; stage=keyframe looks=C /u,
    );
    // One tick more and it is forgotten: B.
    run(1, () => places(b));
    watch.tryEnded(b, b, 1);
    expect(said().at(-1)).toMatch(
      /^Stall watch: place 2 try 1 ended \(exit1\) .* never on air; stage=keyframe looks=B /u,
    );
  });

  it('is made, and says its lines, on a computer with no home folder and no user to be had', () => {
    nobody.on = true;
    try {
      const lines: string[] = [];
      const clock = { now: 1_000_000 };
      const watch = new StallWatch({
        say: (_level, line) => {
          lines.push(line);
        },
        keys: () => [KEY],
        now: () => clock.now,
        host: () => calm,
      });
      const key = {};
      watch.tryStarted(key, key, 1, 1);
      clock.now += SLOW_TRY_MS;
      watch.tryEnded(key, key, 1);
      expect(lines).toEqual([
        expect.stringMatching(
          /^Stall watch: place 1 try 1 ended \(exit1\) 8\.0 s after its FFmpeg started, never on air; /u,
        ),
      ]);
    } finally {
      nobody.on = false;
    }
  });

  it('writes no file and starts no timer of its own: its lines go the stream log’s way, which drashti.log bounds', () => {
    const source = readFileSync(join(process.cwd(), 'src/main/stream/worker/stall-watch.ts'), 'utf8');
    for (const own of [
      'node:fs',
      'createWriteStream',
      'appendFile',
      'writeFile',
      'setTimeout',
      'setInterval',
    ])
      expect(source, own).not.toContain(own);
  });
});

describe('what a stall looks like', () => {
  const one = () => {
    const w = watched();
    const key = {};
    const child = {};
    w.watch.encoderStarted();
    w.watch.tryStarted(key, child, 1, 1);
    return { ...w, key, child, places: () => [{ key, place: 1, child, retryAt: null, queued: 0 }] };
  };

  it('B: the try waits for a keyframe, and the encoder gives clusters but none that starts a picture', () => {
    const { watch, run, places, said } = one();
    run(STALL_AFTER_MS / 1000, places, (s) => {
      watch.encoderProgress(progress({ frame: s * 30, speed: 1 }));
      watch.encoderCluster(false, s * 1000);
    });
    expect(said()).toHaveLength(1);
    expect(said()[0]).toMatch(
      /^Stall watch: place 1 try 1: not on air 15\.0 s after its FFmpeg started; stage=keyframe looks=B \| try spawned=no keyframe=- /u,
    );
  });

  it('B: the encoder gives nothing at all', () => {
    const { run, places, said } = one();
    run(STALL_AFTER_MS / 1000, places);
    expect(
      said().filter((l) => l.startsWith('Stall watch: the encoder gave no cluster for 5000ms; looks=B')),
    ).toHaveLength(1);
    expect(said().at(-1)).toMatch(/stage=keyframe looks=B /u);
  });

  it('C: this worker’s tick comes late, or the encoder’s progress seconds apart, or the load is twice the cores', () => {
    const late = one();
    late.run(STALL_AFTER_MS / 1000, late.places, healthy(late.watch, late.clock), 1200);
    expect(late.said().at(-1)).toMatch(/looks=C .* late-max=1200ms /u);

    const gaps = one();
    gaps.run(STALL_AFTER_MS / 1000, gaps.places, (s) => {
      if (s % 4 === 0) gaps.watch.encoderProgress(progress({ frame: s * 30 }));
      gaps.watch.encoderCluster(s % 2 === 0, s * 1000);
    });
    expect(gaps.said().at(-1)).toMatch(/looks=C .* progress-gap-max=4000ms /u);

    const busy = watched(() => ({ load1: 16.4, cores: 8, freeMemoryPct: 20 }));
    const key = {};
    busy.watch.encoderStarted();
    busy.watch.tryStarted(key, key, 1, 1);
    busy.run(
      STALL_AFTER_MS / 1000,
      () => [{ key, place: 1, child: key, retryAt: null, queued: 0 }],
      healthy(busy.watch, busy.clock),
    );
    expect(busy.said().at(-1)).toMatch(/looks=C .* load=16\.4 cores=8 /u);
  });

  it('net: the try has its keyframe, the encoder keeps giving them and the computer keeps time, but its FFmpeg opens nothing', () => {
    const { watch, clock, key, child, run, places, said } = one();
    clock.now += 2000;
    watch.tryKeyframe(key, child);
    run(STALL_AFTER_MS / 1000, places, healthy(watch, clock));
    expect(said()).toHaveLength(1);
    expect(said()[0]).toMatch(
      /stage=dial looks=net \| try spawned=no keyframe=2000ms first-progress=- progress=0 /u,
    );
  });

  it('says nothing of a try that gets on air and keeps sending, or of one refused at once', () => {
    const { watch, clock, key, child, run, places, said } = one();
    watch.trySpawned(key, child);
    watch.tryKeyframe(key, child);
    run(600, places, (s) => {
      healthy(watch, clock)(s);
      watch.tryProgress(key, child, progress({ totalSize: (s + 1) * 1000, speed: 1 }));
    });
    const refused = {};
    watch.tryStarted(refused, refused, 2, 1);
    clock.now += 2000;
    watch.tryEnded(refused, refused, 1);
    expect(said()).toEqual([]);
  });

  it('a try that ends slowly says how, its stage and its times; one cut while on air, how long it was on', () => {
    const { watch, clock, key, child, run, places, said, lines } = one();
    watch.trySpawned(key, child);
    clock.now += 300;
    watch.tryKeyframe(key, child);
    run(9, places, healthy(watch, clock));
    watch.tryEnded(key, child, 'SIGKILL');
    expect(said().at(-1)).toMatch(
      /^Stall watch: place 1 try 1 ended \(sigkill\) 9\.3 s after its FFmpeg started, never on air; stage=dial looks=net \| try spawned=0ms keyframe=300ms /u,
    );
    const again = {};
    watch.tryStarted(key, again, 1, 2);
    watch.tryProgress(key, again, progress({ totalSize: 500 }));
    run(40, () => [{ key, place: 1, child: again, retryAt: null, queued: 0 }], healthy(watch, clock));
    watch.tryEnded(key, again, 1);
    expect(said().at(-1)).toMatch(
      /^Stall watch: place 1 try 2 ended \(exit1\) 40\.0 s after going on air; nothing more sent for 40000ms; looks=net /u,
    );
    expect(lines.at(-1)?.level).toBe('info');
  });
});
