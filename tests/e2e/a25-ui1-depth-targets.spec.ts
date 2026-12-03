import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from './a11y';
import {
  chooseMenuItem,
  closeLibrary,
  closePlaylistIfOpen,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from './live-tools';

// Item 34: real overflowing lists and customized scrollbar tracks, rather than an empty window's spacing proof.
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
] as const;
const LABELS = ['Resize the playlists', 'Resize the live column'] as const;
const LISTS = ['playlist-tree', 'slide-list', 'playlist-items'] as const;
const PRESENTATION = 'Placeholder splitter slides';
const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="combobox"], [role="spinbutton"], [data-show-control], [data-testid="next-up"]';

async function laidOut(win: Page) {
  await win.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await settled(win);
}

async function overflowing(win: Page) {
  if (process.platform !== 'win32') {
    // Mac normally overlays its scrollbar. Give these two fixture lists an explicit author-customized 11 px
    // scrollbar so local red/green runs exercise tracks and thumbs too; Windows retains the actual product style.
    await win.addStyleTag({
      content: `
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"]) { scrollbar-width: auto; scrollbar-color: auto; }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"])::-webkit-scrollbar { width: 11px; }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"])::-webkit-scrollbar-track { background: var(--color-panel); }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"])::-webkit-scrollbar-thumb { background: var(--color-field); }
    `,
    });
  }
  await win.evaluate(async (name) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.library.newFromWords(
      name,
      Array.from({ length: 48 }, (_, i) => `Placeholder slide ${String(i + 1)}`).join('\n\n'),
    );
    if (!made.ok) throw new Error(made.message);
    for (let i = 0; i < 40; i++) {
      const list = await d.playlists.create(
        `Placeholder target ${String(i + 1).padStart(2, '0')}`,
        null,
        false,
      );
      if (!list.ok) throw new Error(list.message);
      if (i === 0) {
        const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
          { kind: 'presentation', presentationId: made.id },
        ]);
        if (!added.ok) throw new Error(added.message);
      }
    }
  }, PRESENTATION);
  await openLibrary(win);
  await win.getByTestId('presentation-row').filter({ hasText: PRESENTATION }).click();
  await closeLibrary(win);
  await expect(win.getByTestId('slide-grid')).toBeVisible();
  await expect(win.getByTestId('slide-list').getByTestId('slide-thumb')).toHaveCount(48);
}

async function look(app: ElectronApplication, win: Page, id: string, source: 'light' | 'dark' | null) {
  const simple = win.getByTestId('simple-mode');
  if (await simple.isVisible()) {
    await chooseMenuItem(app, 'switch-mode');
    await expect(simple).toBeHidden();
  }
  await closePlaylistIfOpen(win);
  await expect(win.getByTestId('slide-grid')).toBeVisible();
  await chooseMenuItem(app, `appearance-${id}`);
  // Choosing Follow restores system nativeTheme first; the test computer's source is set only after that.
  if (source) await app.evaluate(({ nativeTheme }, value) => (nativeTheme.themeSource = value), source);
  await expect(win.locator('html')).toHaveAttribute(
    'data-appearance',
    source === 'light' ? 'white' : source === 'dark' ? 'black' : id,
  );
}

async function sizeColumns(app: ElectronApplication, win: Page, size: { width: number; height: number }) {
  await sizeOperatorWindow(app, win, size);
  await laidOut(win);
  // As in live-column-widths: a late native resize must not leave React judging the emulated viewport's old width.
  await win.evaluate(() => window.dispatchEvent(new Event('resize')));
  await expect(win.getByRole('separator', { name: LABELS[1], exact: true })).toHaveAttribute(
    'aria-valuemax',
    String(Math.min(620, size.width - 400 - 220 - 40)),
  );
  await laidOut(win);
}

async function least(win: Page) {
  for (const label of LABELS) {
    const splitter = win.getByRole('separator', { name: label, exact: true });
    await splitter.press('Home');
    await expect(splitter).toHaveAttribute(
      'aria-valuenow',
      (await splitter.getAttribute('aria-valuemin')) ?? '',
    );
  }
  await laidOut(win);
}

