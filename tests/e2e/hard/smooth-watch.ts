import type { Page } from '@playwright/test';
import { letTimePass } from '../helpers/helpers';

/*
 * alpha.31, "smooth in everything": what a real page draws after a real press, frame by frame. A watch is put on one
 * thing (or, for what a press opens, on the whole page) just before the pointer acts, and read back after it.
 */

/** What one watch saw. Times are milliseconds from the pointer's own event. */
export interface Seen {
  /** The first frame drawn differently, and the last: how soon it answers and when it has settled. */
  first: number | null;
  last: number | null;
  /** The style properties that differed. */
  changed: string[];
  /** Every animation or transition that ran: what it is on, the properties, its time and curve. */
  moves: string[];
  /** The time between one frame and the next: the longest, and how many were more than half a frame late. */
  worstFrame: number;
  late: number;
  frames: number;
}

/** Put the watcher in the page (again after a page load; a second time does nothing). */
export async function installWatch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { smooth31?: unknown };
    if (w.smooth31) return;
    const PAINT = [
      'color',
      'backgroundColor',
      'backgroundImage',
      'backgroundPosition',
      'borderTopColor',
      'borderLeftColor',
      'boxShadow',
      'opacity',
      'transform',
      'translate',
      'rotate',
      'scale',
      'filter',
      'clipPath',
      'width',
      'height',
      'outlineStyle',
      'textDecorationLine',
    ] as const;
    const nodesOf = (el: Element) => [el, ...el.querySelectorAll('*')].slice(0, 60);
    /** Every painted property of a control and all inside it, its ::before and ::after too. */
    const look = (el: Element): Map<string, string> => {
      const out = new Map<string, string>();
      nodesOf(el).forEach((node, i) => {
        for (const pseudo of ['', '::before', '::after']) {
          const s = getComputedStyle(node, pseudo || undefined);
          if (pseudo && s.content === 'none') continue;
          for (const p of PAINT) out.set(`${String(i)}${pseudo}|${p}`, s[p]);
        }
      });
      const box = el.getBoundingClientRect();
      out.set('0|box', [box.x, box.y, box.width, box.height].map((n) => n.toFixed(2)).join(' '));
      return out;
    };
    const name = (el: Element | null | undefined): string => {
      if (!el) return '?';
      const data = [...el.attributes].find((a) => /^data-(?!testid)/u.test(a.name) && a.name.length < 34);
      return (
        el.getAttribute('data-testid') ??
        (el.getAttribute('role') ? `${el.localName}[${el.getAttribute('role') ?? ''}]` : null) ??
        (data ? `${el.localName}[${data.name}]` : el.localName)
      );
    };
    const describe = (a: Animation): string => {
      const effect = a.effect as KeyframeEffect | null;
      const t = effect?.getTiming();
      const frames = effect?.getKeyframes() ?? [];
      const props = [
        ...new Set(
          frames.flatMap((f) =>
            Object.keys(f).filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)),
          ),
        ),
      ];
      const ease = t?.easing === 'linear' && frames[0]?.easing ? frames[0].easing : t?.easing;
      return `${name(effect?.target)}${effect?.pseudoElement ?? ''}: ${props.join('+')} ${String(t?.duration)}ms${t?.delay ? ` after ${String(t.delay)}ms` : ''} ${String(ease)}`;
    };
    /** What goes on by itself (LIVE's aura breathes over 2.6 s, a spinner turns): no answer to a press. */
    const ambient = (a: Animation) => {
      const t = a.effect?.getTiming();
      return t?.iterations === Infinity || Number(t?.duration) >= 1000;
    };
    interface Run {
      at: number | null;
      stop: () => unknown;
    }
    let run: Run | null = null;
    /** Watch `el` (null: the whole page, by what is added, taken away or set moving) from the next `event`. */
    const start = (el: Element | null, event: string) => {
      const before = el ? look(el) : null;
      const times: number[] = [];
      const moves = new Set<string>();
      const known = new Set(document.getAnimations());
      const changed = new Set<string>();
      let last = before;
      let first: number | null = null;
      let latest: number | null = null;
      let dirty = false;
      let going = true;
      const mine: Run = { at: null, stop: () => null };
      const heard = (e: Event) => {
        mine.at ??= e.timeStamp;
      };
      addEventListener(event, heard, { capture: true, once: true });
      const observer = new MutationObserver(() => {
        dirty = true;
      });
      if (!el)
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['aria-selected', 'aria-expanded', 'aria-checked', 'open', 'data-leaving-host'],
        });
      const tick = (now: number) => {
        if (!going) return;
        times.push(now);
        if (mine.at !== null) {
          for (const a of document.getAnimations())
            if (!known.has(a)) {
              known.add(a);
              const target = (a.effect as KeyframeEffect | null)?.target;
              if (!ambient(a) && (!el || (target && el.contains(target)))) moves.add(describe(a));
            }
          if (el?.isConnected && last) {
            const next = look(el);
            let differs = false;
            for (const [key, value] of next)
              if (last.get(key) !== value) {
                differs = true;
                changed.add(key.split('|')[1] ?? key);
              }
            if (differs) {
              first ??= now - mine.at;
              latest = now - mine.at;
            }
            last = next;
          } else if (!el) {
            const moving = document.getAnimations().some((a) => a.playState === 'running' && !ambient(a));
            if (dirty) first ??= now - mine.at;
            if (dirty || moving) latest = now - mine.at;
            dirty = false;
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      mine.stop = () => {
        going = false;
        observer.disconnect();
        removeEventListener(event, heard, true);
        const from = mine.at ?? 0;
        const gaps = times
          .slice(1)
          .map((t, i) => ({ t, gap: t - (times[i] ?? t) }))
          .filter(({ t }) => t >= from);
        const sorted = gaps.map((g) => g.gap).sort((a, b) => a - b);
        const period = sorted[Math.floor(sorted.length / 4)] ?? 16.7;
        const round = (n: number | null) => (n === null ? null : Math.round(n));
        return {
          first: round(first),
          last: round(latest),
          changed: [...changed],
          moves: [...moves],
          worstFrame: Math.round(Math.max(0, ...sorted)),
          late: gaps.filter((g) => g.gap > period * 1.5).length,
          frames: gaps.length,
        };
      };
      run = mine;
    };
    (window as unknown as { smooth31: unknown }).smooth31 = {
      start,
      stop: () => {
        const r = run?.stop();
        run = null;
        return r;
      },
    };
  });
}

