import type * as ChildProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrawPdf, PicturesResult } from '../../../../shared/slides/pictures';
import type { PptxSlide } from '../../pictures/pictures';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"; the lead: Windows keeps
 * PowerPoint by COM with no window, only for the slides Drashti's own reading cannot draw). CI has no Office and this
 * Mac cannot run Windows: the scripts are read here, and what Drashti does with them is tried with stand-ins for
 * PowerShell, for the start of a program and for the drawing of a PDF.
 */

const spawned: { command: string; args: string[]; options: Record<string, unknown> }[] = [];
vi.mock('node:child_process', async (original) => {
  const real = await original<typeof ChildProcess>();
  return {
    ...real,
    spawn: (command: string, args: string[], options: Record<string, unknown>) => {
      spawned.push({ command, args, options });
      const child = Object.assign(new EventEmitter(), {
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        pid: 1,
        kill: () => true,
      });
      setTimeout(() => {
        child.emit('exit', 1);
        child.emit('close', 1);
      }, 1);
      return child;
    },
  };
});

const {
  convertToPdf,
  findConverters,
  POWERPOINT_WINDOWS_BAKE_SCRIPT,
  POWERPOINT_WINDOWS_PUT_BACK_SCRIPT,
  POWERPOINT_WINDOWS_SCRIPT,
  POWERPOINT_WINDOWS_SHOWN_SCRIPT,
} = await import('../../decks/deck-converters');
type Runner = NonNullable<Parameters<typeof convertToPdf>[3]>['runPowerShell'];
const { windowsSlidePictures, windowsSlideStills } = await import('./windows-stills');
const { pagesOfShown } = await import('../deck-flow');

