import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import type { monitorEventLoopDelay } from 'node:perf_hooks';
import { extname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { ImportReport } from '../../../src/shared/library/import';
import { makeTestDeck, placeholderDeckMedia, TRIAL_SLIDES } from '../../../src/main/import/testing/make-deck';
import { makeTestDocx } from '../../../src/main/import/testing/make-docx';
import { makeTestKey } from '../../../src/main/import/testing/make-key';
import { makeTestPdf } from '../../../src/main/import/testing/make-pdf';
import { makeZip } from '../../../src/main/import/testing/zip-writer';
import { testFfmpeg } from '../../../src/main/testing/processes/ffmpeg-here';
import type { PageGlobals } from '../helpers/helpers';
import {
  dropFiles,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slidesOf,
} from '../helpers/helpers';
import {
  faultsOf,
  type Recording,
  recordNeverBlank,
  said,
  screenOf,
  summaryLines,
} from '../helpers/seeing/never-blank';
import { pointAtNotices } from '../helpers/seeing/notices';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * alpha.31: the USB stick from somebody's cousin, brought in while a kirtan is up in the hall. Files of every kind cut
 * short, with bytes flipped, under another kind's name, badly named, enormous, or gone because the stick was pulled
 * out. The hall's picture is watched frame by frame through it all; the window answers; every file ends as the right
 * thing or in words with what to do, inside a time limit; and nothing is left in the temporary or the media folder.
 * The unit side (every kind cut at each tenth, the archives made to do harm) is import/files/hostile-files.test.ts.
 *   A31_SEED=1   which bytes are flipped, and where files are cut
 */
const SEED = Number(process.env['A31_SEED'] ?? '1');
const FFMPEG = testFfmpeg();
/** The words of the system and of a file's reader, which tell a volunteer nothing. */
const JARGON =
  /\bE(?:NOENT|IO|ACCES|PERM|LOOP|EXIST|ISDIR|NOTDIR|NAMETOOLONG|INVAL|NOSPC|BADF|NXIO)\b|ERR_|Error:|undefined|\bnull\b|out of range|call stack|at character|\/T\/|drashti-(?:bundle|pictures)/u;
const ADVICE = /again|copy |choose |save |import |make sure|left closed|was skipped|was left out/iu;

/** A small generator of its own (mulberry32), so a run can be done again exactly. */
function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ff = (...args: string[]) =>
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'pipe' });

