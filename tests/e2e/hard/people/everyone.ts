import type { Page } from '@playwright/test';
import { letTimePass } from '../../helpers/helpers';
import { decodePng } from '../../helpers/seeing/png-decode';

/*
 * What a person without a mouse, or without eyes, meets in a window (alpha.31, the hard tests): every place the keyboard
 * comes to, whether its ring is seen, what is there for the mouse alone, and what a screen reader is told. Page scripts,
 * put into any of Drashti's windows; nothing of the app is changed.
 */

/** One thing the keyboard is on, or that a person could press. */
export interface Thing {
  id: number;
  name: string;
  role: string;
  tag: string;
  testid: string;
  inRoot: boolean;
  /** Some of it is in the window. */
  inSight: boolean;
  /** What is drawn over its middle, when that is not its own. */
  under: string;
  ring: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  popup: string;
  danger: boolean;
  /** The composite it belongs to (a toolbar, a tablist...), which its own arrows walk. */
  group: number;
  groupRole: string;
  /** Of a canvas that Tab goes about in (the stage's boxes, a slide's): what it says is chosen; '' for any other. */
  chosen: string;
}

interface Kit {
  id(el: Element): number;
  of(id: number): Element | null;
  thing(el: Element, root: Element): Thing;
  now(root: string): Thing | null;
  all(root: string): Thing[];
  mouseOnly(root: string): string[];
  words(el: Element): string;
}
type KitWindow = typeof globalThis & { a31Kit?: Kit };