const dir = mkdtempSync(join(tmpdir(), 'drashti-windows-stills-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
beforeEach(() => {
  spawned.length = 0;
});

/** Arguments as the script receives them, by name. */
function named(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < args.length; i += 2) out[(args[i] ?? '').replace(/^-/u, '')] = args[i + 1] ?? '';
  return out;
}

const ok = { code: 0, stdout: '', stderr: '', timedOut: false, aborted: false };

/** PowerShell as PowerPoint answers it: the PDF saved, and what was asked of it noted. */
function powerPoint(asked: Record<string, string>[], script = POWERPOINT_WINDOWS_SCRIPT): Runner {
  return (file, args) => {
    expect(readFileSync(file, 'utf8')).toBe(script);
    const a = named(args);
    asked.push(a);
    writeFileSync(a['Out'] ?? '', 'pdf');
    writeFileSync(a['Notes'] ?? '', JSON.stringify([]));
    return Promise.resolve(ok);
  };
}

const slide = (hidden = false): PptxSlide => ({ hidden, notes: '', animated: false });

/** pdf.js as it draws `total` pages, each page's file named by its index. */
function drawing(total: number, seen: string[] = []): DrawPdf {
  return (pdf, outDir): Promise<PicturesResult> => {
    seen.push(pdf);
    return Promise.resolve({
      ok: true,
      width: 1920,
      height: 1080,
      pages: Array.from({ length: total }, (_, index) => ({
        index,
        file: join(outDir, `page-${String(index + 1)}.png`),
        notes: '',
      })),
      total,
      failed: [],
    });
  };
}

const deck = join(dir, 'Placeholder deck.pptx');
writeFileSync(deck, 'placeholder deck bytes');

describe('no PowerPoint window ever shows (alpha.28)', () => {
  const scripts = {
    pdf: POWERPOINT_WINDOWS_SCRIPT,
    movie: POWERPOINT_WINDOWS_BAKE_SCRIPT,
    'put back': POWERPOINT_WINDOWS_PUT_BACK_SCRIPT,
    shown: POWERPOINT_WINDOWS_SHOWN_SCRIPT,
  };

  it.each(Object.entries(scripts))(
    'the %s script never shows, activates or runs PowerPoint, nor opens a window of it',
    (_name, script) => {
      expect(
        script.match(
          /\.Visible\b|\.Activate\b|WindowState|ActiveWindow|\.Windows\b|NewWindow|SlideShowSettings|\.Run\(|ShowWindow|SetForegroundWindow|AppActivate/gu,
        ),
      ).toBeNull();
    },
  );

  // Codex's review, 11 Dec 2026: PowerShell's names ignore case, so a `$slides` list made in the script WAS its
  // `-Slides` parameter: the slides asked for were lost, and every PDF save failed before SaveAs.
  it.each(Object.entries(scripts))(
    'the %s script never makes a variable of a parameter’s name (PowerShell’s names ignore case), nor spells one otherwise',
    (_name, script) => {
      const line = /^param\(([^\n]*)\)\r?\n/u.exec(script);
      const parameters = [...(line?.[1] ?? '').matchAll(/\$(\w+)/gu)].map((m) => m[1] ?? '');
      expect(parameters.length).toBeGreaterThan(0);
      const body = script.slice(line?.[0].length ?? 0);
      const parameter = (name: string) => parameters.find((p) => p.toLowerCase() === name.toLowerCase());
      // Made or changed in the script: `$x = …`, `$x += …`, `foreach ($x in …)`.
      const made = [
        ...[...body.matchAll(/\$(\w+)\s*[-+*/]?=/gu)].map((m) => m[1] ?? ''),
        ...[...body.matchAll(/foreach\s*\(\s*\$(\w+)\s+in\b/giu)].map((m) => m[1] ?? ''),
      ];
      expect(made.filter((name) => parameter(name) !== undefined)).toEqual([]);
      // Read as given: each parameter spelled as it is declared.
      const read = [...body.matchAll(/\$(\w+)/gu)].map((m) => m[1] ?? '');
      expect(read.filter((name) => parameter(name) !== undefined && parameter(name) !== name)).toEqual([]);
    },
  );

  it.each([
    ['pdf', POWERPOINT_WINDOWS_SCRIPT],
    ['movie', POWERPOINT_WINDOWS_BAKE_SCRIPT],
  ])(
    'the %s script opens only its copy, read-only, with no window (WithWindow msoFalse), questions off first',
    (_name, script) => {
      const opens = script.match(/Presentations\.Open\([^)]*\)/gu) ?? [];
      expect(opens).toEqual(['Presentations.Open($In, -1, 0, 0)']);
      // ppAlertsNone (1) before the copy opens: a question would be a window.
      expect(script.indexOf('$app.DisplayAlerts = 1')).toBeGreaterThan(-1);
      expect(script.indexOf('$app.DisplayAlerts = 1')).toBeLessThan(script.indexOf('Presentations.Open('));
      // Nothing new is made in PowerPoint: a new presentation would come with a window.
      expect(script).not.toMatch(/Presentations\.Add|\.Slides\.Add|InsertFromFile/u);
    },
  );

  it('Windows PowerShell starts with no console window of its own, no profile and no questions', async () => {
    const work = mkdtempSync(join(dir, 'work-'));
    await convertToPdf('powerpoint', deck, work, { platform: 'win32' });
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toMatch(/WindowsPowerShell/u);
    expect(spawned[0]?.args).toEqual(expect.arrayContaining(['-NoProfile', '-NonInteractive']));
    expect(spawned[0]?.options['windowsHide']).toBe(true);
  });

  it('asking Windows whether PowerPoint is there shows no console window either', async () => {
    await findConverters('win32');
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toMatch(/reg\.exe$/u);
    expect(spawned[0]?.options['windowsHide']).toBe(true);
  });
});

describe('PowerPoint’s PDF of only some slides (alpha.28)', () => {
  const script = POWERPOINT_WINDOWS_SCRIPT;
  const at = (text: string) => script.indexOf(text);

  it('hides every other slide in its copy before it saves the PDF, which leaves hidden slides out', () => {
    expect(script).toMatch(/\[string\]\$Slides = ''/u);
    const hide = at('$s.SlideShowTransition.Hidden = -1');
    expect(hide).toBeGreaterThan(at('Presentations.Open('));
    expect(hide).toBeLessThan(at('$pres.SaveAs($Out, 32)'));
    // The deck's own hidden slides and notes are read before anything is hidden.
    expect(at('$slides += [pscustomobject]')).toBeLessThan(hide);
    // Only when slides are named: the whole deck otherwise, as before.
    expect(at("if ($Slides -ne '')")).toBeLessThan(hide);
    // Never saved over: the copy is read-only and closed as it is.
    expect(script).not.toMatch(/\$pres\.Save\(\)/u);
  });

  it('names the slides to PowerPoint by their place in the deck, counted from 1', async () => {
    const work = mkdtempSync(join(dir, 'work-'));
    const asked: Record<string, string>[] = [];
    const r = await convertToPdf('powerpoint', deck, work, {
      platform: 'win32',
      runPowerShell: powerPoint(asked),
      only: [2, 5],
    });
    expect(r).toMatchObject({ ok: true });
    expect(asked[0]?.['Slides']).toBe('3,6');
    // A copy, never the operator's file, and gone afterwards.
    expect(asked[0]?.['In']).not.toBe(deck);
    expect(existsSync(asked[0]?.['In'] ?? '')).toBe(false);
  });

  it('asks for the whole deck as before when no slides are named', async () => {
    const work = mkdtempSync(join(dir, 'work-'));
    const asked: Record<string, string>[] = [];
    await convertToPdf('powerpoint', deck, work, { platform: 'win32', runPowerShell: powerPoint(asked) });
    expect(asked[0]?.['Slides']).toBeUndefined();
  });
});

describe('the pictures of the slides own reading cannot draw, by PowerPoint on Windows (alpha.28)', () => {
  const slides = [slide(), slide(), slide(true), slide(), slide(), slide()];

  it('asks PowerPoint nothing when every slide is drawn already', async () => {
    const asked: Record<string, string>[] = [];
    const r = await windowsSlideStills(deck, [], slides, dir, {
      drawPdf: drawing(0),
      options: { platform: 'win32', runPowerShell: powerPoint(asked) },
    });
    expect(r).toEqual({ ok: true, pictures: new Map(), size: null });
    expect(asked).toEqual([]);
  });

  it('gives each slide asked for its own page of the PDF PowerPoint saved of them alone', async () => {
    const asked: Record<string, string>[] = [];
    const seen: string[] = [];
    const r = await windowsSlideStills(deck, [1, 4], slides, dir, {
      drawPdf: drawing(2, seen),
      options: { platform: 'win32', runPowerShell: powerPoint(asked) },
    });
    expect(asked[0]?.['Slides']).toBe('2,5');
    expect(seen).toEqual([asked[0]?.['Out']]);
    expect(r.ok && [...r.pictures].map(([i, file]) => [i, file.split(/[\\/]/u).at(-1)])).toEqual([
      [1, 'page-1.png'],
      [4, 'page-2.png'],
    ]);
  });

  it('by each slide’s place in the deck when PowerPoint kept every slide, hidden ones too', async () => {
    const r = await windowsSlideStills(deck, [1, 4], slides, dir, {
      drawPdf: drawing(6),
      options: { platform: 'win32', runPowerShell: powerPoint([]) },
    });
    expect(r.ok && [...r.pictures].map(([i, file]) => [i, file.split(/[\\/]/u).at(-1)])).toEqual([
      [1, 'page-2.png'],
      [4, 'page-5.png'],
    ]);
  });

  it('by shown slide when PowerPoint kept every shown slide', async () => {
    const r = await windowsSlideStills(deck, [1, 4], slides, dir, {
      drawPdf: drawing(5),
      options: { platform: 'win32', runPowerShell: powerPoint([]) },
    });
    // The deck's slide 3 is hidden: its 5th slide is the 4th shown.
    expect(r.ok && [...r.pictures].map(([i, file]) => [i, file.split(/[\\/]/u).at(-1)])).toEqual([
      [1, 'page-2.png'],
      [4, 'page-4.png'],
    ]);
  });

  it('says so plainly, with what to do, when its pages do not match the slides one for one', async () => {
    const r = await windowsSlideStills(deck, [1, 4], slides, dir, {
      drawPdf: drawing(3),
      options: { platform: 'win32', runPowerShell: powerPoint([]) },
    });
    expect(r).toEqual({
      ok: false,
      message:
        'PowerPoint’s pictures of slides 2 and 5 did not match the deck’s slides one for one. Open it in PowerPoint and choose File > Save As, PDF, then import the PDF.',
    });
  });

  it('gives PowerPoint’s own failure, and a cancel, as they are', async () => {
    const failed: Runner = () => Promise.resolve({ ...ok, code: 1, stderr: 'COM said no' });
    const r = await windowsSlideStills(deck, [1], slides, dir, {
      drawPdf: drawing(1),
      options: { platform: 'win32', runPowerShell: failed },
    });
    expect(r).toEqual({
      ok: false,
      message:
        'PowerPoint could not save it as PDF. Open it in PowerPoint and choose File > Save As, PDF, then import the PDF.',
    });
    const stopped: Runner = () => Promise.resolve({ ...ok, code: null, aborted: true });
    expect(
      await windowsSlideStills(deck, [1], slides, dir, {
        drawPdf: drawing(1),
        options: { platform: 'win32', runPowerShell: stopped },
      }),
    ).toEqual({ ok: false, message: 'Cancelled.', cancelled: true });
  });

  it('gives pdf.js’s failure to draw them as it is', async () => {
    const r = await windowsSlideStills(deck, [1], slides, dir, {
      drawPdf: () => Promise.resolve({ ok: false, message: 'The PDF could not be drawn: import it again.' }),
      options: { platform: 'win32', runPowerShell: powerPoint([]) },
    });
    expect(r).toEqual({ ok: false, message: 'The PDF could not be drawn: import it again.' });
  });
});

/*
 * The deck's flow asks for the slides' pictures by the shape the Mac's mix gives Quick Look's (a28-import-mix,
 * HANDOVER-mix.md: `slidePictures`, mapped by `pagesOfShown`): on Windows PowerPoint's pictures of the slides asked
 * for alone, each at its place among the shown slides, so the same mapping gives each its slide.
 */
describe('the slides’ pictures by PowerPoint, as the deck’s flow maps them (alpha.28)', () => {
  const slides = [slide(), slide(), slide(true), slide(), slide(), slide()];

  it('are the slides asked for alone, each at its place among the shown slides', async () => {
    const asked: Record<string, string>[] = [];
    const drawn = await windowsSlidePictures(deck, [1, 4], slides, dir, {
      drawPdf: drawing(2),
      options: { platform: 'win32', runPowerShell: powerPoint(asked) },
    });
    expect(asked[0]?.['Slides']).toBe('2,5');
    expect(drawn.ok && drawn.total).toBe(5);
    expect(drawn.ok && drawn.pages.map((p) => [p.index, p.file.split(/[\\/]/u).at(-1)])).toEqual([
      [1, 'page-1.png'],
      [3, 'page-2.png'],
    ]);
    expect(drawn.ok && [drawn.width, drawn.height]).toEqual([1920, 1080]);
    // The deck's flow's own mapping gives each its slide, and none to the slides drawn by Drashti.
    const each = drawn.ok ? pagesOfShown(slides, drawn, new Set([1, 4])) : null;
    expect(each && [...each].map(([i, file]) => [i, file.split(/[\\/]/u).at(-1)])).toEqual([
      [1, 'page-1.png'],
      [4, 'page-2.png'],
    ]);
  });

  it('say plainly why there are none', async () => {
    const failed: Runner = () => Promise.resolve({ ...ok, code: 1, stderr: 'COM said no' });
    expect(
      await windowsSlidePictures(deck, [1], slides, dir, {
        drawPdf: drawing(1),
        options: { platform: 'win32', runPowerShell: failed },
      }),
    ).toEqual({
      ok: false,
      message:
        'PowerPoint could not save it as PDF. Open it in PowerPoint and choose File > Save As, PDF, then import the PDF.',
    });
  });
});