/** A black one-bit PNG of any size: a few kilobytes that open to gigabytes. */
function hugePng(width: number, height: number): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 1;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc((Math.ceil(width / 8) + 1) * height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** One whole file of each kind, by name. */
function wholeFiles(at: string): Map<string, Buffer> {
  const pic = ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=1', '-frames:v', '1'];
  const clip = ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2'];
  const tone = ['-f', 'lavfi', '-i', 'sine=440:d=2'];
  const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
  const make: [string, string[]][] = [
    ['picture.png', pic],
    ['picture.jpg', pic],
    ['picture.webp', pic],
    ['picture.tiff', pic],
    ['picture.bmp', pic],
    ['moving.gif', ['-f', 'lavfi', '-i', 'testsrc2=s=160x90:d=1:r=5']],
    ['deep.png', [...pic, '-pix_fmt', 'rgb48be']],
    ['clip.mp4', [...clip, ...tone, ...h264, '-c:a', 'aac', '-movflags', '+faststart']],
    ['clip.mov', [...clip, ...tone, ...h264, '-c:a', 'aac']],
    ['clip.webm', [...clip, ...tone, '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus']],
    ['silent.mp4', [...clip, ...h264]],
    ['soundonly.mp4', [...tone, '-c:a', 'aac']],
    ['clip.avi', [...clip, ...tone, '-c:v', 'mpeg4', '-c:a', 'libmp3lame']],
    ['tune.mp3', [...tone, '-c:a', 'libmp3lame']],
    ['tune.wav', tone],
  ];
  const out = new Map<string, Buffer>();
  for (const [name, args] of make) {
    ff(...args, join(at, name));
    out.set(name, readFileSync(join(at, name)));
  }
  // A clip whose picture changes its size part-way: two transport streams, one after the other.
  for (const [name, size] of [
    ['a.ts', '320x180'],
    ['b.ts', '640x360'],
  ])
    ff('-f', 'lavfi', '-i', `testsrc2=s=${size ?? ''}:r=25:d=1`, ...h264, join(at, name ?? ''));
  out.set('changes.ts', Buffer.concat([readFileSync(join(at, 'a.ts')), readFileSync(join(at, 'b.ts'))]));
  if (process.platform === 'darwin') {
    execFileSync(
      'sips',
      [
        '--matchTo',
        '/System/Library/ColorSync/Profiles/Generic CMYK Profile.icc',
        join(at, 'picture.jpg'),
        '--out',
        join(at, 'cmyk.jpg'),
      ],
      { stdio: 'pipe' },
    );
    out.set('cmyk.jpg', readFileSync(join(at, 'cmyk.jpg')));
  }
  const page = { width: 960, height: 540, color: [20, 40, 80] as [number, number, number] };
  out.set(
    'pages.pdf',
    makeTestPdf([
      { ...page, text: 'Placeholder one' },
      { ...page, text: 'Placeholder two' },
    ]),
  );
  out.set('talk.pptx', makeTestDeck(TRIAL_SLIDES, placeholderDeckMedia()));
  out.set('talk.key', makeTestKey({ slides: [{ notes: 'Placeholder' }, { shapes: 2 }] }));
  out.set('song.txt', Buffer.from('[Verse 1]\nPlaceholder line\nનમૂના\n\n[Chorus]\nPlaceholder chorus\n'));
  out.set('song.docx', makeTestDocx(['Placeholder line', '', 'નમૂના']));
  out.set(
    'songs.probundle',
    makeZip([
      { name: 'inside.txt', data: '[Verse 1]\nPlaceholder inside\n', deflate: true },
      { name: 'picture.png', data: out.get('picture.png') ?? '' },
    ]),
  );
  return out;
}

const dir = mkdtempSync(join(tmpdir(), 'drashti-hard-files-'));
const whole = new Map<string, Buffer>();
test.beforeAll(() => {
  mkdirSync(join(dir, 'whole'));
  for (const [name, bytes] of wholeFiles(join(dir, 'whole'))) whole.set(name, bytes);
});
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

interface Show {
  app: ElectronApplication;
  win: Page;
  hall: Page;
  userData: string;
  /** This Drashti's own temporary folder: what is left in it was left by it. */
  temp: string;
  rec: Recording;
  /** What a page or Main said was wrong. */
  wrong: string[];
}

/** A Drashti with a kirtan up in the hall, its picture being watched. */
async function withShow(name: string, use: (show: Show) => Promise<void>): Promise<void> {
  const temp = join(dir, `temp-${name}`);
  mkdirSync(temp);
  const { app, userData } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
    TMPDIR: temp,
  });
  try {
    const wrong: string[] = [];
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    await expect(hall.getByText('Placeholder first verse')).toBeVisible();
    for (const [page, who] of [
      [win, 'the window'],
      [hall, 'the hall'],
    ] as const) {
      page.on('pageerror', (e) => wrong.push(`${who} threw: ${e.message.slice(0, 200)}`));
      page.on('crash', () => wrong.push(`${who} crashed`));
    }
    app.process().stderr?.on('data', (d: Buffer) => {
      if (/uncaught|unhandled/iu.test(d.toString())) wrong.push(`Main: ${d.toString().slice(0, 200)}`);
    });
    const next = win.getByTestId('show-next');
    const place = await next.boundingBox();
    const rec = await recordNeverBlank(app, [{ name: 'hall', page: hall }]);
    await use({ app, win, hall, userData, temp, rec, wrong });

    // Through it all: the hall kept its picture, and Next still moves it.
    await expect(hall.getByText('Placeholder first verse')).toBeVisible();
    const report = await rec.stop();
    const watched = screenOf(report, 'hall');
    const faults = faultsOf(watched);
    console.log(`${name}: ${summaryLines(report).join(' | ').slice(0, 600)}`);
    expect(
      said(report, [...faults.black, ...faults.blank, ...faults.transient]),
      'the hall went blank',
    ).toEqual([]);
    expect(report.gpuPid.after, 'the GPU process went away').toBe(report.gpuPid.before);
    const pressed = Date.now();
    expect(await next.boundingBox(), 'Next moved').toEqual(place);
    await next.click();
    await expect(hall.getByText('Placeholder first verse')).toBeHidden({ timeout: 5000 });
    console.log(`${name}: Next moved the hall in ${String(Date.now() - pressed)} ms`);
    expect(wrong, 'something threw or crashed').toEqual([]);
    // Drashti's own work folders have gone, and no half copy is in the media folder.
    const left = readdirSync(temp).filter(
      (n) => n.startsWith('drashti-') && !/^drashti-(?:e2e|show)-/u.test(n),
    );
    expect(left, 'left in the temporary folder').toEqual([]);
    const media = join(userData, 'Media');
    expect(
      existsSync(media) ? readdirSync(media).filter((n) => n.startsWith('.importing')) : [],
      'left in the media folder',
    ).toEqual([]);
  } finally {
    await app.close();
  }
}