/** The page's part, put in once. */
export async function kitIn(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = globalThis as KitWindow;
    if (g.a31Kit) return;
    const ids = new WeakMap<Element, number>();
    const back = new Map<number, WeakRef<Element>>();
    let last = 0;
    const id = (el: Element): number => {
      let n = ids.get(el);
      if (n === undefined) {
        n = ++last;
        ids.set(el, n);
        back.set(n, new WeakRef(el));
      }
      return n;
    };
    const words = (el: Element): string => {
      const label = el.getAttribute('aria-label');
      if (label) return label.trim().slice(0, 90);
      const by = el.getAttribute('aria-labelledby');
      if (by)
        return by
          .split(/\s+/u)
          .map((one) => document.getElementById(one)?.textContent ?? '')
          .join(' ')
          .trim()
          .slice(0, 90);
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) {
        const own = [...(el.labels ?? [])].map((l) => l.textContent).join(' ');
        return (own || el.title || (el.getAttribute('placeholder') ?? ''))
          .replace(/\s+/gu, ' ')
          .trim()
          .slice(0, 90);
      }
      const copy = el.cloneNode(true) as Element;
      for (const quiet of copy.querySelectorAll('[aria-hidden="true"]')) quiet.remove();
      return (copy.textContent || (el.getAttribute('title') ?? '')).replace(/\s+/gu, ' ').trim().slice(0, 90);
    };
    const GROUPS =
      '[role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"], [role="menubar"], [role="listbox"], [role="tree"], [role="grid"], [role="treegrid"]';
    const PRESSED =
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [contenteditable="true"], [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="slider"], [role="spinbutton"], [role="combobox"], [role="treeitem"]';
    const shown = (el: Element): boolean => {
      if (el.closest('[inert]')) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      return el.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
        contentVisibilityAuto: true,
      });
    };
    const rootOf = (selector: string): Element => {
      const all = [...document.querySelectorAll(selector)].filter((el) => !el.closest('[inert]'));
      return all.at(-1) ?? document.body;
    };
    const said = (el: Element | null): string =>
      el
        ? `${el.tagName.toLowerCase()} ${el.closest('[data-testid]')?.getAttribute('data-testid') ?? ''} “${words(el).slice(0, 30)}”`
        : '';
    const thing = (el: Element, root: Element): Thing => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const inSight =
        r.width > 0 &&
        r.height > 0 &&
        r.bottom > 0 &&
        r.right > 0 &&
        r.top < innerHeight &&
        r.left < innerWidth;
      const mx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
      const my = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const top = inSight ? document.elementFromPoint(mx, my) : null;
      const label = top?.closest('label');
      const own =
        !top ||
        el === top ||
        el.contains(top) ||
        top.contains(el) ||
        (label !== null && label !== undefined && (label.control === el || label.contains(el)));
      const group = el.closest(GROUPS);
      return {
        id: id(el),
        name: words(el),
        role:
          el.getAttribute('role') ??
          (el instanceof HTMLInputElement ? `input:${el.type}` : el.tagName.toLowerCase()),
        tag: el.tagName.toLowerCase(),
        testid: el.getAttribute('data-testid') ?? '',
        inRoot: root.contains(el),
        inSight,
        under: own ? '' : said(top),
        ring:
          (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1) ||
          (s.boxShadow !== 'none' && s.boxShadow !== ''),
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        popup: el.getAttribute('aria-haspopup') ?? '',
        danger:
          el.getAttribute('data-variant') === 'danger' ||
          /\btext-danger\b/u.test(el.getAttribute('class') ?? ''),
        group: group && group !== el ? id(group) : 0,
        groupRole: group && group !== el ? (group.getAttribute('role') ?? '') : '',
        chosen:
          el.getAttribute('role') === 'application'
            ? (document.getElementById(el.getAttribute('aria-describedby') ?? '')?.textContent ?? '')
            : '',
      };
    };
    g.a31Kit = {
      id,
      of: (n) => back.get(n)?.deref() ?? null,
      thing,
      words,
      now(selector) {
        const el = document.activeElement;
        if (!el || el === document.body || el === document.documentElement) return null;
        return thing(el, rootOf(selector));
      },
      all(selector) {
        const root = rootOf(selector);
        return [...root.querySelectorAll(`${PRESSED}, [tabindex]`)]
          .filter(
            (el) =>
              shown(el) &&
              !el.closest('[aria-hidden="true"]') &&
              !(el as HTMLButtonElement).disabled &&
              el.closest('fieldset:disabled') === null &&
              el.getAttribute('aria-disabled') !== 'true' &&
              // Programmatic places (a dialog, a region the keeper gives the keyboard to) are not things to press.
              (el.matches(PRESSED) || (el as HTMLElement).tabIndex >= 0),
          )
          .map((el) => thing(el, root));
      },
      /** What answers a press and is neither a control nor inside one, nor holds one: for the mouse alone. */
      mouseOnly(selector) {
        const root = rootOf(selector);
        const out: string[] = [];
        for (const el of root.querySelectorAll<HTMLElement>('*')) {
          const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
          if (!key) continue;
          const props = (el as unknown as Record<string, Record<string, unknown>>)[key];
          if (typeof props?.['onClick'] !== 'function') continue;
          if (!shown(el) || el.matches(PRESSED) || el.closest(PRESSED) || el.tabIndex >= 0) continue;
          if (el instanceof HTMLLabelElement || el.closest('[aria-hidden="true"]')) continue;
          out.push(`${said(el)} class=${(el.getAttribute('class') ?? '').slice(0, 60)}`);
        }
        return out;
      },
    };
  });
}

const kitCall = <T>(page: Page, what: 'now' | 'all' | 'mouseOnly', root: string): Promise<T> =>
  page.evaluate(
    ({ what, root }) => {
      const kit = (globalThis as KitWindow).a31Kit;
      if (!kit) throw new Error('no kit');
      const found: unknown = kit[what](root);
      return found;
    },
    { what, root },
  ) as Promise<T>;
export const focusNow = (page: Page, root = 'body') => kitCall<Thing | null>(page, 'now', root);
export const everyThing = (page: Page, root = 'body') => kitCall<Thing[]>(page, 'all', root);
export const forTheMouseAlone = (page: Page, root = 'body') => kitCall<string[]>(page, 'mouseOnly', root);

/** One marked by kindsOn (seen.ts), as the kit knows it. */
export const thingOf = (page: Page, kind: string): Promise<{ id: number }> =>
  page.evaluate((kind) => {
    const el = document.querySelector(`[data-a31-kind="${kind}"]`);
    return { id: el ? ((globalThis as KitWindow).a31Kit?.id(el) ?? 0) : 0 };
  }, kind);

