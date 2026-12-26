import type { Page } from '@playwright/test';

/*
 * alpha.31: words of every script, and whether a page draws them as they are written. The browser itself is the
 * measure: the same words, in one piece and in their own direction (dir="auto", as HTML asks for words someone typed),
 * are laid out beside them, unseen; every word must stand on the same side of the one before it, and be as wide (an
 * Arabic or Indian word cut into letters is not), as there.
 */

/** Placeholder words, one line a script. `right`: read from right to left. */
export const SCRIPTS: Record<string, { words: string; right?: true }> = {
  Gujarati: { words: 'આ ફક્ત નમૂનાના શબ્દો છે, સ્થાન બતાવવા 2026!' },
  Hindi: { words: 'यह केवल नमूना शब्द हैं, स्थान और प्रकार के लिए 2026!' },
  Tamil: { words: 'இது மாதிரிச் சொற்கள் மட்டும், பக்ஷி ஸ்ரீ கொடு 2026!' },
  Arabic: { words: 'هذه كلمات تجريبية فقط، للمكان 2026!', right: true },
  Hebrew: { words: 'אלה מילים לדוגמה בלבד, למקום 2026!', right: true },
  'Hebrew and English': { words: 'מילים Placeholder words לדוגמה 2026!', right: true },
  'English and Arabic': { words: 'Placeholder كلمات تجريبية فقط words 2026!' },
  Chinese: { words: '这只是示例文字，仅供测试 2026！' },
  Emoji: { words: '👨\u200D👩\u200D👧\u200D👦 family 👩🏽\u200D🚀 one 🇦🇺 flag ❤️\u200D🔥 heart 1️⃣' },
  Marks: {
    words:
      'Z\u0351\u036b\u0343a\u0334\u0310l\u0337g\u0321o ṣ\u0304rī ḷ\u0325\u0304 e\u0301\u0302\u0303 many marks!',
  },
};

export interface Seen {
  /** Whether the words are there at all, whole and in order. */
  whole: boolean;
  /** What stands on the wrong side of the word before it. */
  order: string[];
  /** What is wider or narrower than the word is in one piece: letters taken apart, or drawn in another font. */
  shapes: string[];
  /** Its words that go past the picture's edge. */
  outside: string[];
}

