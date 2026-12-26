import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APPROVED_COLOURS_30 } from '../../../src/shared/appearance/colours/approved-look';
import {
  combinations,
  darkSpells,
  mayGoDark,
  OUTPUT_SETS,
  partOf,
  saidCase,
  type Combination,
} from './combinations';
import { sizeWindow } from '../helpers/seeing/fit-sweep';
import { dispatch, LIVE, wallpaperAndPicture } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  testDisplays,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import {
  chromiumLogArgs,
  faultsOf,
  recordNeverBlank,
  said,
  screenOf,
  type Watched,
} from '../helpers/seeing/never-blank';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * alpha.31, A30-ALL-COMBINATIONS: the cases of combinations.ts in the real app, every frame of every open screen
 * judged. One start of the app for each set of screens; a case that fails is said, and the rest go on.
 */

/** How long after a change its screens are watched. */
const WATCH_MS = 900;
/** The Simple Mode switch each mode draws (mode-switch.spec.ts). */
const SWITCH = { pro: '[data-testid="simple-mode-switch"]', simple: '[data-testid="simple-leave"]' } as const;

/** Cases by id, commas between, one named twice run twice (`A31_KEEP`, a folder: every frame of each is kept there). */
const only = process.env['A31_ONLY']?.split(',');
const keep = process.env['A31_KEEP'];
const [part = 1, of = 1] = (process.env['A31_PART'] ?? '1/1').split('/').map(Number);
const all = combinations(APPROVED_COLOURS_30.map((c) => c.id));
const mine = only ? only.flatMap((id) => all.filter((c) => c.id === id)) : partOf(all, part, of);

interface Stage {
  app: ElectronApplication;
  win: Page;
  groups: Map<string, string>;
  ids: { picture: string; video: string; other: string; slide: string; kirtan: string; timer: string };
}
const lowerThird = (key: string, name: string) => ({
  type: 'showLowerThird',
  lowerThird: {
    id: `placeholder-a31-${key}`,
    lines: [name, 'Placeholder role', ''],
    look: {
      text: '#ffffff',
      band: '#101828',
      bandOpacity: 0.85,
      font: 'Noto Sans',
      weight: 700,
      size: 5,
      align: 'left',
      bottom: 8,
      style: 'lt30-NW-01',
    },
    where: 'both',
    animation: 'slide-left-steady',
  },
});
const background = (mediaId: string) => ({
  type: 'setBackground',
  background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
});
const message = { type: 'showMessage', message: { id: 'placeholder-a31', text: 'Placeholder message' } };

/** The stream's page open (as its preview asks) or closed; nothing goes to the internet. */
const streamPage = (win: Page, on: boolean) =>
  win.evaluate((watch) => (globalThis as PageGlobals).drashti.stream.watchPreview(watch), on);

const streamShown = (app: ElectronApplication) =>
  windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');

/**
 * The app's rule NO CAMERA CHOSEN (shared/screens/program.ts, the Camera layout): the stream shows its camera under the
 * words, and in place of the hall's Black-out and Wallpaper; with none chosen that is black. So the stream has one here,
 * Chromium's own moving test picture, as a sabha's has: the rule never applies, and any black on the stream is a fault.
 */
async function streamCamera(win: Page): Promise<void> {
  await expect
    .poll(() =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.stream.status()).inputs.cameras.length,
      ),
    )
    .toBeGreaterThan(0);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const { profiles, activeId } = await d.stream.profiles();
    const p = profiles.find((x) => x.id === activeId);
    if (!p) throw new Error('no profile');
    const saved = await d.stream.saveProfile(p.id, {
      name: p.name,
      url: p.url,
      preset: p.preset,
      camera: (await d.stream.status()).inputs.cameras[0] ?? null,
      sound: null,
      soundDelayMs: 0,
      mixOwnSound: false,
    });
    if (!saved.ok) throw new Error(saved.message);
  });
}

/** The last screen of the set turned off, or on again. */
const lastScreen = async (s: Stage, enabled: boolean) => {
  const done = await s.win.evaluate(
    async ({ id, enabled }) => {
      const d = (globalThis as PageGlobals).drashti;
      const last = (await d.screens.get()).groups.find((g) => g.id === id)?.screens.at(-1);
      return last ? (await d.screens.updateScreen(last.id, { enabled })).ok : false;
    },
    { id: [...s.groups.values()].at(-1) ?? '', enabled },
  );
  return done;
};