async function scrollEnds(win: Page, end: boolean) {
  await win.evaluate((end) => {
    for (const el of document.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
      if (['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
        el.scrollTop = end ? el.scrollHeight : 0;
    }
  }, end);
  await laidOut(win);
}

function geometry(win: Page) {
  return win.evaluate(
    ({ controls, lists }) => {
      interface Box {
        left: number;
        top: number;
        right: number;
        bottom: number;
      }
      const meet = (a: Box, b: Box): Box | null => {
        const box = {
          left: Math.max(a.left, b.left),
          top: Math.max(a.top, b.top),
          right: Math.min(a.right, b.right),
          bottom: Math.min(a.bottom, b.bottom),
        };
        return box.right - box.left > 0.5 && box.bottom - box.top > 0.5 ? box : null;
      };
      const seen = (el: Element): Box | null => {
        if (el.getClientRects().length === 0) return null;
        let box: Box | null = meet(el.getBoundingClientRect(), {
          left: 0,
          top: 0,
          right: innerWidth,
          bottom: innerHeight,
        });
        for (let at = el.parentElement; at && box; at = at.parentElement) {
          const s = getComputedStyle(at);
          if (s.visibility === 'hidden' || Number(s.opacity) === 0) return null;
          const r = at.getBoundingClientRect();
          if (s.overflowX !== 'visible')
            box = meet(box, {
              ...box,
              left: r.left + at.clientLeft,
              right: r.left + at.clientLeft + at.clientWidth,
            });
          if (box && s.overflowY !== 'visible')
            box = meet(box, {
              ...box,
              top: r.top + at.clientTop,
              bottom: r.top + at.clientTop + at.clientHeight,
            });
        }
        return box;
      };
      const named = (el: Element) =>
        el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName;
      const faults = new Set<string>();
      const columns = ['column-left', 'column-middle', 'column-right'].map((id) =>
        document.querySelector<HTMLElement>(`[data-testid="${id}"]`),
      );
      const widths = columns.map((el) => el?.getBoundingClientRect().width ?? 0);
      for (const [i, min] of [220, 400, 300].entries())
        if ((widths[i] ?? 0) < min - 0.5)
          faults.add(`column ${String(i)} is below its ${String(min)} px minimum`);
      const separators = [
        ...document.querySelectorAll<HTMLElement>('[role="separator"][aria-orientation="vertical"]'),
      ];
      const allTargets = [...document.querySelectorAll(controls)].flatMap((el) => {
        const box = seen(el);
        return box ? [{ el, box }] : [];
      });
      const bars: { id: string; box: Box; width: number; overflow: number; custom: string }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('*')) {
        const s = getComputedStyle(el);
        if (!['auto', 'scroll'].includes(s.overflowY) || el.scrollHeight <= el.clientHeight + 1 || !seen(el))
          continue;
        const width =
          el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        if (width <= 0) continue;
        const b = el.getBoundingClientRect();
        const right = b.right - parseFloat(s.borderRightWidth);
        // The full track bounds every position of its thumb, including the thumb at both scrolled ends.
        const box = meet(
          {
            left: right - width,
            right,
            top: b.top + el.clientTop,
            bottom: b.top + el.clientTop + el.clientHeight,
          },
          { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
        );
        if (box)
          bars.push({
            id: named(el),
            box,
            width,
            overflow: el.scrollHeight - el.clientHeight,
            custom: s.scrollbarWidth,
          });
      }
      const fixture = lists.flatMap((id) => {
        const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        return el && el.getClientRects().length > 0
          ? [
              {
                id,
                overflow: el.scrollHeight - el.clientHeight,
                bar: bars.find((b) => b.id === id)?.width ?? 0,
              },
            ]
          : [];
      });
      for (const s of separators) {
        const name = named(s);
        const r = s.getBoundingClientRect();
        if (r.width < 24 || r.height < 24)
          faults.add(`${name}: target ${r.width.toFixed(1)} x ${r.height.toFixed(1)} is below 24 x 24`);
        const before = s.previousElementSibling?.getBoundingClientRect();
        const after = s.nextElementSibling?.getBoundingClientRect();
        if (
          !before ||
          !after ||
          Math.abs(r.left - (before.right - 4)) > 0.5 ||
          Math.abs(r.right - after.left) > 0.5 ||
          Math.abs(after.left - before.right - 20) > 0.5
        )
          faults.add(`${name}: target must occupy its 20 px gap plus the preceding protected 4 px`);
        for (let y = r.top + 4; y <= r.bottom - 4; y += 8)
          for (const x of [r.left + 0.5, (r.left + r.right) / 2, r.right - 0.5]) {
            const hit = document.elementFromPoint(x, y);
            if (!hit || !(hit === s || s.contains(hit)))
              faults.add(
                `${name}: pointer edge at ${x.toFixed(1)},${y.toFixed(1)} lands on ${hit ? named(hit) : 'nothing'}`,
              );
          }
        for (const { el, box } of allTargets)
          if (el !== s && !s.contains(el) && meet(r, box))
            faults.add(`${name}: target overlaps ${named(el)}`);
        for (const bar of bars)
          if (meet(r, bar.box))
            faults.add(
              `${name}: target overlaps customized ${bar.id} track/thumb (${bar.width.toFixed(1)} px)`,
            );
      }
      const netGaps = separators.reduce(
        (sum, el) =>
          sum +
          el.getBoundingClientRect().width +
          parseFloat(getComputedStyle(el).marginLeft) +
          parseFloat(getComputedStyle(el).marginRight),
        0,
      );
      if (Math.abs(widths.reduce((sum, width) => sum + width, 0) + netGaps - innerWidth) > 1)
        faults.add('columns and splitter gaps do not fill the window');
      for (const el of columns)
        if (el && el.scrollWidth > el.clientWidth + 1) faults.add(`${named(el)} scrolls sideways`);
      return { faults: [...faults], fixture, bars, measured: separators.length, widths, netGaps };
    },
    { controls: CONTROLS, lists: LISTS },
  );
}

// ---- G4MAC 1 PX PROBE: CI-only diagnostic, NEVER MERGED --------------------------------------------------------------
// On playlist-tree only, from just before the track click to the end of the jump's check, it records: every scroll
// write made from script on the list (scrollTop =, scrollTo, scroll, scrollBy) or inside it (scrollIntoView, focus),
// each with its caller's stack; every scroll, scrollend, pointer, mouse, wheel and focus event on the list; long
// animation frames; and the list's geometry. The test's own checked jump must appear in it as a WRITE (a positive
// control). On a failed jump it then runs E1 (jump again), E3 (script moves it to 179, then jumps) and
// E2 (the wheel to the top, then as E3), and adds everything to the failure. Passing jumps at 1024 x 645 normal (the
// failing step, and the same step under the next look) print one [g4probe] line with E3 only (a jump from 0 to 0 moves
// nothing, so E1 says nothing there). E3 may leave the list at 1 px; the thumb drag after it only needs scrollTop > 0.
interface G4Probe {
  phase: string;
  log: string[];
  loaf: string[];
  moves: number;
  active: boolean;
  restore: () => void;
}
type G4Globals = typeof globalThis & { g4probe?: G4Probe };
const G4_PASS_LINES = /^follow\/(light|dark) 1024x645 normal$/u;

async function g4Start(list: Locator): Promise<void> {
  await list.evaluate((el) => {
    const g = globalThis as G4Globals;
    g.g4probe?.restore();
    const t0 = performance.now();
    const ms = () => String(Math.round((performance.now() - t0) * 10) / 10);
    const p: G4Probe = {
      phase: 'track',
      log: [],
      loaf: [],
      moves: 0,
      active: true,
      restore: () => undefined,
    };
    const short = (s: string) =>
      s
        .trim()
        .replace(/^at /u, '')
        .replace(/[a-z-]+:\/\/[^\s)]*\/([^/\s)]+)/gu, '$1');
    const note = (what: string) => {
      if (!p.active) return;
      const stack = (new Error().stack ?? '').split('\n').slice(2, 9).map(short);
      p.log.push(`${ms()} [${p.phase}] WRITE ${what} @ ${stack.join(' < ')}`);
    };
    const named = (n: Element | null) =>
      n
        ? `${n.tagName.toLowerCase()}${n.getAttribute('data-testid') ? `#${n.getAttribute('data-testid') ?? ''}` : ''}${n.getAttribute('aria-label') ? `[${n.getAttribute('aria-label') ?? ''}]` : ''}`
        : 'none';
    const restores: (() => void)[] = [];
    const proto = Element.prototype as unknown as Record<string, ((...a: unknown[]) => unknown) | undefined>;
    for (const name of ['scrollTo', 'scroll', 'scrollBy', 'scrollIntoView', 'scrollIntoViewIfNeeded']) {
      const was = proto[name];
      if (typeof was !== 'function') continue;
      const inside = name.startsWith('scrollInto');
      proto[name] = function (this: Element, ...args: unknown[]) {
        if (inside ? el.contains(this) : this === el)
          note(`${name}(${JSON.stringify(args)}) on ${named(this)}`);
        return was.apply(this, args);
      };
      restores.push(() => {
        proto[name] = was;
      });
    }
    // scrollTop on this list itself: an own accessor that hands every read and write to Element's own.
    Object.defineProperty(el, 'scrollTop', {
      configurable: true,
      get: () => Reflect.get(Element.prototype, 'scrollTop', el),
      set: (v: number) => {
        note(`scrollTop = ${String(v)}`);
        Reflect.set(Element.prototype, 'scrollTop', v, el);
      },
    });
    restores.push(() => {
      Reflect.deleteProperty(el, 'scrollTop');
    });
    const html = HTMLElement.prototype as unknown as Record<
      string,
      ((this: HTMLElement, options?: FocusOptions) => void) | undefined
    >;
    const focus = html['focus'];
    if (typeof focus === 'function') {
      html['focus'] = function (this: HTMLElement, options?: FocusOptions) {
        if (el.contains(this)) note(`focus(${JSON.stringify(options ?? {})}) on ${named(this)}`);
        focus.call(this, options);
      };
      restores.push(() => {
        html['focus'] = focus;
      });
    }
    const types = [
      'scroll',
      'scrollend',
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'gotpointercapture',
      'lostpointercapture',
      'mousedown',
      'mousemove',
      'mouseup',
      'click',
      'wheel',
      'focus',
      'blur',
    ];
    const seen = (e: Event) => {
      if (!p.active) return;
      if (e.type === 'pointermove' || e.type === 'mousemove') {
        p.moves++;
        if (p.moves > 6) return;
      }
      const at =
        e instanceof MouseEvent
          ? ` ${String(e.clientX)},${String(e.clientY)} b${String(e.buttons)}${e.defaultPrevented ? ' prevented' : ''}`
          : '';
      const where = e.type === 'scroll' || e.type === 'scrollend' ? ` top=${String(el.scrollTop)}` : '';
      p.log.push(`${ms()} [${p.phase}] ${e.type}${at}${where}`);
    };
    for (const type of types) el.addEventListener(type, seen, { capture: true, passive: true });
    restores.push(() => {
      for (const type of types) el.removeEventListener(type, seen, { capture: true });
    });
    try {
      interface Loaf {
        startTime: number;
        duration: number;
        scripts?: { invoker?: string; sourceFunctionName?: string; sourceURL?: string; duration?: number }[];
      }
      const observer = new PerformanceObserver((entries) => {
        for (const entry of entries.getEntries() as unknown as Loaf[]) {
          if (!p.active || p.loaf.length >= 40) return;
          const s = [...(entry.scripts ?? [])].sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))[0];
          const who = s
            ? ` ${s.invoker ?? ''} ${s.sourceFunctionName ?? ''} ${(s.sourceURL ?? '').split('/').pop() ?? ''}`
            : '';
          p.loaf.push(
            `${String(Math.round(entry.startTime - t0))}+${String(Math.round(entry.duration))}${who}`,
          );
        }
      });
      observer.observe({ type: 'long-animation-frame', buffered: false });
      restores.push(() => {
        observer.disconnect();
      });
    } catch {
      p.loaf.push('(no long-animation-frame)');
    }
    const h = (el as HTMLElement).clientHeight;
    p.log.push(
      `0 [start] dpr=${String(devicePixelRatio)} clientHeight=${String(h)} (mod 8: ${String(h % 8)}) scrollHeight=${String(el.scrollHeight)} page=0.875*h=${String(0.875 * h)} top=${String(el.scrollTop)} overflowAnchor=${getComputedStyle(el).overflowAnchor} active=${named(document.activeElement)} capture1=${String(el.hasPointerCapture(1))}`,
    );
    p.restore = () => {
      p.active = false;
      for (const undo of restores.reverse()) undo();
    };
    g.g4probe = p;
  });
}