type Told = typeof globalThis & { a31Import?: ImportReport | { failed: string } | null; a31Longest?: number };
type MainTold = typeof globalThis & { a31Delay?: ReturnType<typeof monitorEventLoopDelay> };

/** The longest time, in ms, the window and Main each stood still since `watchHolds`. */
async function holds({ app, win }: Show): Promise<{ window: number; main: number }> {
  return {
    window: Math.round(await win.evaluate(() => (globalThis as Told).a31Longest ?? 0)),
    main: Math.round((await app.evaluate(() => (globalThis as MainTold).a31Delay?.max ?? 0)) / 1e6),
  };
}

/**
 * Watches what holds the window or Main, told by themselves: this test's own waits, on a busy computer, are not
 * theirs. The first time, each is held for 300 ms on purpose: a watch that does not see that sees nothing.
 */
async function watchHolds(show: Show): Promise<void> {
  const { app, win } = show;
  const fromNow = async () => {
    await win.evaluate(() => {
      (globalThis as Told).a31Longest = 0;
    });
    await app.evaluate(() => {
      (globalThis as MainTold).a31Delay?.reset();
    });
    // It counts from its first tick after this: a hold before that would go unseen.
    await expect
      .poll(() => app.evaluate(() => (globalThis as MainTold).a31Delay?.count ?? 0), { intervals: [30] })
      .toBeGreaterThan(0);
  };
  if (await win.evaluate(() => (globalThis as Told).a31Longest === undefined)) {
    await win.evaluate(() => {
      const told = globalThis as Told;
      told.a31Longest = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) told.a31Longest = Math.max(told.a31Longest ?? 0, e.duration);
      }).observe({ type: 'longtask' });
    });
    await app.evaluate(() => {
      const delay = process.getBuiltinModule('node:perf_hooks').monitorEventLoopDelay({ resolution: 20 });
      delay.enable();
      (globalThis as MainTold).a31Delay = delay;
    });
    await fromNow();
    // In a task of the page's own, as the app's work is: what the test's own call does is no task to the watch.
    await win.evaluate(() => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        const until = performance.now() + 300;
        while (performance.now() < until);
        port1.close();
      };
      port2.postMessage(null);
    });
    await app.evaluate(() => {
      const until = Date.now() + 300;
      while (Date.now() < until);
    });
    for (const what of ['window', 'main'] as const)
      await expect
        .poll(async () => (await holds(show))[what], { message: `the watch does not see the ${what} held` })
        .toBeGreaterThan(200);
  }
  await fromNow();
}

/** Bring these in, the window answering all the while; the report. Longer than `limitMs` fails. */
async function bringIn(show: Show, paths: string[], limitMs: number, meanwhile?: () => Promise<void>) {
  const { win, rec } = show;
  rec.mark(`import ${String(paths.length)}`);
  await watchHolds(show);
  const began = Date.now();
  await win.evaluate((files) => {
    const told = globalThis as Told;
    told.a31Import = null;
    const { library } = (globalThis as PageGlobals).drashti;
    void library
      .importPaths(files)
      .then(async (r) => (r.ok ? await library.getImportReport(r.run.id) : { failed: r.message }))
      .then((r) => {
        told.a31Import = r ?? { failed: 'no report' };
      })
      .catch((e: unknown) => {
        told.a31Import = { failed: `threw: ${String(e)}` };
      });
  }, paths);
  await meanwhile?.();
  await expect
    .poll(() => win.evaluate(() => (globalThis as Told).a31Import !== null), {
      timeout: limitMs,
      intervals: [100],
      message: `still importing after ${String(limitMs / 1000)} s`,
    })
    .toBe(true);
  const report = await win.evaluate(() => (globalThis as Told).a31Import ?? { failed: 'none' });
  const held = await holds(show);
  console.log(`imported in ${String(Date.now() - began)} ms; longest hold, ms: ${JSON.stringify(held)}`);
  expect.soft(held.window, 'the window stood still').toBeLessThan(1000);
  expect.soft(held.main, 'Main stood still, and Next with it').toBeLessThan(1000);
  return report;
}