/** A command that must be done: a case whose live state never went up would pass and prove nothing. */
const must = async (win: Page, command: Record<string, unknown>) => {
  const done = await dispatch(win, command);
  if (!done.ok) throw new Error(`${String(command['type'])} was refused: ${JSON.stringify(done)}`);
};

/** The live state a case starts from. */
async function putUp(s: Stage, live: Combination['live']): Promise<void> {
  const { win, ids } = s;
  await must(win, { type: 'setBlackout', on: false });
  await must(win, { type: 'clearAll' });
  await must(win, { type: 'setWallpaper', on: live !== 'nothing' });
  switch (live) {
    case 'nothing':
    case 'wallpaper':
      break;
    case 'slide':
      await must(win, { type: 'goLive', presentationId: ids.slide, slideIndex: 0 });
      break;
    case 'kirtan':
      await must(win, { type: 'goLive', presentationId: ids.kirtan, slideIndex: 0 });
      break;
    case 'video':
    case 'crossfade':
      await must(win, background(ids.video));
      break;
    case 'audio':
      await must(win, {
        type: 'playAudio',
        audio: {
          id: 'placeholder-a31',
          title: 'Placeholder sound',
          mediaId: ids.video,
          volume: 0.5,
          loop: true,
        },
      });
      break;
    case 'message':
      await must(win, message);
      break;
    case 'lowerThird':
      await must(win, lowerThird('base', 'Placeholder One'));
      break;
    case 'timer':
      await must(win, { type: 'startTimer', timerId: ids.timer });
      await must(win, { type: 'showAudienceTimer', timerId: ids.timer });
      break;
    case 'camera':
      // A moving picture in the box stands in for a camera, over a picture, as a speaker is shown.
      await must(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: ids.picture, media: 'image', fit: 'fill', loop: false },
      });
      await must(win, { type: 'showPip', source: { kind: 'media', mediaId: ids.video } });
      break;
  }
}

/** The operator's change, as they make it. */
async function change(s: Stage, c: Combination): Promise<void> {
  const { win, ids } = s;
  switch (c.change) {
    case 'toggleMode':
      await win.locator(c.mode === 'pro' ? SWITCH.pro : SWITCH.simple).dblclick();
      break;
    case 'chooseColour':
      // In Simple Mode it is refused, and nothing may flicker for the asking.
      await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.appearance.choose(id),
        all[(all.indexOf(c) + 1) % all.length]?.colour ?? c.colour,
      );
      break;
    case 'screenOff':
      expect(await lastScreen(s, false), 'a screen turns off in Pro Mode, and never in Simple').toBe(
        c.mode === 'pro',
      );
      break;
    case 'screenOn':
      expect(await lastScreen(s, true), 'a screen turns on in Pro Mode, and never in Simple').toBe(
        c.mode === 'pro',
      );
      break;
    case 'streamStart':
      await streamPage(win, true);
      break;
    case 'streamStop':
      await streamPage(win, false);
      break;
    case 'pipOn':
      await dispatch(win, { type: 'showPip', source: { kind: 'slides' } });
      break;
    case 'pipOff':
      await dispatch(win, { type: 'hidePip' });
      break;
    case 'lowerThirdShow':
      await must(win, lowerThird('show', 'Placeholder Two'));
      break;
    case 'lowerThirdReplace':
      await must(win, lowerThird('first', 'Placeholder Two'));
      await must(win, lowerThird('second', 'Placeholder Three'));
      break;
    case 'lowerThirdHide':
      await dispatch(win, { type: 'hideLowerThird' });
      break;
    case 'clear':
      await must(win, { type: 'clearAll' });
      break;
    case 'blackout':
      await must(win, { type: 'toggleBlackout' });
      break;
    case 'wallpaper':
      await dispatch(win, { type: 'toggleWallpaper' });
      break;
    case 'message':
      await must(win, message);
      break;
    case 'next':
      if (c.live === 'crossfade') await must(win, background(ids.other));
      await dispatch(win, { type: 'next' });
      break;
    default:
      await dispatch(win, { type: c.change });
  }
}