async function g4Read(list: Locator): Promise<string> {
  const text = await list.evaluate((el) => {
    const p = (globalThis as G4Globals).g4probe;
    if (!p) return '(no probe)';
    const named = (n: Element | null) =>
      n
        ? `${n.tagName.toLowerCase()}${n.getAttribute('data-testid') ? `#${n.getAttribute('data-testid') ?? ''}` : ''}`
        : 'none';
    return `${p.log.join(' | ')} || now top=${String(el.scrollTop)} active=${named(document.activeElement)} capture1=${String(el.hasPointerCapture(1))} moves=${String(p.moves)} || long frames: ${p.loaf.join(', ') || 'none'}`;
  });
  return text.length > 9000 ? `${text.slice(0, 9000)} …(cut)` : text;
}

/** Jump to 0 from script (after first moving the list to `from` from script and waiting 6 frames, when given). */
async function g4Jump(list: Locator, phase: string, from: number | null): Promise<string> {
  return list.evaluate(
    (el, { phase, from }) =>
      new Promise<string>((resolve) => {
        const p = (globalThis as G4Globals).g4probe;
        const go = () => {
          if (p) p.phase = phase;
          const start = el.scrollTop;
          el.scrollTo({ top: 0, behavior: 'instant' });
          const tops: string[] = [`from ${String(start)}`];
          let n = 0;
          let last = -1;
          const tick = () => {
            if (el.scrollTop !== last) {
              last = el.scrollTop;
              tops.push(`frame ${String(n)}: ${String(last)}`);
            }
            if (++n < 40) requestAnimationFrame(tick);
            else resolve(`${phase} ${tops.join(', ')}`);
          };
          requestAnimationFrame(tick);
        };
        if (from === null) {
          go();
          return;
        }
        if (p) p.phase = `${phase}-away`;
        el.scrollTop = from;
        let k = 0;
        const wait = () => {
          if (++k < 6) requestAnimationFrame(wait);
          else go();
        };
        requestAnimationFrame(wait);
      }),
    { phase, from },
  );
}