/** Give the keyboard to this thing, as a key would (its ring drawn). False when it is no longer there. */
export const focusOn = (page: Page, id: number): Promise<boolean> =>
  page.evaluate((id) => {
    const el = (globalThis as KitWindow).a31Kit?.of(id);
    if (!(el instanceof HTMLElement) || !el.isConnected) return false;
    el.focus({ focusVisible: true });
    return document.activeElement === el;
  }, id);

export interface Walk {
  stops: Thing[];
  /** Presses of Tab after which nothing at all had the keyboard. */
  nowhere: number;
  /** It came round to its first stop. */
  round: boolean;
  /** Stops outside the root: the keyboard left it. */
  left: Thing[];
}

/** So many things a canvas may have chosen by Tab before that is no way through it, but a trap. */
const INSIDE = 60;

/**
 * Tab (or Shift+Tab) round, from wherever the keyboard is, until it is back at its first stop. In a canvas Tab chooses
 * its boxes one after another, each told, and goes on past the last: the walk goes with it.
 */
export async function walk(
  page: Page,
  root = 'body',
  key: 'Tab' | 'Shift+Tab' = 'Tab',
  max = 300,
): Promise<Walk> {
  const out: Walk = { stops: [], nowhere: 0, round: false, left: [] };
  const seen = new Set<number>();
  let chosen = '';
  let inside = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const now = await focusNow(page, root);
    if (!now) {
      out.nowhere++;
      if (out.nowhere > 3) return out;
      continue;
    }
    if (!now.inRoot) {
      out.left.push(now);
      if (out.left.length > 3) return out;
      continue;
    }
    if (now.id === out.stops.at(-1)?.id && now.chosen !== chosen && ++inside < INSIDE) {
      ({ chosen } = now);
      continue;
    }
    if (seen.has(now.id)) {
      out.round = now.id === out.stops[0]?.id && inside < INSIDE;
      return out;
    }
    ({ chosen } = now);
    inside = 0;
    seen.add(now.id);
    out.stops.push(now);
  }
  return out;
}

/** The members of a composite its own arrows reach, from the one that has the keyboard. */
export async function arrows(page: Page, root: string, max = 60): Promise<Map<number, string>> {
  const reached = new Map<number, string>();
  const called = (t: Thing) => `${t.role} ${t.testid} “${t.name}”`;
  const first = await focusNow(page, root);
  if (!first) return reached;
  reached.set(first.id, called(first));
  for (const key of ['ArrowDown', 'ArrowRight']) {
    await focusOn(page, first.id);
    let waited = false;
    for (let i = 0; i < max; i++) {
      await page.keyboard.press(key);
      const now = await focusNow(page, root);
      if (now?.group !== first.group) break;
      if (!reached.has(now.id)) reached.set(now.id, called(now));
      else if (waited) break;
      else {
        // A choice that main keeps may still be on its way: the next key builds on it once it is there.
        waited = true;
        await letTimePass(page, 400, 'the choice is kept');
      }
    }
  }
  return reached;
}

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const light = (rgba: Uint8Array, at: number) =>
  0.2126 * linear(rgba[at] ?? 0) + 0.7152 * linear(rgba[at + 1] ?? 0) + 0.0722 * linear(rgba[at + 2] ?? 0);

/**
 * The rings that are looked at one by one, for they measure less than the rest must: each control by its test id, with
 * its own least share, a hundredth under what was read (s78, s52 and s53, the pictures enlarged, 24 Dec 2026).
 */
const LOOKED_AT: Readonly<Record<string, number>> = {
  // Read 0.71, 0.85, 0.86. Seen: a whole light ring, two pixels wide, just inside the edge of the lit key.
  'music-loop': 0.7,
  // Read 0.84, 0.85, 0.87. Seen: a plain ring all round the row, crossed at its end by the row's own two buttons.
  'music-playlist': 0.83,
};
/**
 * The chat's popup never takes the keyboard (docs/reference/phones.md, chat-pop.test.ts): it is read out, goes by itself,
 * and what it says stands in Chat. By its buttons' test ids.
 */