/** One of the 51 chosen, and drawn. */
async function chooseColour(win: Page, id: string): Promise<void> {
  const done = await win.evaluate(
    (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
    id,
  );
  if (!done.ok) throw new Error(`colour ${id} was refused: ${JSON.stringify(done)}`);
}

/** The app with this set of screens open, and what its live states need in the library. */
async function open(outputs: number, chromiumLog: string, dir: string): Promise<Stage> {
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '3', DRASHTI_TEST_FAKE_DEVICES: '1' },
    undefined,
    {},
    chromiumLogArgs(chromiumLog),
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  const displays = await testDisplays(win);
  const groups = new Map<string, string>();
  let at = 0;
  for (const role of OUTPUT_SETS[outputs] ?? []) {
    if (role === 'stream') {
      await streamPage(win, true);
      await streamCamera(win);
      continue;
    }
    const on = displays.slice(at, (at += role === 'keyfill' ? 2 : 1)).map((x) => x.id);
    const group = await win.evaluate(
      async ({ role, on }) => {
        const d = (globalThis as PageGlobals).drashti;
        const name = `Placeholder ${role}`;
        const made = await d.screens.createGroup(name);
        if (!made.ok) throw new Error(made.message);
        const id = made.snapshot.groups.find((g) => g.name === name)?.id ?? '';
        if (role !== 'audience') await d.screens.setGroupRole(id, role);
        for (const display of on) {
          const used = await d.screens.assignDisplay(id, display, { coverOperator: true });
          if (!used.ok) throw new Error(used.message);
        }
        if ((await d.screens.pending()) !== null) await d.screens.keep();
        return id;
      },
      { role, on },
    );
    groups.set(role, group);
  }
  await expect.poll(() => outputPages(app).length).toBe(at);
  for (const page of outputPages(app)) await outputReady(page);
  const picture = await wallpaperAndPicture(win, dir, true);
  const videos = [];
  for (const [i, hue] of [30, 210].entries())
    videos.push(
      await makeTestVideo(win, join(dir, `Placeholder a31 ${String(i)}.webm`), {
        seconds: 40,
        hue,
        tone: 440,
      }),
    );
  const [video = '', other = ''] = await importAndGetIds(win, videos);
  const words = (name: string, text: string) =>
    win.evaluate(
      async ([n, t]) => {
        const made = await (globalThis as PageGlobals).drashti.library.newFromWords(n, t);
        if (!made.ok) throw new Error(made.message);
        return made.id;
      },
      [name, text] as const,
    );
  const slide = await words('Placeholder slides', 'Placeholder one\n\nPlaceholder two\n\nPlaceholder three');
  const kirtan = await words('Placeholder kirtan', 'સ્વાગત\nsvāgat\n\nકીર્તન\nkīrtan');
  const timer = await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 3_600_000,
      targetTime: null,
      allowsOverrun: false,
    } as never);
    return (made as unknown as { id: string }).id;
  });
  return { app, win, groups, ids: { picture, video, other, slide, kirtan, timer } };
}