/** How `text` stands in the last element `root` finds that holds it; `at` is the page's own frame. */
export const seenAs = (page: Page, root: string, text: string): Promise<Seen> =>
  page.evaluate(
    ({ root, text }) => {
      const bare = (s: string) => s.normalize('NFC').replace(/\s+/gu, '');
      const wanted = bare(text);
      const holder = [...document.querySelectorAll(root)]
        .filter((el) => bare(el.textContent).includes(wanted))
        .pop();
      if (!holder) return { whole: false, order: [], shapes: [], outside: [] };
      /** Every letter of an element that is not a space, and where it is. */
      const lettersOf = (el: Element) => {
        const letters: { node: Node; at: number }[] = [];
        let all = '';
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const s = n.textContent ?? '';
          for (let i = 0; i < s.length; i++)
            if (/\S/u.test(s.charAt(i))) {
              letters.push({ node: n, at: i });
              all += s.charAt(i);
            }
        }
        return { letters, all };
      };
      const tokens = [
        ...text.normalize('NFC').matchAll(/[\p{L}\p{M}\p{N}\u200c\u200d]+|[^\s\p{L}\p{N}]+/gu),
      ].map((m) => m[0]);
      const placesOf = (el: Element) => {
        const { letters, all } = lettersOf(el);
        // As kept (NFC): a page that draws other letters than were typed is caught as not whole.
        let from = all.lastIndexOf(wanted);
        if (from < 0) return null;
        return tokens.map((token) => {
          const first = letters[from];
          from += token.length;
          const last = letters[from - 1];
          if (!first || !last) throw new Error(`lost ${token}`);
          const range = document.createRange();
          range.setStart(first.node, first.at);
          range.setEnd(last.node, last.at + 1);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          const box = range.getBoundingClientRect();
          return {
            token,
            // A word broken over two lines is not measured: its parts then lie one under another, not side by side.
            lines: rects.some((a) =>
              rects.some((b) => b.top >= a.bottom - Math.min(a.height, b.height) * 0.3),
            )
              ? 2
              : 1,
            left: box.left,
            right: box.right,
            top: box.top,
            bottom: box.bottom,
            by: first.node.parentElement,
          };
        });
      };
      const here = placesOf(holder);
      if (!here) return { whole: false, order: [], shapes: [], outside: [] };
      const by = here[0]?.by ?? holder;
      const style = getComputedStyle(by);
      const plain = document.createElement('div');
      plain.dir = 'auto';
      plain.lang = by.closest('[lang]')?.getAttribute('lang') ?? '';
      plain.style.cssText = `position:fixed;left:0;top:0;width:60000px;visibility:hidden;white-space:pre;font-family:${style.fontFamily.replace(/"/gu, "'")};font-size:${style.fontSize};font-weight:${style.fontWeight};font-style:${style.fontStyle};letter-spacing:${style.letterSpacing};font-kerning:${style.fontKerning}`;
      // As it is looked for (NFC): else the measure is not found, and nothing would be compared.
      plain.textContent = text.normalize('NFC');
      document.body.append(plain);
      const there = placesOf(plain);
      plain.remove();
      if (there?.length !== here.length || here.length === 0)
        throw new Error(`There is nothing to measure these words by: ${text}`);
      // How much the page draws it larger or smaller than it lays it out (a scaled picture), by the words' own box.
      const block = by.closest<HTMLElement>('div, p, li, button, span') ?? by;
      const scale =
        block instanceof HTMLElement && block.offsetWidth > 0
          ? block.getBoundingClientRect().width / block.offsetWidth
          : 1;
      const order: string[] = [];
      const shapes: string[] = [];
      const outside: string[] = [];
      const unseen = (holder.closest('.sr-only')?.getBoundingClientRect().width ?? 2) <= 1;
      here.forEach((h, i) => {
        const t = there[i];
        if (!t) return;
        const w = (h.right - h.left) / scale;
        const want = t.right - t.left;
        if (h.lines === 1 && Math.abs(w - want) > Math.max(2, want * 0.08))
          shapes.push(`"${h.token}" ${w.toFixed(0)} px wide, not ${want.toFixed(0)}`);
        if (h.left < -1 || h.top < -1 || h.right > innerWidth + 1 || h.bottom > innerHeight + 1)
          outside.push(h.token);
        const n = here[i + 1];
        const nt = there[i + 1];
        if (!n || !nt || h.lines > 1 || n.lines > 1) return;
        // On one line only: what goes on the next line starts it again.
        if (Math.min(h.bottom, n.bottom) - Math.max(h.top, n.top) < (h.bottom - h.top) * 0.6) return;
        const after = n.left + n.right > h.left + h.right;
        const wants = nt.left + nt.right > t.left + t.right;
        // Words for a screen reader alone (sr-only, one pixel) are read in their own order, and seen by nobody.
        if (after !== wants && !unseen)
          order.push(`"${n.token}" is ${after ? 'right' : 'left'} of "${h.token}"`);
      });
      if (order.length > 0) {
        // How it is drawn, for whoever mends it.
        const chain: string[] = [];
        for (let el: Element | null = by; el && chain.length < 6; el = el.parentElement) {
          const s = getComputedStyle(el);
          chain.push(
            `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').slice(0, 20)} ${s.display} ${s.direction} ${s.unicodeBidi}`,
          );
        }
        order.push(`drawn in ${chain.join(' < ')}`);
      }
      return { whole: true, order, shapes, outside };
    },
    { root, text },
  );

/** What is wrong with it, in one sentence each. */
export const faultsIn = (where: string, script: string, seen: Seen): string[] => [
  ...(seen.whole ? [] : [`${where}, ${script}: the words are not there whole`]),
  ...(seen.order.length
    ? [
        `${where}, ${script}: in the wrong order: ${[...seen.order.slice(0, 3), ...seen.order.slice(-1)].join('; ')}`,
      ]
    : []),
  ...(seen.shapes.length
    ? [`${where}, ${script}: letters taken apart: ${seen.shapes.slice(0, 4).join('; ')}`]
    : []),
  ...(seen.outside.length
    ? [`${where}, ${script}: past the edge: ${seen.outside.slice(0, 6).join(' ')}`]
    : []),
];