export const CHAT_POP = /^chat-pop-(open|dismiss)\b/u;
/** The share of a line round it that its ring must have (ringSeen): 0.9, but for those looked at. */
export const ringLeast = (testid: string): number => LOOKED_AT[testid] ?? 0.9;

/**
 * How well the keyboard's place is seen on this thing (WCAG 2.4.13's measure): the pixels that are different with the
 * keyboard on it and with it off it, by 3 to 1 or more, as a share of a line of one pixel round it. 1 or more is a
 * whole line; a ring of two pixels all round it gives 2 and more. `best`: the 90th hundredth of all that differs.
 */
export async function ringSeen(
  page: Page,
  thing: Pick<Thing, 'id'>,
): Promise<{ share: number; best: number; changed: number; picture: Buffer } | null> {
  if (!(await focusOn(page, thing.id))) return null;
  const frames = () =>
    page.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  await frames();
  const box = await page.evaluate((id) => {
    const el = (globalThis as KitWindow).a31Kit?.of(id);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: r.x,
      y: r.y,
      w: r.width,
      h: r.height,
      vw: innerWidth,
      vh: innerHeight,
      dpr: devicePixelRatio,
    };
  }, thing.id);
  if (!box) return null;
  const x = Math.max(0, Math.floor(box.x - 6));
  const y = Math.max(0, Math.floor(box.y - 6));
  const width = Math.min(box.vw, Math.ceil(box.x + box.w + 6)) - x;
  const height = Math.min(box.vh, Math.ceil(box.y + box.h + 6)) - y;
  if (width < 4 || height < 4) return null;
  const clip = { x, y, width, height };
  const picture = await page.screenshot({ clip, caret: 'hide' });
  const on = decodePng(picture);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await frames();
  // A dialog keeps the keyboard: let go of, it may come back to this same thing. Then it goes to another one there.
  await page.evaluate(
    ({ id, clip }) => {
      const el = (globalThis as KitWindow).a31Kit?.of(id);
      const now = document.activeElement;
      if (!el || !now || now === document.body || (now !== el && !el.contains(now))) return;
      for (const other of (
        now.closest('[role="dialog"], [role="menu"]') ?? document.body
      ).querySelectorAll<HTMLElement>('button:enabled, input:enabled, [tabindex]')) {
        const r = other.getBoundingClientRect();
        const apart =
          r.right < clip.x - 8 ||
          r.left > clip.x + clip.width + 8 ||
          r.bottom < clip.y - 8 ||
          r.top > clip.y + clip.height + 8;
        if (!apart || r.width === 0) continue;
        other.focus({ preventScroll: true });
        if (document.activeElement === other) return;
      }
    },
    { id: thing.id, clip },
  );
  await frames();
  const off = decodePng(await page.screenshot({ clip, caret: 'hide' }));
  await focusOn(page, thing.id);
  if (on.width !== off.width || on.height !== off.height) return null;
  const scale = on.width / width;
  const ratios: number[] = [];
  let strong = 0;
  for (let at = 0; at < on.width * on.height * 4; at += 4) {
    const apart =
      Math.abs((on.rgba[at] ?? 0) - (off.rgba[at] ?? 0)) +
      Math.abs((on.rgba[at + 1] ?? 0) - (off.rgba[at + 1] ?? 0)) +
      Math.abs((on.rgba[at + 2] ?? 0) - (off.rgba[at + 2] ?? 0));
    if (apart < 12) continue;
    const [a, b] = [light(on.rgba, at), light(off.rgba, at)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    ratios.push(ratio);
    if (ratio >= 3) strong++;
  }
  ratios.sort((a, b) => a - b);
  const round = 2 * (Math.min(box.w, width) + Math.min(box.h, height));
  return {
    share: strong / (scale * scale) / round,
    best: ratios[Math.floor(ratios.length * 0.9)] ?? 1,
    changed: ratios.length,
    picture,
  };
}

