import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { letInBeforeStart } from '../helpers/access';
import { operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Simple Mode's Sound strip in a short window (operator-fit :276, :293, :563 and :713 on GitHub Windows, run
 * 49657591120: "the live column: “Video” lies over button “sound-mute-audio”", Simple Mode at 1024 × 645 with the live
 * column at its least; the Mac passed). Below 700 px tall the Audio and Video levels share one row beside Record
 * (SimpleApp.tsx, SoundLevels.tsx): each half must hold its own controls whatever the platform leaves the strip, so no
 * control or word of one level ever lies over the other's; they stay in one row with the Mac's own bars and at the
 * column's most, may go one under the other only where a scrollbar's room leaves less (their sliders then on one line,
 * as above 700 px tall). Windows draws classic scrollbars, which take room from the column beside them; on the Mac this
 * start asks AppKit for classic ones (as pip-panel and ui29-n-compact do), again for overlay ones, and draws Windows'
 * 17 px ones (BARS), at CI's own 1024 × 645 and Windows' unsized 1008 × 681, with the live column at its least and at
 * its most.
 */

function appEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return { ...env, ...extra };
}

async function start(preference: string): Promise<ElectronApplication> {
  const profiles = test.info().outputPath('profiles');
  mkdirSync(profiles, { recursive: true });
  const userData = mkdtempSync(join(profiles, 'profile-'));
  const access = await letInBeforeStart(userData);
  // The app path first; the native NSArgumentDomain takes the two macOS arguments after it.
  return electron.launch({
    args: [
      ...(process.env['DRASHTI_E2E_DPR1'] === '1' ? ['--force-device-scale-factor=1'] : []),
      process.env['DRASHTI_E2E_APP_DIR'] ?? '.',
      '-AppleShowScrollBars',
      preference,
    ],
    env: appEnv({
      ...access.env,
      DRASHTI_USER_DATA_DIR: userData,
      DRASHTI_NO_QUIT_CONFIRM: '1',
      DRASHTI_TEST_NO_WIZARD: '1',
      DRASHTI_ROLE: 'main',
      DRASHTI_TEST_QUIET: '1',
      DRASHTI_TEST_KEEP_SCREENS: '0',
      DRASHTI_TEST_AUTO_SCREENS: '0',
      DRASHTI_TEST_SEED_PLACEHOLDERS: '1',
      DRASHTI_TEST_MOTION_AT_START: 'off',
    }),
  });
}

/** The strip's two halves: each control's and word's box against its own half, and whether any lies over the other's. */
const strip = (win: Page) =>
  win.evaluate(() => {
    const levels = document.querySelector<HTMLElement>('[data-testid="sound-levels"]');
    if (!levels) return null;
    const halves = (['audio', 'video'] as const).map((kind) => {
      const half = levels.querySelector<HTMLElement>(`[data-testid="sound-level-${kind}"]`);
      if (!half) throw new Error(`No ${kind} level`);
      const cell = half.getBoundingClientRect();
      const parts = [...half.querySelectorAll<HTMLElement>('button, input, span[id$="-name"]')]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).position !== 'absolute')
        .map((el) => {
          const box = el.getBoundingClientRect();
          return {
            name: el.dataset['testid'] ?? el.textContent.trim(),
            slider: el instanceof HTMLInputElement && el.type === 'range',
            l: box.left,
            r: box.right,
            t: box.top,
            b: box.bottom,
          };
        });
      return {
        kind,
        t: cell.top,
        l: cell.left,
        r: cell.right,
        need: Math.max(...parts.map((p) => p.r)) - cell.left,
        parts,
      };
    });
    // The scrollbars beside it: each scrolling ancestor's own bar width.
    const bars: number[] = [];
    for (let el = levels.parentElement; el; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (/auto|scroll/u.test(s.overflowY)) bars.push(el.offsetWidth - el.clientWidth - el.clientLeft * 2);
    }
    const box = levels.getBoundingClientRect();
    // The compact row it is in (Record, then the strip), and the live column's: their widths, for the message.
    const row = levels.parentElement?.parentElement;
    const column = levels.closest('[data-testid="live-column"]');
    const widths = [
      ...(column ? [`column ${column.getBoundingClientRect().width.toFixed(1)}`] : []),
      ...(row ? [`row ${row.getBoundingClientRect().width.toFixed(1)}`] : []),
      ...[...(row?.children ?? [])].map((child) => {
        const s = getComputedStyle(child);
        return `[${child.getBoundingClientRect().width.toFixed(1)} pad ${s.paddingLeft}/${s.paddingRight}]`;
      }),
      `strip pad ${getComputedStyle(levels).paddingLeft}/${getComputedStyle(levels).paddingRight}`,
    ].join(' ');
    return { width: box.width, bars, halves, widths };
  });

