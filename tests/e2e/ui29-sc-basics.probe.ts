import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { letInBeforeStart } from './access';
import { closeLibrary, openLibrary, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/**
 * The review page's BASICS sweep (N/reports/ui29/review/basics-sweep.cjs) found red lines on points 4, 7 and 10 only
 * in its MOCK windows. This probe ports those three measurements to the real built app: the 20 arrangements, at
 * 1024×645 and 1280×720, with English and Gujarati slides, in overlay and classic (11 px, AppKit "Always") scrollbar
 * modes. It measures; it changes no product state beyond opening its own two decks in a private profile.
 *
 * Point 7: every visible control's hit box is at least 24×24, and a single-line control or field sits on the 24/28/32
 *   height tokens. Stacked (icon over name), picture and multi-line controls are listed for review, as the mock's
 *   "(review)" lines were.
 * Point 10: every card in a sideways strip (G, N) sits on whole pixels in place and size; other controls rest on whole
 *   pixels top and height; no text rests under a transform.
 * Point 4: no text is cut by any clipping box, unless a designed ellipsis (text-overflow or a line clamp that hides
 *   whole lines) has its full words on hover; a clamp's visible lines are never cut part-way; the window never scrolls
 *   sideways; only G/N's slide strip may, and then it never scrolls up and down, its scrollbar never covers a card,
 *   the keyboard reaches it and its last card is fully reachable.
 */

const ARRANGEMENTS = [
  ['A', 'console'],
  ['B', 'night'],
  ['C', 'daylight'],
  ['D', 'mirror'],
  ['E', 'slides-first'],
  ['F', 'studio'],
  ['G', 'big-live'],
  ['H', 'cue-list'],
  ['I', 'companion-desk'],
  ['J', 'reading-desk'],
  ['K', 'media-workbench'],
  ['L', 'laptop-deck'],
  ['M', 'lyrics-desk'],
  ['N', 'video-watch'],
  ['O', 'stage-cues'],
  ['P', 'room-to-read'],
  ['Q', 'cross-desk'],
  ['R', 'inner-spine'],
  ['S', 'broadcast-bridge'],
  ['T', 'paired-bays'],
] as const;
const LETTERS = process.env['UI29_SC_BASICS_LETTERS'] ?? 'ABCDEFGHIJKLMNOPQRST';
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;
const MODES = (process.env['UI29_SC_BASICS_SCROLLBARS'] ?? 'overlay,classic').split(',');

const EN_LINES = [
  'Shriji, your grace surrounds us every single morning',
  'Where seva fills the mandir with a quiet joy',
  'and every heart grows lighter in the evening arti',
  'Jay Swaminarayan (softer, the whole sabha sings)',
  'guides us through the darkest night into the dawn',
];
const GU_LINES = [
  'શ્રીજી, તમારી કૃપા દરેક સવારે અમને ઘેરી લે છે',
  'જ્યાં સેવા મંદિરને શાંત આનંદથી ભરી દે છે',
  'અને સાંજની આરતીમાં દરેક હૃદય હળવું થાય છે',
  'જય સ્વામિનારાયણ (ધીમેથી, આખી સભા ગાય છે)',
  'અંધારી રાતમાંથી પ્રભાત સુધી અમને દોરે છે',
];
const DECKS = {
  en: { title: 'Morning sabha · long verses', lines: EN_LINES },
  gu: { title: 'સવારની સભા · લાંબા પદ', lines: GU_LINES },
} as const;
type Lang = keyof typeof DECKS;

const verses = (lines: readonly string[]) =>
  Array.from({ length: 16 }, (_, i) =>
    [0, 1, 2, 3].map((k) => lines[(i + k) % lines.length] ?? '').join('\n'),
  ).join('\n\n');

function appEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  return { ...env, ...extra };
}

interface ProbeRow {
  check: string;
  verdict: 'fail' | 'review' | 'allowed';
  sig: string;
  detail: string;
}
interface ProbeBox {
  family: string;
  sig: string;
  l: number;
  t: number;
  w: number;
  h: number;
}
interface ProbeStrip {
  sig: string;
  clientHeight: number;
  scrollHeight: number;
  clientWidth: number;
  scrollWidth: number;
  gutter: number;
  cards: number;
}
interface ProbeResult {
  rows: ProbeRow[];
  boxes: ProbeBox[];
  strips: ProbeStrip[];
  sideways: number;
  arrangement: string | null;
}