/** The failed jump's probe: E1, E3, then the wheel to the top and E2. */
async function g4Failed(win: Page, list: Locator): Promise<string> {
  const before = await g4Read(list);
  const e1 = await g4Jump(list, 'E1', null);
  const e3 = await g4Jump(list, 'E3', 179);
  await list.evaluate(() => {
    const p = (globalThis as G4Globals).g4probe;
    if (p) p.phase = 'E2-wheel';
  });
  await win.mouse.wheel(0, -4000);
  const wheel = await list.evaluate(
    (el) =>
      new Promise<string>((resolve) => {
        const start = performance.now();
        let last = el.scrollTop;
        let still = 0;
        const frame = () => {
          if (el.scrollTop === last) still++;
          else [last, still] = [el.scrollTop, 0];
          if ((still < 3 || el.scrollTop !== 0) && performance.now() - start < 3_000) {
            requestAnimationFrame(frame);
            return;
          }
          resolve(
            `wheel to ${String(el.scrollTop)} after ${String(Math.round(performance.now() - start))} ms`,
          );
        };
        requestAnimationFrame(frame);
      }),
  );
  const e2 = await g4Jump(list, 'E2', 179);
  const after = await g4Read(list);
  return `\n[g4probe] RECORD AT FAILURE: ${before}\n[g4probe] ${e1}\n[g4probe] ${e3}\n[g4probe] ${wheel}\n[g4probe] ${e2}\n[g4probe] RECORD AFTER: ${after.slice(Math.max(0, after.length - 3000))}`;
}
// ---- end of the probe's helpers ---------------------------------------------------------------------------------------