/**
 * The scrollbars a run draws: the Mac's overlay ones (no room), its classic ones (AppKit's, 11 px here), and Windows'
 * 17 px ones, drawn on the Mac by giving LIVE's scroller a 17 px bar of its own (a styled scrollbar takes its room in
 * every mode; the window's thin, coloured bars, app.css, give way to it there alone), so the room Windows leaves is
 * measured here too. AppKit's argument asks nothing elsewhere: on Windows every case draws Windows' own bars (10 px on
 * GitHub's runner), so each case says what took room by measuring it (`bars`), never by its name.
 */
const BARS = [
  { name: 'overlay', preference: 'WhenScrolling', width: null },
  { name: 'classic', preference: 'Always', width: null },
  { name: 'Windows’ 17 px', preference: 'Always', width: 17 },
] as const;

for (const bars of BARS)
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1008, height: 681 },
  ] as const)
    test(`Simple Mode at ${String(size.width)} × ${String(size.height)}, ${bars.name} scrollbars: the Sound strip's Audio and Video each hold their own controls, the live column at its least and its most`, async () => {
      const app = await start(bars.preference);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
        if (bars.width !== null)
          await win.addStyleTag({
            content: `[data-testid="live-scroll"] { scrollbar-width: auto; scrollbar-color: auto; }
              [data-testid="live-scroll"]::-webkit-scrollbar { width: ${String(bars.width)}px; }`,
          });
        // A long notice under LIVE, as operator-fit's: the column has more than its room.
        await app.evaluate(({ BrowserWindow }, text) => {
          for (const w of BrowserWindow.getAllWindows()) w.webContents.send('app:notice', { text });
        }, 'A long notice for the Sound strip: the projector in the hall has not answered for a while, so check its cable and its input before the sabha starts');
        await expect(win.getByTestId('operator-notice')).toBeVisible();
        await expect(win.getByTestId('sound-levels')).toBeVisible();
        const found: string[] = [];
        for (const key of ['Home', 'End']) {
          const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
          await splitter.focus();
          await splitter.press(key);
          await win.evaluate(() => {
            (document.activeElement as HTMLElement | null)?.blur();
          });
          await win.evaluate(
            () =>
              new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
          );
          const got = await strip(win);
          if (!got) throw new Error('No Sound strip');
          const where = `the live column at its ${key === 'Home' ? 'least' : 'most'} (strip ${got.width.toFixed(1)} px, scrollbars ${JSON.stringify(got.bars)}; ${got.widths})`;
          for (const half of got.halves) {
            if (half.need > half.r - half.l + 0.5)
              found.push(
                `${where}: ${half.kind}'s controls need ${half.need.toFixed(1)} px in its ${(half.r - half.l).toFixed(1)} px`,
              );
          }
          const [audio, video] = got.halves;
          if (audio && video) {
            for (const a of audio.parts)
              for (const v of video.parts)
                if (a.l < v.r - 0.5 && v.l < a.r - 0.5 && a.t < v.b - 0.5 && v.t < a.b - 0.5)
                  found.push(`${where}: Audio's ${a.name} lies over Video's ${v.name}`);
            // One row (the owner's "Compact LIVE block") wherever no scrollbar takes room (the Mac's overlay bars), and
            // at the column's most (Windows' own width included) whatever the bars; where the two go one under the
            // other, their sliders start on one line, as above 700 px tall.
            const oneRow = Math.abs(audio.t - video.t) <= 0.5;
            if (!oneRow && got.bars.every((width) => width === 0))
              found.push(`${where}: Audio and Video are not in one row, with no scrollbar taking room`);
            if (!oneRow && key === 'End')
              found.push(`${where}: Audio and Video are not in one row at the column's most`);
            const sliders = [audio, video].map(
              (half) => half.parts.find((part) => part.slider)?.l ?? Number.NaN,
            );
            if (!oneRow && !(Math.abs((sliders[0] ?? 0) - (sliders[1] ?? 0)) <= 0.5))
              found.push(
                `${where}: one under the other, their sliders start at ${sliders.map((x) => x.toFixed(1)).join(' and ')}`,
              );
          }
        }
        expect(found, 'each level holds its own controls, none over the other’s').toEqual([]);
      } finally {
        await app.close();
      }
    });