/** The fonts the computer really drew the words with (DevTools' own answer), and how many letters each. */
export async function fontsOf(page: Page, root: string, text: string): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const found = await page.evaluate(
      ({ root, text }) => {
        const bare = (s: string) => s.normalize('NFC').replace(/\s+/gu, '');
        const el = [...document.querySelectorAll(root)]
          .filter((e) => bare(e.textContent).includes(bare(text)))
          .pop();
        el?.setAttribute('data-a31-fonts', '');
        return el !== undefined;
      },
      { root, text },
    );
    if (!found) return [];
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root: doc } = await cdp.send('DOM.getDocument', { depth: 0 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
      nodeId: doc.nodeId,
      selector: '[data-a31-fonts], [data-a31-fonts] *',
    });
    const fonts = new Map<string, number>();
    for (const nodeId of nodeIds.slice(0, 60)) {
      const { fonts: used } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      for (const f of used) fonts.set(f.familyName, (fonts.get(f.familyName) ?? 0) + f.glyphCount);
    }
    return [...fonts].map(([name, n]) => `${name} ${String(n)}`);
  } finally {
    await page.evaluate(() => {
      document.querySelector('[data-a31-fonts]')?.removeAttribute('data-a31-fonts');
    });
    await cdp.detach();
  }
}

type Lent = typeof globalThis & {
  a31Lent?: Map<Text, { was: string; now: string }>;
  a31Said?: { el: Element; name: string; was: string }[];
};

/**
 * Where a place shows a person's own words (the test's all begin with “Placeholder”), each kind once: a picture of a
 * slide is not looked into. `wrongWay`: fields for such words that would not turn for a script from right to left.
 */
export async function ownWords(
  page: Page,
  root: string,
  known: Set<string>,
): Promise<{ own: { n: string; name: string }[]; wrongWay: string[] }> {
  const { all, wrongWay } = await page.evaluate((root) => {
    const top = [...document.querySelectorAll(root)].filter((el) => !el.closest('[inert]')).pop();
    const all = new Map<string, { n: string; name: string }>();
    const wrongWay: string[] = [];
    if (!top) return { all: [], wrongWay };
    const its = (el: Element) =>
      el.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName.toLowerCase();
    const texts = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const el = node.parentElement;
      const words = node.textContent ?? '';
      if (
        !el ||
        !words.includes('Placeholder') ||
        el.closest('[data-a11y-picture], [data-testid="scene"], svg, option')
      )
        continue;
      if (
        el.getClientRects().length === 0 ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue;
      const kind = `${its(el)} ${el.getAttribute('class') ?? ''}`;
      if (all.has(kind)) continue;
      const n = `${String(Math.floor(performance.now()))}-${String(all.size)}`;
      el.setAttribute('data-a31-own', n);
      all.set(kind, { n, name: `${its(el)} “${words.trim().slice(0, 40)}”` });
    }
    for (const field of top.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'))
      if (field.value.includes('Placeholder') && !field.closest('[dir="auto"]'))
        wrongWay.push(`${its(field)} “${field.value.slice(0, 40)}”`);
    return { all: [...all], wrongWay };
  }, root);
  const own = all.filter(([kind]) => !known.has(kind)).map(([, one]) => one);
  for (const [kind] of all) known.add(kind);
  return { own, wrongWay };
}

/**
 * Other words there in their stead, as the library keeps them (NFC), and in what is said of them on hover, once their
 * fonts have come; or, for null, those that were there again.
 */
export const inTheirPlace = (
  page: Page,
  own: readonly { n: string }[],
  words: string | null,
): Promise<void> =>
  page.evaluate(
    async ({ all, words }) => {
      const lent = ((globalThis as Lent).a31Lent ??= new Map<Text, { was: string; now: string }>());
      for (const [node, { was, now }] of lent) if (node.data === now) node.data = was;
      lent.clear();
      const said = ((globalThis as Lent).a31Said ??= []);
      for (const { el, name, was } of said.splice(0)) el.setAttribute(name, was);
      if (words === null) return;
      for (const n of all)
        for (const node of document.querySelector(`[data-a31-own="${n}"]`)?.childNodes ?? []) {
          if (!(node instanceof Text) || !node.data.includes('Placeholder')) continue;
          const was = node.data;
          const NAME = /Placeholder(?: \w+)?/u;
          node.data = was.replace(NAME, () => words);
          lent.set(node, { was, now: node.data });
          for (const name of ['title', 'data-tip-words']) {
            const el = node.parentElement?.closest(`[${name}]`);
            const tip = el?.getAttribute(name) ?? '';
            if (!el || !tip.includes(was.trim())) continue;
            said.push({ el, name, was: tip });
            el.setAttribute(
              name,
              tip.replace(was.trim(), () => node.data.trim()),
            );
          }
          break;
        }
      const frame = () => new Promise((next) => requestAnimationFrame(next));
      await frame().then(frame);
      await document.fonts.ready;
      await frame();
    },
    { all: own.map(({ n }) => n), words: words?.normalize('NFC') ?? null },
  );