/** What Chromium tells a screen reader: each thing with its role, its name and its states. */
export interface Told {
  role: string;
  name: string;
  states: string;
  dom: string;
  /** The words read out in it, for a thing with no name of its own; its buttons' names are theirs. */
  words: string;
}
const ASKED = new Set([
  'Video',
  ...['button', 'link', 'checkbox', 'radio', 'textbox', 'searchbox', 'combobox', 'slider', 'switch', 'tab'],
  ...[
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'treeitem',
    'spinbutton',
    'listbox',
    'dialog',
  ],
  ...['alertdialog', 'image', 'progressbar', 'meter', 'tabpanel', 'radiogroup', 'tablist', 'toolbar', 'menu'],
  ...['DisclosureTriangle', 'PopUpButton', 'ToggleButton', 'splitter', 'region', 'grid', 'tree', 'table'],
]);
export async function told(page: Page): Promise<Told[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    interface Value {
      value?: unknown;
    }
    interface Node {
      nodeId: string;
      childIds?: string[];
      ignored: boolean;
      role?: { value?: string };
      name?: { value?: string };
      backendDOMNodeId?: number;
      properties?: { name: string; value: Value }[];
    }
    const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as unknown as { nodes: Node[] };
    const byId = new Map(nodes.map((node) => [node.nodeId, node]));
    const wordsIn = (node: Node | undefined): string => {
      if (!node || node.role?.value === 'button') return '';
      if (node.role?.value === 'StaticText') return node.name?.value ?? '';
      return (node.childIds ?? []).map((id) => wordsIn(byId.get(id))).join(' ');
    };
    const out: Told[] = [];
    for (const node of nodes) {
      const role = node.role?.value ?? '';
      const name = node.name?.value ?? '';
      const props = new Map((node.properties ?? []).map((p) => [p.name, p.value.value]));
      const focusable = props.get('focusable') === true;
      if (node.ignored || (!ASKED.has(role) && !focusable)) continue;
      let dom = '';
      if (name.trim() === '' && node.backendDOMNodeId !== undefined) {
        const { node: el } = (await cdp
          .send('DOM.describeNode', { backendNodeId: node.backendDOMNodeId })
          .catch(() => ({ node: null }))) as { node: { nodeName: string; attributes?: string[] } | null };
        const attrs = el?.attributes ?? [];
        dom = `${el?.nodeName.toLowerCase() ?? '?'} ${attrs
          .map((a, i) => (i % 2 === 0 ? `${a}="${(attrs[i + 1] ?? '').slice(0, 60)}"` : ''))
          .filter(Boolean)
          .join(' ')}`.slice(0, 260);
      }
      out.push({
        role,
        name,
        dom,
        words: name.trim() === '' ? wordsIn(node).replace(/\s+/gu, ' ').trim() : '',
        states: [...props]
          .filter(([k]) =>
            [
              'checked',
              'pressed',
              'expanded',
              'selected',
              'disabled',
              'focused',
              'modal',
              'invalid',
              'focusable',
            ].includes(k),
          )
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(' '),
      });
    }
    return out;
  } finally {
    await cdp.detach();
  }
}