async function scrollbarClicks(win: Page, where: string) {
  const ids = await win.evaluate(
    (ids) =>
      ids.filter((id) => (document.querySelector(`[data-testid="${id}"]`)?.getClientRects().length ?? 0) > 0),
    LISTS,
  );
  expect(ids, 'one overflowing left list and one overflowing middle list').toHaveLength(2);
  for (const id of ids) {
    const list = win.getByTestId(id);
    const before = await Promise.all(
      LABELS.map((name) => win.getByRole('separator', { name, exact: true }).getAttribute('aria-valuenow')),
    );
    const track = await list.evaluate((el) => {
      if (!(el instanceof HTMLElement)) throw new Error('No HTML scrollbar host');
      el.scrollTo({ top: 0, behavior: 'instant' });
      const s = getComputedStyle(el);
      const width =
        el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
      const b = el.getBoundingClientRect();
      return width > 0
        ? {
            x: b.right - parseFloat(s.borderRightWidth) - width / 2,
            y: b.top + el.clientTop + el.clientHeight * 0.8,
          }
        : null;
    });
    if (track) {
      await laidOut(win);
      const atTrack = await win.evaluate(({ x, y }) => {
        const hit = document.elementFromPoint(x, y);
        return {
          hit: hit?.getAttribute('data-testid') ?? hit?.tagName,
          width: innerWidth,
          height: innerHeight,
          ratio: devicePixelRatio,
          scale: visualViewport?.scale,
        };
      }, track);
      await list.evaluate((el) => {
        (el as HTMLElement).dataset['ui1ScrollEnded'] = 'false';
        el.addEventListener(
          'scrollend',
          () => {
            (el as HTMLElement).dataset['ui1ScrollEnded'] = 'true';
          },
          { once: true },
        );
      });
      // G4MAC PROBE (never merged): record from here, on the left list only.
      const probe = id === 'playlist-tree';
      if (probe) await g4Start(list);
      await win.mouse.move(track.x, track.y);
      await win.mouse.click(track.x, track.y);
      await expect
        .poll(
          () => list.evaluate((el) => el.scrollTop),
          `${where}: ${id}: track click scrolls its own list at ${JSON.stringify({ track, atTrack })}`,
        )
        .toBeGreaterThan(0);
      await expect(
        list,
        `${where}: native track scroll has finished before measuring its thumb`,
      ).toHaveAttribute('data-ui1-scroll-ended', 'true');
      // scrollend can come before the track scroll's last update reaches the list. gate4's macOS run 46978121290 left
      // playlist-tree at 1 px after a jump made then. So jump only once the list's own scroll is quiet: three drawn
      // frames in a row with no scroll event and the same scrollTop. Then the one jump must hold at 0.
      const quiet = await list.evaluate(
        (el) =>
          new Promise<{ still: boolean; seen: string[] }>((resolve) => {
            const p = (globalThis as G4Globals).g4probe;
            if (p) p.phase = 'quiet';
            const start = performance.now();
            const seen: string[] = [];
            const onScroll = () =>
              seen.push(`${String(Math.round(performance.now() - start))} ms: ${String(el.scrollTop)}`);
            el.addEventListener('scroll', onScroll);
            let last = el.scrollTop;
            let events = 0;
            let still = 0;
            const frame = () => {
              if (el.scrollTop === last && seen.length === events) still++;
              else [last, events, still] = [el.scrollTop, seen.length, 0];
              if (still < 3 && performance.now() - start < 5_000) {
                requestAnimationFrame(frame);
                return;
              }
              el.removeEventListener('scroll', onScroll);
              resolve({ still: still >= 3, seen });
            };
            requestAnimationFrame(frame);
          }),
      );
      expect(
        quiet.still,
        `${where}: ${id}: the track scroll goes quiet (scrolls: ${quiet.seen.join(', ')})`,
      ).toBe(true);
      await list.evaluate((el) => {
        const seen: string[] = [];
        const start = performance.now();
        const onScroll = () =>
          seen.push(`${String(Math.round(performance.now() - start))} ms: ${String(el.scrollTop)}`);
        el.addEventListener('scroll', onScroll);
        (window as unknown as { ui1Jump?: { seen: string[]; off: () => void } }).ui1Jump = {
          seen,
          off: () => el.removeEventListener('scroll', onScroll),
        };
        const p = (globalThis as G4Globals).g4probe;
        if (p) p.phase = 'jump';
        el.scrollTo({ top: 0, behavior: 'instant' });
        if (p) p.phase = 'after';
      });
      // Read after two drawn frames; anything that moves the list after the jump is in the message.
      try {
        await expect
          .poll(
            () =>
              list.evaluate(
                (el) =>
                  new Promise<number | string>((resolve) =>
                    requestAnimationFrame(() =>
                      requestAnimationFrame(() => {
                        const jump = (window as unknown as { ui1Jump?: { seen: string[] } }).ui1Jump;
                        resolve(
                          el.scrollTop === 0
                            ? 0
                            : `${String(el.scrollTop)} (scrolls since the jump: ${jump?.seen.join(', ') ?? '?'})`,
                        );
                      }),
                    ),
                  ),
              ),
            `${where}: ${id}: one jump to the top holds (scrolls before it: ${quiet.seen.join(', ') || 'none'})`,
          )
          .toBe(0);
      } catch (error) {
        if (!probe) throw error;
        const said = await g4Failed(win, list);
        throw new Error(`${error instanceof Error ? error.message : String(error)}${said}`, { cause: error });
      }
      if (probe && G4_PASS_LINES.test(where)) {
        const record = await g4Read(list);
        const e3 = await g4Jump(list, 'E3', 179);
        console.log(`[g4probe] PASS ${where}: ${record} || ${e3}`);
      }
      if (probe) await list.evaluate(() => (globalThis as G4Globals).g4probe?.restore());
      await list.evaluate(() => (window as unknown as { ui1Jump?: { off: () => void } }).ui1Jump?.off());
      await laidOut(win);
      const thumb = await list.evaluate((el) => {
        if (!(el instanceof HTMLElement)) throw new Error('No HTML scrollbar host');
        const s = getComputedStyle(el);
        const width =
          el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        const b = el.getBoundingClientRect();
        return {
          x: b.right - parseFloat(s.borderRightWidth) - width / 2,
          y:
            b.top +
            el.clientTop +
            Math.max(width * 1.5, Math.min(40, (el.clientHeight * el.clientHeight) / el.scrollHeight / 2)),
          top: el.scrollTop,
          height: el.clientHeight,
          total: el.scrollHeight,
          to: b.top + el.clientTop + el.clientHeight * 0.7,
        };
      });
      await win.mouse.move(thumb.x, thumb.y);
      await win.mouse.down();
      await win.mouse.move(thumb.x, thumb.to, { steps: 6 });
      await win.mouse.up();
      await expect
        .poll(
          () => list.evaluate((el) => el.scrollTop),
          `${where}: ${id}: thumb drag scrolls its own list ${JSON.stringify(thumb)}`,
        )
        .toBeGreaterThan(0);
      expect(
        await Promise.all(
          LABELS.map((name) =>
            win.getByRole('separator', { name, exact: true }).getAttribute('aria-valuenow'),
          ),
        ),
        `${id}: track/thumb must not resize a column`,
      ).toEqual(before);
    }
  }
}