type Watched = typeof globalThis & {
  smooth31: { start: (el: Element | null, event: string) => void; stop: () => Seen };
};

/** What the control `at` (an index the page marked with data-smooth31) or the whole page does for one real event. */
export async function watch(
  page: Page,
  mark: string | null,
  event: string,
  act: () => Promise<void>,
  ms: number,
): Promise<Seen> {
  await page.evaluate(
    ([m, e]) => {
      const el = m === null ? null : document.querySelector(`[data-smooth31="${m}"]`);
      (globalThis as Watched).smooth31.start(el, e);
    },
    [mark, event] as const,
  );
  await act();
  return page.evaluate(
    (wait) =>
      new Promise<Seen>((done) => {
        setTimeout(() => {
          done((globalThis as Watched).smooth31.stop());
        }, wait);
      }),
    ms,
  );
}

/** One kind of control in what is on screen now: controls drawn by the same classes are one kind. */
export interface Kind {
  mark: string;
  what: string;
  role: string;
  show: boolean;
  drag: boolean;
  x: number;
  y: number;
}

/** Every kind of thing one can press on screen now, each marked, that `skip` has not seen yet. */
export async function kindsOnScreen(
  page: Page,
  skip: readonly string[],
  within?: string,
): Promise<{ key: string; kind: Kind }[]> {
  return page.evaluate(
    ([known, zone]) => {
      const seen = new Set(known);
      const out: { key: string; kind: Kind }[] = [];
      const all = document.querySelectorAll<HTMLElement>(
        'button, [role="button"], [role="tab"], [role="switch"], [role="option"], [role^="menuitem"], [role="slider"], [role="separator"][tabindex], input, select, textarea, summary, a[href], [draggable="true"]',
      );
      for (const el of all) {
        const box = el.getBoundingClientRect();
        if (box.width < 4 || box.height < 4) continue;
        if (zone !== undefined && !el.closest(zone)) continue;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const top = document.elementFromPoint(x, y);
        if (!top || !(el === top || el.contains(top) || top.contains(el))) continue;
        if (el.matches(':disabled, [aria-disabled="true"]') || el.closest('[inert]')) continue;
        const role =
          el.getAttribute('role') ??
          (el.localName === 'input' ? `input ${el.getAttribute('type') ?? 'text'}` : el.localName);
        const show = el.closest('[data-show-control]') !== null;
        const state = ['aria-checked', 'aria-selected', 'aria-current', 'aria-pressed', 'aria-expanded']
          .map((a) => el.getAttribute(a) ?? '')
          .join();
        const inside = [...el.children].map((c) => c.localName).join('');
        const key = `${role}|${el.className}|${String(show)}|${state}|${inside}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const mark = String(known.length + out.length);
        el.dataset['smooth31'] = mark;
        const words = (el.getAttribute('aria-label') ?? el.textContent)
          .trim()
          .replace(/\s+/gu, ' ')
          .slice(0, 40);
        const id = el.getAttribute('data-testid');
        out.push({
          key,
          kind: {
            mark,
            what: `${words || '(no words)'}${id ? ` · ${id}` : ''}${el.dataset['variant'] ? ` · ${el.dataset['variant']}` : ''}`,
            role,
            show,
            drag: el.closest('[draggable="true"]') !== null,
            x,
            y,
          },
        });
      }
      return out;
    },
    [skip, within] as const,
  );
}

/**
 * `press` twice, the second time 90 ms after the first, with where `paint` is drawn read at every frame: the longest
 * step it made from one frame to the next, and the farthest it got from where it began. A step near the whole way is a
 * jump.
 */
export async function turnedBack(
  page: Page,
  paint: string,
  press: () => Promise<void>,
): Promise<{ step: number; way: number }> {
  await page.evaluate((selector) => {
    const w = window as unknown as { smooth31at: number[] };
    const at: number[] = [];
    w.smooth31at = at;
    const until = performance.now() + 900;
    const tick = () => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      if (box) at.push(box.x + box.width / 2);
      if (performance.now() < until) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, paint);
  await press();
  await letTimePass(page, 90, 'it is part-way');
  await press();
  await letTimePass(page, 800, 'it has settled');
  return page.evaluate(() => {
    const at = (window as unknown as { smooth31at: number[] }).smooth31at;
    const from = at[0] ?? 0;
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      step: round(Math.max(0, ...at.slice(1).map((x, i) => Math.abs(x - (at[i] ?? x))))),
      way: round(Math.max(0, ...at.map((x) => Math.abs(x - from)))),
    };
  });
}