for (const outputs of OUTPUT_SETS.keys()) {
  const cases = mine.filter((c) => c.outputs === outputs);
  if (cases.length === 0) continue;
  const roles: readonly string[] = OUTPUT_SETS[outputs] ?? [];
  test(`all combinations with ${(OUTPUT_SETS[outputs] ?? []).join(' + ')}: ${String(cases.length)} cases`, async () => {
    test.setTimeout(120_000 + cases.length * 20_000);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-all-'));
    const chromiumLog = join(dir, 'chromium.log');
    const s = await open(outputs, chromiumLog, dir);
    const failed: string[] = [];
    try {
      for (const [n, c] of cases.entries()) {
        try {
          // Chosen in Pro Mode, as an operator must: Simple Mode keeps the colour as it is.
          if ((await s.win.locator(SWITCH.simple).count()) > 0) await s.win.locator(SWITCH.simple).dblclick();
          await expect(s.win.locator(SWITCH.pro)).toBeVisible();
          await chooseColour(s.win, c.colour);
          const [width = 1410, height = 900] = c.size.split('x').map(Number);
          await sizeWindow(s.app, s.win, 'index.html', { width, height });
          await s.win.evaluate(
            (motion) => (globalThis as PageGlobals).drashti.appearance.setMotion(motion),
            c.motion === 'reduced' ? ('off' as const) : ('calm' as const),
          );
          if (roles.includes('stream')) {
            await streamPage(s.win, true);
            const camera = (await streamShown(s.app)).getByTestId('program-camera');
            await expect(camera).toHaveAttribute('data-on', 'yes');
          }
          await putUp(s, c.live);
          // Simple Mode keeps the screens, colours and box as they are, so all is up before it.
          if (c.mode === 'simple') await s.win.locator(SWITCH.pro).dblclick();
          await expect(s.win.locator(SWITCH[c.mode])).toBeVisible();
          await letTimePass(s.win, 700, 'the live state settled');
          const watched: Watched[] = [
            { name: 'operator', page: s.win },
            { name: 'LIVE', page: s.win, part: `${LIVE} [data-testid="scene"]` },
            ...outputPages(s.app).map((page, i) => ({ name: `screen ${String(i + 1)}`, page })),
          ];
          if (roles.includes('stream') && c.change !== 'streamStop')
            watched.push({ name: 'stream', page: await streamShown(s.app) });
          const pair = new Set<string>();
          for (const w of watched)
            if (w.name.startsWith('screen ') && (await w.page.locator('[data-feed]').count()) > 0)
              pair.add(w.name);
          const rec = await recordNeverBlank(s.app, watched, {
            chromiumLog,
            ...(keep ? { keepFrames: join(keep, `${c.id}-${String(n)}`) } : {}),
          });
          const asked = rec.mark(c.change);
          await change(s, c);
          const tookMs = Date.now() - asked;
          await letTimePass(s.win, WATCH_MS, 'every screen watched after the change');
          const report = await rec.stop();
          const { state } = await s.win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
          const wrong: string[] = [];
          for (const w of watched) {
            const screen = screenOf(report, w.name);
            const f = faultsOf(screen);
            const isWindow = w.name === 'operator';
            const kind =
              w.name === 'stream'
                ? 'stream'
                : pair.has(w.name)
                  ? 'pair'
                  : w.name.startsWith('screen ')
                    ? 'hall'
                    : 'window';
            const live = {
              covered: state.blackout || state.wallpaper,
              slide: state.layers.slide !== null,
            };
            // The faults of one kind; what is let be is said in the log, by its name.
            const wrongly = (fault: 'black' | 'blank') => {
              const frames = screen.frames.map((x) => ({ t: x.t, dark: x[fault], lit: x.lit }));
              const spells = darkSpells(frames, kind, live, report.until);
              for (const why of ['pair', 'words'] as const)
                if (spells[why].length)
                  console.log(
                    `A31_LET_BE ${why} ${c.id} ${w.name} ${fault}: ${said(report, spells[why]).join('; ')}`,
                  );
              return spells.faults;
            };
            // Black-out leaves the stream its camera.
            if (isWindow || w.name === 'stream' || !mayGoDark(c))
              for (const [fault, spans] of [
                ['black', wrongly('black')],
                ['blank', wrongly('blank')],
              ] as const)
                if (spans.length && !(c.change === 'screenOff' && !isWindow && w.name !== 'LIVE'))
                  wrong.push(`${w.name} ${fault}: ${said(report, spans).join('; ')}`);
            if (f.transient.length) wrong.push(`${w.name} flickers: ${said(report, f.transient).join('; ')}`);
            if (f.gaps.length) wrong.push(`${w.name} stops: ${said(report, f.gaps).join('; ')}`);
          }
          if (report.processes.length) wrong.push(`a process went: ${JSON.stringify(report.processes)}`);
          if (report.gpuPid.after !== report.gpuPid.before) wrong.push('the GPU process started again');
          if (tookMs > 1000) wrong.push(`the change took ${String(tookMs)} ms`);
          if (wrong.length) failed.push(`${saidCase(c)}\n    ${wrong.join('\n    ')}`);
        } catch (error) {
          failed.push(`${saidCase(c)}\n    could not run: ${String(error).split('\n')[0] ?? ''}`);
        }
        if (failed.length > 0 && failed.length % 25 === 0)
          console.log(`A31_COMBINATIONS ${String(failed.length)} failed so far`);
      }
    } finally {
      await s.app.close();
    }
    expect(failed, `${String(failed.length)} of ${String(cases.length)} cases failed`).toEqual([]);
  });
}