for (const simple of [false, true]) {
  for (const tool of simple ? [EXPECTED_LIVE_TOOLS[0]] : EXPECTED_LIVE_TOOLS)
    test(`${simple ? 'Simple' : 'Pro'}, ${tool.name} selected: overflowing columns retain 24 px splitters and separate row, scrollbar track and thumb targets at all three sizes`, async () => {
      const info = test.info();
      test.setTimeout(240_000);
      const { app } = await launchApp(OWN_APPEARANCE);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await overflowing(win);
        const measurements: unknown[] = [];
        for (const [id, source] of [
          ['follow', 'light'],
          ['follow', 'dark'],
          ['black', null],
          ['white', null],
          ['dhaja', null],
          ['tiranga', null],
        ] as const) {
          await look(app, win, id, source);
          if (simple) {
            await chooseMenuItem(app, 'switch-mode');
            await expect(win.getByTestId('simple-mode')).toBeVisible();
            await win
              .getByTestId('playlist-node')
              .filter({ hasText: /^Placeholder target 01/u })
              .click();
            await expect(win.getByTestId('playlist-items').getByTestId('slide-thumb')).toHaveCount(48);
          }
          await selectLiveTool(win, tool.id);
          for (const size of SIZES) {
            await sizeColumns(app, win, size);
            for (const preference of ['normal', 'reduced-off', 'forced'] as const) {
              await win.emulateMedia({
                forcedColors: preference === 'forced' ? 'active' : 'none',
                reducedMotion: preference === 'reduced-off' ? 'reduce' : 'no-preference',
              });
              await win.evaluate(
                (off) => (globalThis as PageGlobals).drashti.appearance.setMotion(off ? 'off' : 'calm'),
                preference === 'reduced-off',
              );
              for (const end of [false, true]) {
                await scrollEnds(win, end);
                const got = await geometry(win);
                const where = `${id}/${source ?? 'named'} ${String(size.width)}x${String(size.height)} ${preference} ${end ? 'end' : 'top'}`;
                measurements.push({ where, ...got });
                expect(got.fixture, `${where}: exactly two fixture lists`).toHaveLength(2);
                expect(
                  got.fixture.every((f) => f.overflow > 0),
                  `${where}: both lists genuinely overflow`,
                ).toBe(true);
                expect(
                  got.fixture.every((f) => f.bar > 0),
                  `${where}: customized scrollbar tracks/thumbs are visible (native product style on Windows): ${JSON.stringify(got.fixture)}`,
                ).toBe(true);
                expect(got.measured, `${where}: both separators`).toBe(2);
                expect(got.faults, `${where}: ${JSON.stringify(got)}`).toEqual([]);
              }
              await scrollbarClicks(
                win,
                `${id}/${source ?? 'named'} ${String(size.width)}x${String(size.height)} ${preference}`,
              );
            }
          }
        }
        await info.attach('splitter-scrollbar-geometry', {
          body: JSON.stringify(measurements, null, 2),
          contentType: 'application/json',
        });
        await win.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
        await win
          .locator('[data-testid=slide-list], [data-testid=playlist-items]')
          .evaluate((el) => (el.scrollTop = 0));
        await laidOut(win);
        const row = win
          .locator('[data-testid=slide-list], [data-testid=playlist-items]')
          .getByTestId('slide-thumb')
          .first();
        const box = await row.boundingBox();
        if (!box) throw new Error('No slide row');
        // Locator click positions start inside the border; a DOMRect starts outside it. Use the actual border edge.
        await win.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
        await expect(row).toHaveAttribute('aria-current', 'true');
      } finally {
        await app.close();
      }
    });
}