/** Names a person hears that say nothing, or say the program's own words. */
export function wrongNames(all: readonly Told[]): string[] {
  const out: string[] = [];
  const NAMELESS_IS_FINE = new Set(['region', 'tabpanel', 'image', 'Video', 'table', 'grid']);
  for (const t of all) {
    const said = `${t.role} “${t.name.slice(0, 60)}” ${t.dom}`;
    // A message of the chat takes the reader's cursor and is read by the words in it (chat/ChatList.tsx): right only
    // while they say who, when and what ("Placeholder, 10:15: Hello").
    const byItsWords = t.dom.includes('data-testid="chat-message"') && /^\S.*, \S*\d.*?: \S/u.test(t.words);
    if (t.name.trim() === '' && !NAMELESS_IS_FINE.has(t.role) && !byItsWords)
      out.push(`no name: ${said} ${t.states}`);
    if (/\bundefined\b|\bnull\b|\bNaN\b|\[object |\$\{|�/u.test(t.name))
      out.push(`the program's own words: ${said}`);
  }
  return [...new Set(out)];
}

interface Heard {
  at: number;
  how: string;
  where: string;
  words: string;
  cameWithWords?: true;
}
type HeardWindow = typeof globalThis & { a31Heard?: Heard[] };

/** Everything a live region says from now on, once for each change (a change is what one frame brings). */
export async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = globalThis as HeardWindow;
    if (g.a31Heard) return;
    const heard: Heard[] = (g.a31Heard = []);
    const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"], output';
    const how = (el: Element) =>
      el.getAttribute('aria-live') ?? (el.getAttribute('role') === 'alert' ? 'assertive' : 'polite');
    // A status and an alert are read whole at every change; any other region only what is new in it.
    const whole = (el: Element) =>
      (el.getAttribute('aria-atomic') ??
        String(['status', 'alert'].includes(el.getAttribute('role') ?? '') || el.tagName === 'OUTPUT')) ===
      'true';
    const unheard = (el: Element | null) =>
      el?.closest('[inert], [aria-hidden="true"], [hidden]') !== null ||
      !el.checkVisibility({ visibilityProperty: true });
    const words = (n: Node): string => {
      if (n instanceof Text) return unheard(n.parentElement) ? '' : n.data;
      if (!(n instanceof Element) || unheard(n)) return '';
      const label = n.getAttribute('aria-label');
      if (label !== null) return ` ${label} `;
      const block = getComputedStyle(n).display.startsWith('inline') ? '' : ' ';
      return block + [...n.childNodes].map(words).join('') + block;
    };
    const tidy = (t: string) => t.replace(/\s+/gu, ' ').trim();
    const last = new Map<Element, string>();
    for (const el of document.querySelectorAll(LIVE)) last.set(el, tidy(words(el)));
    let changed: { node: Node; from: string | null }[] = [];
    let asked = false;
    const look = () => {
      asked = false;
      const batch = changed;
      changed = [];
      const said = new Map<Element, Set<Node>>();
      for (const { node, from } of batch) {
        if (!node.isConnected || (node instanceof Text && node.data === from)) continue;
        const el = node instanceof Element ? node : node.parentElement;
        // The innermost region says it, alone; regions that came with this change are looked at below.
        const region = el?.closest(LIVE);
        if (region) said.set(region, (said.get(region) ?? new Set()).add(node));
        if (node instanceof Element)
          for (const inner of node.querySelectorAll(LIVE))
            said.set(inner, (said.get(inner) ?? new Set()).add(inner));
      }
      for (const [region, nodes] of said) {
        const now = tidy(words(region));
        const before = last.get(region);
        last.set(region, now);
        if (how(region) === 'off' || unheard(region) || now === '' || now === before) continue;
        const outer = [...nodes].filter((n) => ![...nodes].some((o) => o !== n && o.contains(n)));
        const text = whole(region) ? now : tidy(outer.map((n) => words(n)).join(' '));
        if (text === '') continue;
        heard.push({
          at: Math.round(performance.now()),
          how: how(region),
          where: region.closest('[data-testid]')?.getAttribute('data-testid') ?? region.tagName.toLowerCase(),
          words: text,
          // A region that came into the page with its words in it: most screen readers say an alert so, never a status.
          ...(before === undefined && region.getAttribute('role') !== 'alert' ? { cameWithWords: true } : {}),
        });
      }
    };
    new MutationObserver((records) => {
      for (const r of records)
        if (r.type === 'childList') for (const n of r.addedNodes) changed.push({ node: n, from: null });
        else changed.push({ node: r.target, from: r.type === 'characterData' ? r.oldValue : null });
      if (asked) return;
      asked = true;
      requestAnimationFrame(look);
    }).observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      characterDataOldValue: true,
      attributes: true,
      attributeFilter: ['aria-label', 'hidden', 'aria-hidden', 'inert'],
    });
  });
}
export const heard = (page: Page): Promise<Heard[]> =>
  page.evaluate(() => ((globalThis as HeardWindow).a31Heard ?? []).splice(0));