/** Runs in the operator page. Self-contained: Playwright sends its source. */
function measure(): ProbeResult {
  const rows: ProbeRow[] = [];
  const boxes: ProbeBox[] = [];
  const strips: ProbeStrip[] = [];
  const body = document.body;
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const sig = (e: Element | null): string => {
    if (!e || e === body) return 'body';
    const id = e.getAttribute('data-testid');
    if (id) return `${e.tagName.toLowerCase()}[${id}]`;
    const cls = (e.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.');
    const role = e.getAttribute('role');
    return e.tagName.toLowerCase() + (cls ? `.${cls}` : '') + (!cls && role ? `[role=${role}]` : '');
  };
  const path = (e: Element): string => {
    const p: string[] = [];
    let x: Element | null = e;
    for (let i = 0; i < 3 && x && x !== body; i++, x = x.parentElement) p.unshift(sig(x));
    return p.join(' > ');
  };
  const push = (check: string, verdict: ProbeRow['verdict'], e: Element | string, detail: string) =>
    rows.push({ check, verdict, sig: typeof e === 'string' ? e : path(e), detail });
  const shown = (e: Element): boolean => {
    if (e.getClientRects().length === 0) return false;
    const s = getComputedStyle(e);
    if (s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    for (let x: Element | null = e; x && x !== body; x = x.parentElement)
      if ((x as HTMLElement).hidden || getComputedStyle(x).display === 'none') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const picture = '[data-slide-preview], [data-testid="live-preview"], [data-testid="next-preview"]';
  interface TextRect {
    l: number;
    t: number;
    r: number;
    b: number;
    h: number;
    el: Element;
  }
  const textRects = (e: Element, own = false): TextRect[] => {
    const range = document.createRange();
    const out: TextRect[] = [];
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const p = n.parentElement;
      if (!p || (own && p !== e) || !shown(p)) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (r.width > 0.5) out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height, el: p });
    }
    return out;
  };
  const controls = [
    ...document.querySelectorAll(
      'button, input, select, textarea, a[href], [role="button"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((c) => shown(c) && !c.closest('[inert]'));
  const isField = (e: Element) =>
    /^(INPUT|SELECT|TEXTAREA)$/u.test(e.tagName) &&
    !/range|checkbox|radio|color/u.test((e as HTMLInputElement).type || '');
  const kindOf = (c: Element): string => {
    if (
      !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/u.test(c.tagName) &&
      !['button', 'switch', 'tab'].includes(c.getAttribute('role') ?? '')
    )
      return 'region'; // a keyboard-scrollable list or pane, not a control with a height token
    if (c.tagName === 'TEXTAREA') return 'multi-line field';
    if (isField(c)) return 'single-line field';
    const s = getComputedStyle(c);
    if (
      c.matches('[data-testid="slide-thumb"]') ||
      c.querySelector('img, canvas, video, [data-slide-preview]')
    )
      return 'picture';
    if (s.flexDirection.includes('column') || s.display === 'grid') return 'stacked';
    const tr = textRects(c);
    if (tr.length === 0) return c.querySelector('svg') ? 'icon-only' : 'empty';
    if (new Set(tr.map((r) => Math.round(r.t))).size > 1) return 'multi-line';
    return 'single-line';
  };

  // Point 7: hit boxes and height tokens.
  for (const c of controls) {
    const b = c.getBoundingClientRect();
    if (
      (b.width < 23.5 || b.height < 23.5) &&
      !(c.tagName === 'INPUT' && (c as HTMLInputElement).type === 'range')
    )
      push('7 hit target', 'fail', c, `hit box ${round2(b.width)}×${round2(b.height)}`);
    const h = Math.round(b.height * 2) / 2;
    if (![24, 28, 32].includes(h)) {
      const kind = kindOf(c);
      const strict = kind === 'single-line' || kind === 'single-line field' || kind === 'icon-only';
      push('7 heights', strict ? 'fail' : 'review', c, `height ${h} (${kind})`);
    }
  }
  // The families the mock flagged, with their raw boxes.
  const families: [string, string][] = [
    ['tool', '.placed-tool-trigger, .placed-tool-more, [data-testid^="tool-rail-"]'],
    ['wallpaper', '[data-testid="wallpaper-button"], [data-testid="wallpaper-choose"]'],
    ['card', '[data-testid="slide-thumb"]'],
    ['transport', '[data-testid="show-back"], [data-testid="show-next"], [data-testid="show-oops"]'],
    ['frame', '[data-testid="live-preview"], [data-testid="arrangement-next-preview"]'],
    // The empty playlists note, its centred box and its two buttons (the lead's ruling 1 on point 10): where they rest.
    [
      'empty',
      '[aria-label="No playlists yet"], [aria-label="No playlists yet"] > div, [aria-label="No playlists yet"] button',
    ],
  ];
  for (const [family, selector] of families)
    for (const e of document.querySelectorAll(selector)) {
      if (!shown(e) || (e.tagName !== 'BUTTON' && family === 'tool')) continue;
      const r = e.getBoundingClientRect();
      boxes.push({
        family,
        sig: path(e),
        l: round2(r.left),
        t: round2(r.top),
        w: round2(r.width),
        h: round2(r.height),
      });
    }

  // Point 10: whole pixels at rest.
  const fr = (v: number) => Math.abs(v - Math.round(v)) > 0.02;
  const stripOf = (e: Element) => {
    const list = e.closest('[data-testid="slide-list"], [data-testid="slide-rows"]');
    return list && getComputedStyle(list).gridAutoFlow.startsWith('column') ? list : null;
  };
  for (const c of controls) {
    const b = c.getBoundingClientRect();
    const where = `at ${round2(b.left)},${round2(b.top)} size ${round2(b.width)}×${round2(b.height)}`;
    if (c.matches('[data-testid="slide-thumb"]')) {
      if (stripOf(c)) {
        if (fr(b.left) || fr(b.top) || fr(b.width) || fr(b.height))
          push('10 whole pixels', 'fail', c, `strip card ${where}`);
      } else if (fr(b.top) || fr(b.height))
        push('10 whole pixels', 'review', c, `grid card (fluid 1fr) ${where}`);
      continue;
    }
    if (fr(b.top) || fr(b.height)) push('10 whole pixels', 'fail', c, where);
  }
  const leaves = new Set(
    textRects(body)
      .map((r) => r.el)
      .filter((e) => !e.closest(`${picture}, [aria-hidden="true"]`)),
  );
  for (const el of leaves)
    for (let x: Element | null = el; x && x !== body; x = x.parentElement) {
      const t = getComputedStyle(x).transform;
      if (t !== 'none') {
        push('10 whole pixels', 'fail', x, `text under a transform at rest: ${t}`);
        break;
      }
    }

  // Point 4: the window, the sideways strips, then cut words.
  const sideways = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
  if (sideways > 1) push('4 clipping', 'fail', 'window', `window scrolls sideways by ${sideways}px`);
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e);
    if (!/auto|scroll/u.test(s.overflowX) || e.scrollWidth <= e.clientWidth + 1 || !shown(e)) continue;
    const isStrip =
      e.matches('[data-testid="slide-list"], [data-testid="slide-rows"]') &&
      s.gridAutoFlow.startsWith('column');
    if (!isStrip) {
      push('4 clipping', 'fail', e, `horizontal scroll (${e.scrollWidth} > ${e.clientWidth})`);
      continue;
    }
    const r = e.getBoundingClientRect();
    const cards = [...e.querySelectorAll('[data-testid="slide-thumb"]')];
    strips.push({
      sig: path(e),
      clientHeight: e.clientHeight,
      scrollHeight: e.scrollHeight,
      clientWidth: e.clientWidth,
      scrollWidth: e.scrollWidth,
      gutter:
        (e as HTMLElement).offsetHeight -
        e.clientHeight -
        parseFloat(s.borderTopWidth) -
        parseFloat(s.borderBottomWidth),
      cards: cards.length,
    });
    if (e.scrollHeight > e.clientHeight + 1)
      push(
        '4 clipping',
        'fail',
        e,
        `strip also scrolls up and down (${e.scrollHeight} in ${e.clientHeight})`,
      );
    const inner = r.top + e.clientTop + e.clientHeight;
    const under = cards.filter((c) => c.getBoundingClientRect().bottom > inner + 0.5);
    if (under.length)
      push(
        '4 clipping',
        'fail',
        e,
        `strip scrollbar covers ${under.length} card(s) (bottom > ${round2(inner)})`,
      );
    const keys =
      (e as HTMLElement).tabIndex >= 0 || e.querySelector('button, [tabindex]:not([tabindex="-1"])');
    if (!keys) push('4 clipping', 'fail', e, 'strip: nothing in it takes the keyboard');
    const before = e.scrollLeft;
    e.scrollLeft = e.scrollWidth;
    const last = cards.at(-1);
    const right = r.left + e.clientLeft + e.clientWidth;
    if (last && last.getBoundingClientRect().right > right + 0.5)
      push(
        '4 clipping',
        'fail',
        e,
        `strip: last card not fully reachable (${round2(last.getBoundingClientRect().right)} > ${round2(right)})`,
      );
    e.scrollLeft = before;
    push(
      '4 clipping',
      'allowed',
      e,
      `designed sideways strip (${e.scrollWidth} > ${e.clientWidth}), strip checks done`,
    );
  }
  const clipAncestors = (e: Element): Element[] => {
    const out: Element[] = [];
    for (let x: Element | null = e; x && x !== document.documentElement; x = x.parentElement) {
      const s = getComputedStyle(x);
      // A display: contents box has no box of its own, so it clips nothing.
      if (s.display !== 'contents' && /hidden|clip|auto|scroll/u.test(s.overflowX + s.overflowY)) out.push(x);
    }
    return out;
  };
  const norm = (v: string | null | undefined) => (v ?? '').replace(/\s+/gu, ' ').trim();
  // As the mock sweep: the full words in the nearest title or accessible name. Which one is said in the line, since
  // only a title shows on hover.
  const fullOnHover = (el: Element) => {
    const host = el.closest('[title], [aria-label]');
    const words = norm(host?.getAttribute('title')) + ' ' + norm(host?.getAttribute('aria-label'));
    return Boolean(host) && words.includes(norm(el.textContent));
  };
  const hoverSource = (el: Element) =>
    norm(el.closest('[title]')?.getAttribute('title')).includes(norm(el.textContent))
      ? 'in its title'
      : 'in its accessible name only';
  for (const el of leaves) {
    const s0 = getComputedStyle(el);
    if (
      s0.position === 'absolute' &&
      (s0.getPropertyValue('clip') !== 'auto' ||
        ((el as HTMLElement).offsetWidth <= 1 && (el as HTMLElement).offsetHeight <= 1))
    )
      continue; // visually hidden words for screen readers
    const rs = textRects(el, true);
    if (!rs.length) continue;
    const words = `"${norm(el.textContent).slice(0, 28)}"`;
    let reported = false;
    for (const a of clipAncestors(el)) {
      const ab = a.getBoundingClientRect();
      const as = getComputedStyle(a);
      const il = ab.left + a.clientLeft,
        it = ab.top + a.clientTop;
      const ir =
        /auto|scroll/u.test(as.overflowY) || /auto|scroll/u.test(as.overflowX)
          ? il + a.clientWidth
          : ab.right - parseFloat(as.borderRightWidth);
      const ib =
        /auto|scroll/u.test(as.overflowY) || /auto|scroll/u.test(as.overflowX)
          ? it + a.clientHeight
          : ab.bottom - parseFloat(as.borderBottomWidth);
      const cutX = rs.some((r) => r.l < il - 0.5 || r.r > ir + 0.5);
      const cutY = rs.some((r) => r.t < it - 0.5 || r.b > ib + 0.5);
      if ((cutX && /auto|scroll/u.test(as.overflowX)) || (cutY && /auto|scroll/u.test(as.overflowY))) {
        reported = true; // scrolled out of view inside a scroller, not cut
        break;
      }
      // A line's own box (its line-height), not its glyphs' content area, decides whether a whole line shows; the
      // glyphs' spill past a tight line box is listed for review below.
      const lineHeight = parseFloat(s0.lineHeight);
      const lines = rs.map((r) => {
        const mid = (r.t + r.b) / 2;
        const half = Number.isFinite(lineHeight) ? lineHeight / 2 : r.h / 2;
        return { t: mid - half, b: mid + half };
      });
      const lineCut = lines.some((r) => r.t < it - 0.5 || r.b > ib + 0.5);
      if (cutY && !lineCut) {
        const spill = Math.max(...rs.map((r) => Math.max(it - r.t, r.b - ib)));
        push(
          '4 clipping',
          'review',
          el,
          `${words} glyph box spills ${round2(spill)}px past ${a === el ? 'itself' : sig(a)} (line-height ${s0.lineHeight}, glyph box ${round2(rs[0]?.h ?? 0)})`,
        );
        if (!cutX) continue;
      }
      if (cutY && lineCut) {
        const partial = lines.some(
          (r) => (r.t < ib - 0.5 && r.b > ib + 0.5) || (r.t < it - 0.5 && r.b > it + 0.5),
        );
        const past = Math.max(...lines.map((r) => Math.max(r.b - ib, it - r.t)));
        let clamp: Element | null = null;
        for (let x: Element | null = el; x; x = x.parentElement) {
          if (getComputedStyle(x).webkitLineClamp !== 'none') {
            clamp = x;
            break;
          }
          if (x === a) break;
        }
        const lh = rs[0]?.h ?? 0;
        if (clamp && !partial) {
          if (fullOnHover(el))
            push('4 clipping', 'allowed', el, `${words} line clamp, full words ${hoverSource(el)}`);
          else
            push('4 clipping', 'fail', el, `${words} line clamp hides whole lines, full words not on hover`);
        } else
          push(
            '4 clipping',
            'fail',
            el,
            `${words} cut top/bottom by ${a === el ? 'itself' : sig(a)}${partial ? ' part-way' : ''} (line ${round2(lh)} in ${round2(ib - it)}, ${round2(past)}px past)`,
          );
        reported = true;
        break;
      }
      if (cutX) {
        const ellipsis = [el, a].some((x) => getComputedStyle(x).textOverflow === 'ellipsis');
        if (!ellipsis || !fullOnHover(el))
          push(
            '4 clipping',
            'fail',
            el,
            `${words} cut at the side by ${a === el ? 'itself' : sig(a)}${ellipsis ? ' (ellipsis, full words not on hover)' : ' (no ellipsis)'}`,
          );
        else push('4 clipping', 'allowed', el, `${words} ellipsis, full words ${hoverSource(el)}`);
        reported = true;
        break;
      }
    }
    if (!reported && rs.some((r) => r.r > window.innerWidth + 0.5 || r.b > window.innerHeight + 0.5))
      push('4 clipping', 'fail', el, `${words} cut by the window`);
  }
  return {
    rows,
    boxes,
    strips,
    sideways,
    arrangement:
      document.querySelector('[data-testid="arrangement-grid"]')?.getAttribute('data-arrangement') ?? null,
  };
}