test('both column splitters retain edge drag, arrows, Shift, Home/End and Enter/double-click reset with their original minima and maximum LIVE width', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of SIZES) {
      await sizeColumns(app, win, size);
      for (const [index, name] of LABELS.entries()) {
        const splitter = win.getByRole('separator', { name, exact: true });
        await least(win);
        const min = Number(await splitter.getAttribute('aria-valuemin'));
        const max = Math.min(index === 0 ? 520 : 620, size.width - 400 - (index === 0 ? 300 : 220) - 40);
        await expect(splitter).toHaveAttribute('aria-valuemax', String(max));
        const more = index === 0 ? 'ArrowRight' : 'ArrowLeft';
        await splitter.press(more);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.min(max, min + 16)));
        await splitter.press(`Shift+${more}`);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.min(max, min + 80)));
        await splitter.press('End');
        await expect(splitter).toHaveAttribute('aria-valuenow', String(max));
        await splitter.press('Enter');
        await expect(splitter).toHaveAttribute(
          'aria-valuenow',
          String(Math.min(max, index === 0 ? 300 : 380)),
        );
        for (const edge of [0.5, 23.5]) {
          await least(win);
          const box = await splitter.boundingBox();
          if (!box) throw new Error(`No ${name}`);
          await win.mouse.move(box.x + edge, box.y + box.height / 2);
          await win.mouse.down();
          await win.mouse.move(box.x + edge + (index === 0 ? 16 : -16), box.y + box.height / 2, { steps: 4 });
          await win.mouse.up();
          await expect(splitter, `${name}: drag from its ${String(edge)} px edge`).toHaveAttribute(
            'aria-valuenow',
            String(Math.min(max, min + 16)),
          );
        }
        await splitter.press('Home');
        await splitter.dblclick();
        await expect(splitter).toHaveAttribute(
          'aria-valuenow',
          String(Math.min(max, index === 0 ? 300 : 380)),
        );
      }
      if (size.width >= 1280)
        await expect(win.getByRole('separator', { name: LABELS[1], exact: true })).toHaveAttribute(
          'aria-valuemax',
          '620',
        );
    }
  } finally {
    await app.close();
  }
});