/** Every line plain, and every refusal with something to do; what came of each file, for the output. */
function judged(report: ImportReport | { failed: string }): string[] {
  if ('failed' in report) throw new Error(`the import ended without a report: ${report.failed}`);
  const bad: string[] = [];
  const seen = new Map<string, number>();
  for (const item of report.items) {
    const lines = [item.message, ...item.issues.map((i) => i.message)].filter((l) => l !== null);
    // Where a file was first imported from is said by its own address, which here is the tests' own folder.
    const text = [...new Set(lines)].join(' ').replaceAll(dir, '');
    const name = item.sourcePath.split('/').at(-1) ?? '';
    if (JARGON.test(text)) bad.push(`${name}: the system's own words: ${text}`);
    if (item.outcome === 'failed' && !ADVICE.test(text)) bad.push(`${name}: nothing to do: ${text}`);
    const key = `${item.outcome} ${extname(name)}: ${text.replaceAll(name, 'F').replace(/\d+/gu, '#')}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  console.log([...seen].map(([k, n]) => `  ${String(n)} x ${k.slice(0, 330)}`).join('\n'));
  return bad;
}

test(`a stick of every kind of file, whole, cut short and damaged (seed ${String(SEED)})`, async () => {
  test.setTimeout(20 * 60_000);
  const next = chance(SEED);
  const stick = join(dir, 'stick');
  for (const folder of ['whole', 'cut', 'flipped', 'misnamed', 'names'])
    mkdirSync(join(stick, folder), { recursive: true });
  for (const [name, bytes] of whole) {
    writeFileSync(join(stick, 'whole', name), bytes);
    const tenths = 1 + Math.floor(next() * 9);
    writeFileSync(
      join(stick, 'cut', `${String(tenths)}-${name}`),
      bytes.subarray(0, Math.floor((bytes.length * tenths) / 10)),
    );
    writeFileSync(join(stick, 'cut', `0-${name}`), '');
    const damaged = Buffer.from(bytes);
    for (let i = 0; i < 40; i++)
      damaged[Math.floor(next() * next() * damaged.length)] = Math.floor(next() * 256);
    writeFileSync(join(stick, 'flipped', name), damaged);
  }
  const kinds = [...whole.keys()];
  for (const name of kinds) {
    const other = extname(kinds[Math.floor(next() * kinds.length)] ?? '.png');
    copyFileSync(join(stick, 'whole', name), join(stick, 'misnamed', `was-${name}${other}`));
  }
  const png = whole.get('picture.png') ?? Buffer.alloc(0);
  const names = [
    `${'a'.repeat(250)}.txt`,
    'ભજન 🙏.txt',
    'line\nbreak.txt',
    '\u202Egnp.txt',
    'CON.txt',
    'NUL.txt',
    '....txt',
    ' .txt',
    '100% new & <b>bold.txt',
    '#1?.txt',
  ];
  names.forEach((name, i) => {
    writeFileSync(join(stick, 'names', name), `[Verse 1]\nPlaceholder name ${String(i)}\n`);
  });
  writeFileSync(join(stick, 'names', '🎉 #1? 100%.png'), png);
  symlinkSync(join(stick, 'names', 'me.png'), join(stick, 'names', 'me.png'));
  symlinkSync(stick, join(stick, 'names', 'round'));
  await withShow('stick', async (show) => {
    const { win, rec } = show;
    const report = await bringIn(show, [stick], 12 * 60_000);
    expect.soft(judged(report)).toEqual([]);

    // As a volunteer does it: forty damaged ones in one hand, dropped on the window.
    const hand = readdirSync(join(stick, 'cut'))
      .filter((name) => name.startsWith('0-'))
      .concat(readdirSync(join(stick, 'cut')).filter((name) => !name.startsWith('0-')))
      .slice(0, 40);
    rec.mark('forty dropped');
    await openLibrary(win);
    const lines = win.getByTestId('import-notice-stack');
    await dropFiles(
      win,
      win.getByTestId('library-drop'),
      hand.map((name) => join(stick, 'cut', name)),
    );
    await expect(lines.getByText(/more import notices/u)).toBeVisible({ timeout: 5 * 60_000 });
    await pointAtNotices(win);
    const words = await lines.innerText();
    expect(words).not.toMatch(JARGON);
    console.log(`the lines shown: ${words.replaceAll('\n', ' | ').slice(0, 900)}`);
    await lines.getByRole('button', { name: 'Dismiss all' }).click();
    await expect(lines).toHaveCount(0);
  });
});

test('giants: a picture of 30,000 x 30,000, one of 1 x 1, 20,000 slides of words, 2,000 of PowerPoint, one of 3,000 shapes', async () => {
  test.setTimeout(20 * 60_000);
  const at = join(dir, 'giants');
  mkdirSync(at);
  const put = (name: string, bytes: string | Buffer) => {
    writeFileSync(join(at, name), bytes);
    return join(at, name);
  };
  // One text box, and 3,000 of it on a slide.
  const [first] = TRIAL_SLIDES;
  if (!first) throw new Error('no slide');
  const one = first.shapes.slice(0, 1);
  const crowded = {
    ...first,
    effects: [],
    shapes: Array.from({ length: 3000 }, (_, i) => one.map((shape) => ({ ...shape, id: i + 2 }))).flat(),
  };
  const files = [
    put('huge.png', hugePng(30_000, 30_000)),
    put('phone.png', hugePng(12_000, 9_000)),
    put('dot.png', hugePng(1, 1)),
    put('strip.png', hugePng(20_000, 1)),
    put(
      'words.txt',
      Array.from({ length: 20_000 }, (_, i) => `[Verse ${String(i)}]\nPlaceholder line ${String(i)}\n`).join(
        '\n',
      ),
    ),
    put('shapes.pptx', makeTestDeck([crowded], placeholderDeckMedia())),
    put(
      'slides.pptx',
      makeTestDeck(
        Array.from({ length: 2000 }, (_, i) => ({ ...crowded, key: `s${String(i)}`, shapes: one })),
        placeholderDeckMedia(),
      ),
    ),
    put('deep.docx', makeTestDocx(Array.from({ length: 30_000 }, (_, i) => `Placeholder ${String(i)}`))),
  ];
  await withShow('giants', async (show) => {
    for (const file of files) {
      const report = await bringIn(show, [file], 5 * 60_000);
      expect.soft(judged(report), file).toEqual([]);
    }
    // A folder of 5,000 songs, stopped by its Cancel once some are in; then all of them.
    const many = join(at, 'many');
    mkdirSync(many);
    for (let i = 0; i < 5000; i++)
      writeFileSync(join(many, `Placeholder ${String(i)}.txt`), `[Verse 1]\nPlaceholder song ${String(i)}\n`);
    const { win } = show;
    const stopped = await bringIn(show, [many], 60_000, async () => {
      await win.evaluate(async () => {
        const { library } = (globalThis as PageGlobals).drashti;
        await new Promise<void>((resolve) => {
          const off = library.onImportProgress((p) => {
            if (p.phase !== 'importing' || p.done < 100) return;
            off();
            void library.cancelImport(p.runId).then(() => resolve());
          });
        });
      });
    });
    expect(stopped).toMatchObject({ status: 'cancelled' });
    const all = await bringIn(show, [many], 5 * 60_000);
    expect('items' in all ? all.items.filter((i) => i.outcome === 'failed') : all).toEqual([]);
    expect('items' in all ? all.items.length : 0).toBe(5000);
  });
});

/** A JPEG said to be turned (EXIF, 1 to 8), its pixels as they are. */
const turnedBy = (jpg: Buffer, way: number): Buffer => {
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000000000000000000', 'hex');
  exif[28] = way;
  return Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
};

test('photos turned eight ways by a phone, small and large, all stand upright in the hall', async () => {
  test.setTimeout(10 * 60_000);
  const at = join(dir, 'turned');
  mkdirSync(at);
  // Upright: red and green over blue and white. Each is stored turned the other way, so that its turn undoes it.
  const undo = [
    'null',
    'hflip',
    'hflip,vflip',
    'vflip',
    'transpose=0',
    'transpose=2',
    'transpose=3',
    'transpose=1',
  ];
  const files = [600, 2400].flatMap((width) =>
    undo.map((filter, i) => {
      const [w, h] = [String(width / 2), String((width * 3) / 4)];
      const quarter = (colour: string) => ['-f', 'lavfi', '-i', `color=${colour}:s=${w}x${h}`];
      const file = join(at, `Placeholder ${String(width)} way ${String(i + 1)}.jpg`);
      ff(
        ...['red', 'lime', 'blue', 'white'].flatMap(quarter),
        '-filter_complex',
        `[0][1]hstack[t];[2][3]hstack[b];[t][b]vstack,${filter}`,
        ...['-frames:v', '1', '-q:v', '2'],
        file,
      );
      writeFileSync(file, turnedBy(readFileSync(file), i + 1));
      return file;
    }),
  );
  await withShow('turned', async ({ win, hall }) => {
    const ids = await importAndGetIds(win, files);
    const made = await makeSlides(
      win,
      'Placeholder turned',
      ids.map((picture) => ({ picture })),
      { kind: 'cut', durationMs: 0 },
    );
    for (const [i, file] of files.entries()) {
      await goLive(win, made, i);
      // The colours just beside the picture's middle, however it is fitted: across, then down.
      await expect
        .poll(
          async () => {
            const shot = (await hall.screenshot()).toString('base64');
            return win.evaluate(async (data) => {
              const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
              const image = await createImageBitmap(new Blob([bytes]));
              const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
              if (!ctx) throw new Error('no 2d context');
              ctx.drawImage(image, 0, 0);
              const off = image.height / 20;
              return [
                [-1, -1],
                [1, -1],
                [-1, 1],
                [1, 1],
              ]
                .map(([x = 0, y = 0]) => {
                  const p = ctx.getImageData(
                    image.width / 2 + x * off,
                    image.height / 2 + y * off,
                    1,
                    1,
                  ).data;
                  return [...p.slice(0, 3)].map((c) => (c > 200 ? '1' : c < 55 ? '0' : '?')).join('');
                })
                .join(' ');
            }, shot);
          },
          { message: `${file.split('/').at(-1) ?? ''} is not upright`, timeout: 15_000 },
        )
        .toBe('100 010 001 111');
    }
    // The kirtan's slide again, for the last look at the hall.
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
  });
});

test('a stick pulled out while it is read', async () => {
  test.skip(process.platform !== 'darwin', 'a small disk image stands for the stick: this Mac only');
  test.setTimeout(10 * 60_000);
  const image = join(dir, 'stick.dmg');
  const mount = join(dir, 'mounted');
  mkdirSync(mount);
  // Case-sensitive, as a stick from Linux: two songs whose names differ only so.
  execFileSync(
    'hdiutil',
    ['create', '-size', '200m', '-fs', 'Case-sensitive APFS', '-volname', 'Placeholder stick', image],
    { stdio: 'pipe' },
  );
  execFileSync('hdiutil', ['attach', image, '-nobrowse', '-mountpoint', mount], { stdio: 'pipe' });
  let attached = true;
  const pullOut = () => {
    if (attached) execFileSync('hdiutil', ['detach', mount, '-force'], { stdio: 'pipe' });
    attached = false;
  };
  try {
    writeFileSync(join(mount, 'Song.txt'), '[Verse 1]\nPlaceholder one\n');
    writeFileSync(join(mount, 'song.txt'), '[Verse 1]\nPlaceholder two\n');
    const clip = whole.get('clip.mp4') ?? Buffer.alloc(0);
    for (let i = 0; i < 40; i++) {
      // Each its own bytes, 3 MB: a clip with something after its end.
      const tail = Buffer.alloc(3_000_000, i + 1);
      tail.writeUInt32BE(tail.length, 0);
      tail.write('free', 4, 'latin1');
      writeFileSync(join(mount, `clip ${String(i).padStart(2, '0')}.mp4`), Buffer.concat([clip, tail]));
    }
    await withShow('pulled', async (show) => {
      const both = await bringIn(show, [join(mount, 'Song.txt'), join(mount, 'song.txt')], 60_000);
      expect(judged(both)).toEqual([]);
      expect('items' in both ? both.items.map((i) => i.outcome) : both, 'both songs').toEqual([
        'imported',
        'imported',
      ]);
      const report = await bringIn(show, [mount], 4 * 60_000, async () => {
        // Some of it in: the stick goes.
        await expect
          .poll(
            () =>
              show.win.evaluate(() =>
                (globalThis as PageGlobals).drashti.library.listMedia().then((m) => m.length),
              ),
            { timeout: 60_000 },
          )
          .toBeGreaterThan(5);
        show.rec.mark('stick pulled out');
        pullOut();
      });
      expect(judged(report)).toEqual([]);
      if ('items' in report) {
        const outcomes = report.items.map((i) => i.outcome);
        expect(outcomes, 'some came in').toContain('imported');
        expect(outcomes, 'the rest is said').toContain('failed');
      }
    });
  } finally {
    pullOut();
  }
});