async function settle(win: Page) {
  await win.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
  });
}

async function openDeck(win: Page, title: string) {
  const library = await openLibrary(win);
  await library.getByTestId('presentation-row').filter({ hasText: title }).click();
  await closeLibrary(win);
}

for (const mode of MODES) {
  const preference = mode === 'classic' ? 'Always' : 'WhenScrolling';
  test(`real-app BASICS points 4, 7, 10 (${mode} scrollbars)`, async () => {
    test.setTimeout(30 * 60_000);
    const profiles = test.info().outputPath('profiles');
    mkdirSync(profiles, { recursive: true });
    const userData = mkdtempSync(join(profiles, 'profile-'));
    const access = await letInBeforeStart(userData);
    const app = await electron.launch({
      args: [process.env['DRASHTI_E2E_APP_DIR'] ?? '.', '-AppleShowScrollBars', preference],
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
    const cells: (ProbeResult & {
      cell: string;
      letter: string;
      size: string;
      lang: Lang;
      thumbs: number;
    })[] = [];
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      for (const deck of Object.values(DECKS)) {
        const made = await win.evaluate(
          async ([title, words]) => (globalThis as PageGlobals).drashti.library.newFromWords(title, words),
          [deck.title, verses(deck.lines)] as const,
        );
        expect(made.ok, `deck ${deck.title} made`).toBe(true);
      }
      for (const lang of Object.keys(DECKS) as Lang[]) {
        await openDeck(win, DECKS[lang].title);
        for (const size of SIZES) {
          await sizeOperatorWindow(app, win, size);
          for (const [letter, id] of ARRANGEMENTS) {
            if (!LETTERS.includes(letter)) continue;
            expect(
              await win.evaluate(
                (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
                `arrangement:${id}`,
              ),
            ).toEqual({ ok: true });
            await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', id);
            if ((await win.getByTestId('slide-thumb').count()) === 0) await openDeck(win, DECKS[lang].title);
            await expect.poll(() => win.getByTestId('slide-thumb').count()).toBeGreaterThan(0);
            await settle(win);
            const result = await win.evaluate(measure);
            cells.push({
              ...result,
              cell: `${letter} ${String(size.width)} ${lang}`,
              letter,
              size: `${String(size.width)}x${String(size.height)}`,
              lang,
              thumbs: await win.getByTestId('slide-thumb').count(),
            });
          }
        }
      }
    } finally {
      const file = test.info().outputPath(`sc-basics-${mode}.json`);
      writeFileSync(file, JSON.stringify(cells, null, 1));
      const extra = process.env['UI29_SC_BASICS_OUT'];
      if (extra) writeFileSync(join(extra, `sc-basics-${mode}.json`), JSON.stringify(cells, null, 1));
      await app.close();
    }
    const fails = cells.flatMap((c) =>
      c.rows.filter((r) => r.verdict === 'fail').map((r) => `${c.cell}: ${r.check} ${r.sig}: ${r.detail}`),
    );
    expect(fails, `${String(fails.length)} real-app fail line(s)`).toEqual([]);
  });
}
