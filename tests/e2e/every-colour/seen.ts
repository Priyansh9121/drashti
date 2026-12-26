import { type CDPSession, expect, type Page } from '@playwright/test';
import { type Decoded, decodePng } from '../helpers/seeing/png-decode';

/*
 * What an eye meets in a window, read from its picture and not from its style sheet (alpha.31, the hard tests): how far
 * every word stands from what is really behind it, whether a button that cannot be pressed looks it, whether a press is
 * seen, and whether everything that can be pressed can be come to. A picture tells the truth in any colour, with a
 * contrast theme on, and as a person who does not tell red from green sees it.
 */

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const LINEAR = Float64Array.from({ length: 256 }, (_, v) => linear(v));
const lightOf = (r: number, g: number, b: number) =>
  0.2126 * (LINEAR[r] ?? 0) + 0.7152 * (LINEAR[g] ?? 0) + 0.0722 * (LINEAR[b] ?? 0);
const between = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

interface Run {
  where: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  needs: number;
  off: boolean;
  /** How it is set and on what: two lines alike in this look alike in every colour. */
  kind: string;
}

/** Every line of words in sight, and where it is. */
const runsOn = (page: Page, root: string): Promise<{ runs: Run[]; width: number }> =>
  page.evaluate((root) => {
    const top = [...document.querySelectorAll(root)].filter((el) => !el.closest('[inert]')).pop();
    const runs: Run[] = [];
    if (!top) return { runs, width: innerWidth };
    const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (!text || !el || !/[\p{L}\p{N}]/u.test(text)) continue;
      if (
        el.closest(
          'script, style, option, .sr-only, [data-a11y-picture], [data-testid="scene"], [data-show-picture], [data-sample], [data-testid="panel-warm-up"], [data-leaving], video, canvas',
        ) ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      // The longest of its lines in the window: the first can be a full stop alone, left over from the bold words before.
      const [r] = [...range.getClientRects()]
        .filter((b) => b.width > 3 && b.height > 6 && b.left >= 0 && b.top >= 0)
        .filter((b) => b.right <= innerWidth && b.bottom <= innerHeight)
        .sort((a, b) => b.width - a.width);
      if (!r) continue;
      // All of it in sight: not scrolled half under an edge, nor with something over it.
      const seen = [0.05, 0.5, 0.95].every((at) => {
        const hit = document.elementFromPoint(r.left + r.width * at, r.top + r.height / 2);
        return hit !== null && (hit === el || hit.contains(el) || el.contains(hit));
      });
      if (!seen) continue;
      let cut = false;
      for (let a: Element | null = el; a && !cut; a = a.parentElement) {
        const s = getComputedStyle(a);
        const b = a.getBoundingClientRect();
        if (s.overflowY !== 'visible' && (r.top < b.top - 1 || r.bottom > b.bottom + 1)) cut = true;
        // Its words fade at such a scroller's ends alone.
        if (s.maskImage.includes('gradient') && (r.top < b.top + 40 || r.bottom > b.bottom - 40)) cut = true;
        // A panel that stands on the window itself is cut by none of what it is written in.
        if (s.position === 'fixed') break;
      }
      if (cut) continue;
      const s = getComputedStyle(el);
      const size = parseFloat(s.fontSize);
      runs.push({
        where: el.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName.toLowerCase(),
        text: text.slice(0, 28),
        x: r.left,
        y: r.top,
        w: r.width,
        h: r.height,
        needs: size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5,
        off:
          el.closest(':disabled, [aria-disabled="true"], fieldset:disabled') !== null ||
          (el.closest('label')?.control as HTMLInputElement | null)?.disabled === true,
        kind: (() => {
          const on: string[] = [];
          for (let a: Element | null = el; a && a !== document.body && on.length < 9; a = a.parentElement)
            on.push(
              `${a.tagName} ${a.getAttribute('data-testid') ?? ''} ${a.getAttribute('data-variant') ?? ''} ${a.getAttribute('aria-pressed') ?? a.getAttribute('aria-selected') ?? ''} ${(a.getAttribute('class') ?? '').split(/\s+/u).sort().join(' ')}`,
            );
          return on.join(' < ');
        })(),
      });
    }
    return { runs, width: innerWidth };
  }, root);

/**
 * How far these words stand from what is behind them: the ground is the colour most of their box has, and the words are
 * what stands furthest from it. A thin letter's edge is blended, so the furthest thirtieth part is taken, not a mean.
 */
export function standsOut(png: Decoded, scale: number, r: { x: number; y: number; w: number; h: number }) {
  const x0 = Math.max(0, Math.floor(r.x * scale));
  const y0 = Math.max(0, Math.floor(r.y * scale));
  const x1 = Math.min(png.width, Math.ceil((r.x + r.w) * scale));
  const y1 = Math.min(png.height, Math.ceil((r.y + r.h) * scale));
  const lights: number[] = [];
  const colours = new Map<number, { n: number; light: number }>();
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const at = (y * png.width + x) * 4;
      const [cr, cg, cb] = [png.rgba[at] ?? 0, png.rgba[at + 1] ?? 0, png.rgba[at + 2] ?? 0];
      const light = lightOf(cr, cg, cb);
      lights.push(light);
      const key = ((cr >> 4) << 8) | ((cg >> 4) << 4) | (cb >> 4);
      const had = colours.get(key);
      if (had) had.n++;
      else colours.set(key, { n: 1, light });
    }
  if (lights.length < 40) return null;
  const ground = [...colours.values()].reduce((a, b) => (b.n > a.n ? b : a)).light;
  const ratios = lights.map((l) => between(l, ground)).sort((a, b) => b - a);
  return { ratio: ratios[Math.floor(ratios.length / 30)] ?? 1, ground };
}

/** All a window shows now. (Playwright's own picture of a page at 200 % is of its first quarter.) */
export async function windowPicture(page: Page): Promise<Buffer> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  } finally {
    await cdp.detach();
  }
}

/** The kinds of words in sight. */
export const wordKinds = async (page: Page, root: string): Promise<string[]> => [
  ...new Set((await runsOn(page, root)).runs.filter((r) => !r.off).map((r) => r.kind)),
];

/** The words that are too faint, as the page is drawn now, or as this picture of it shows them. */
export async function faintWords(
  page: Page,
  root: string,
  shown?: Decoded,
): Promise<{ faint: string[]; words: number }> {
  const { runs, width } = await runsOn(page, root);
  const png = shown ?? decodePng(await windowPicture(page));
  const scale = png.width / width;
  const faint: string[] = [];
  let words = 0;
  for (const run of runs) {
    if (run.off) continue;
    const seen = standsOut(png, scale, run);
    if (seen) words += 1;
    // Letters of one thin line never quite come to their own colour: a hundredth part of the ratio is let go.
    if (seen && seen.ratio < run.needs * 0.97)
      faint.push(`${run.where} “${run.text}” ${seen.ratio.toFixed(2)} (needs ${String(run.needs)})`);
  }
  // Nothing read is not nothing faint.
  if (words === 0) faint.push('no words could be read there at all');
  return { faint: [...new Set(faint)], words };
}

/** Names cut short with "…" that have room for five letters or fewer: nobody tells one from another by them. */
export const hardlyNamed = (page: Page, root: string): Promise<string[]> =>
  page.evaluate((root) => {
    const top = [...document.querySelectorAll(root)].filter((el) => !el.closest('[inert]')).pop();
    if (!top) return [`nothing: ${root} is not there`];
    const out = new Set<string>();
    for (const el of top.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      if (s.textOverflow !== 'ellipsis' || el.scrollWidth <= el.clientWidth + 1) continue;
      if (el.closest('[data-a11y-picture], [aria-hidden="true"], .sr-only') || el.clientWidth < 2) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (el.clientWidth < 3.5 * parseFloat(s.fontSize))
        out.add(
          `“${el.textContent.trim().slice(0, 32)}” has ${String(el.clientWidth)} px of ${String(el.scrollWidth)} (${el.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName.toLowerCase()})`,
        );
    }
    return [...out];
  }, root);

/** Words drawn upon other words, with nothing solid between them: a panel whose ground has gone. */
export const wordsOnWords = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const runs: { el: Element; text: string; r: DOMRect }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (text.length < 2 || !el?.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        continue;
      if (
        el.closest(
          'script, style, option, .sr-only, [aria-hidden="true"], [data-a11y-picture], [data-testid="scene"], [data-show-picture], [data-sample], [data-testid="panel-warm-up"], [data-leaving]',
        )
      )
        continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = [...range.getClientRects()].find((b) => b.width > 6 && b.height > 6);
      if (r && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight)
        runs.push({ el, text: text.slice(0, 28), r });
    }
    const solid = (el: Element) => {
      const s = getComputedStyle(el);
      const [, , , alpha = '1'] = s.backgroundColor.match(/[\d.]+/gu) ?? ['0', '0', '0', '0'];
      return Number(alpha) > 0.9 || s.backgroundImage !== 'none' || el.matches('img, canvas, video');
    };
    const out = new Set<string>();
    runs.forEach((a, i) => {
      for (const b of runs.slice(i + 1)) {
        const [left, right] = [Math.max(a.r.left, b.r.left), Math.min(a.r.right, b.r.right)];
        const [top, bottom] = [Math.max(a.r.top, b.r.top), Math.min(a.r.bottom, b.r.bottom)];
        if (right - left < 6 || bottom - top < 6 || a.el === b.el) continue;
        const stack = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
        const [ia, ib] = [stack.indexOf(a.el), stack.indexOf(b.el)];
        if (ia < 0 || ib < 0) continue;
        const lower = Math.max(ia, ib);
        const under = stack[lower];
        if (!under) continue;
        // The upper one's own ground, or one it stands on, hides the lower one, unless the lower one stands on it too.
        const between = stack.slice(0, lower).some((el) => !el.contains(under) && solid(el));
        if (!between) out.add(`“${a.text}” and “${b.text}” are drawn upon one another`);
      }
    });
    return [...out];
  });

/**
 * One of each kind of control in sight (those drawn alike count once), marked for the browser's own tools. `button`: one
 * of the app's own buttons, tabs and switches, not a row that is dragged by its press.
 */
export const kindsOn = (
  page: Page,
  root: string,
): Promise<{ n: string; name: string; kind: string; off: boolean; button: boolean }[]> =>
  page.evaluate((root) => {
    const top = [...document.querySelectorAll(root)].filter((el) => !el.closest('[inert]')).pop();
    const out = new Map<string, { n: string; name: string; kind: string; off: boolean; button: boolean }>();
    for (const el of top?.querySelectorAll<HTMLElement>(
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="switch"], [role="tab"], [role="option"], [role="slider"]',
    ) ?? []) {
      const r = el.getBoundingClientRect();
      if (
        r.width < 4 ||
        r.height < 4 ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue;
      if (r.left < 6 || r.top < 6 || r.right > innerWidth - 6 || r.bottom > innerHeight - 6) continue;
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!hit || !(el.contains(hit) || hit.contains(el))) continue;
      if (el.closest('[aria-hidden="true"], [data-testid="panel-warm-up"]')) continue;
      const kind = `${el.tagName} ${el.getAttribute('type') ?? ''} ${el.getAttribute('role') ?? ''} ${el.dataset['variant'] ?? ''} ${el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected') ?? el.getAttribute('aria-checked') ?? ''} ${(el.getAttribute('class') ?? '').split(/\s+/u).sort().join(' ')}`;
      if (out.has(kind)) continue;
      const n = String(Math.floor(performance.now() * 1000)) + String(out.size);
      el.setAttribute('data-a31-kind', n);
      out.set(kind, {
        n,
        kind,
        name: `${el.dataset['testid'] ?? el.tagName.toLowerCase()} “${(el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 24)}”`,
        off: el.matches(':disabled, [aria-disabled="true"]'),
        button:
          el.matches('[data-variant], [role="tab"], [role="switch"], [aria-pressed]') &&
          !el.closest('[draggable="true"]'),
      });
    }
    return [...out.values()];
  }, root);

const frames = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/** How much two pictures of one place differ: the share of its pixels that are apart by `by` to 1 or more. */
function apart(a: Decoded, b: Decoded, by: number): number {
  let n = 0;
  const all = a.width * a.height;
  for (let at = 0; at < all * 4; at += 4)
    if (
      between(
        lightOf(a.rgba[at] ?? 0, a.rgba[at + 1] ?? 0, a.rgba[at + 2] ?? 0),
        lightOf(b.rgba[at] ?? 0, b.rgba[at + 1] ?? 0, b.rgba[at + 2] ?? 0),
      ) >= by
    )
      n++;
  return n / all;
}

/** One of kindsOn's, for as long as `use` takes with something else said of it than is so; what the page's own look makes of that. */
async function saying(
  page: Page,
  n: string,
  attribute: string,
  value: string | null,
  use: () => Promise<unknown>,
) {
  const set = (value: string | null) =>
    page.evaluate(
      ({ n, attribute, value }) => {
        const el = document.querySelector(`[data-a31-kind="${n}"]`);
        const was = el?.getAttribute(attribute) ?? null;
        if (value === null) el?.removeAttribute(attribute);
        else el?.setAttribute(attribute, value);
        return was;
      },
      { n, attribute, value },
    );
  const was = await set(value);
  await use();
  await set(was);
}

/** How a button looks in its states: the share of its own pixels that change by 1.2 to 1 or more. */
export interface States {
  /** The mouse is down on it: told to Chromium, for with a real one the picture itself took the mouse off it. */
  press?: number;
  /** Lit, or chosen, and not. */
  lit?: number;
  /** Switched off, and not. */
  off?: number;
}
export async function statesOf(
  page: Page,
  cdp: CDPSession,
  kind: { n: string; off: boolean },
): Promise<States | null> {
  const at = page.locator(`[data-a31-kind="${kind.n}"]`).first();
  const box = await at
    .scrollIntoViewIfNeeded({ timeout: 2000 })
    .then(() => at.boundingBox({ timeout: 2000 }))
    .catch(() => null);
  if (!box) return null;
  const clip = { x: box.x - 3, y: box.y - 3, width: box.width + 6, height: box.height + 6 };
  const picture = async () => {
    // What a press or a change of state sets going has come to rest.
    await page.evaluate(async () => {
      const until = performance.now() + 400;
      do await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
      while (performance.now() < until && document.getAnimations().some((a) => a.playState === 'running'));
    });
    return decodePng(await page.screenshot({ clip, caret: 'hide' }));
  };
  const of = (one: Decoded, other: Decoded) => apart(one, other, 1.2);
  const [variant, pressed, selected, checked] = await Promise.all(
    ['data-variant', 'aria-pressed', 'aria-selected', 'aria-checked'].map((name) => at.getAttribute(name)),
  );
  const out: States = {};
  const rest = await picture();
  const lit = [
    ['aria-pressed', pressed],
    ['aria-selected', selected],
  ].find(([, value]) => value);
  if (lit?.[0])
    await saying(page, kind.n, lit[0], lit[1] === 'true' ? 'false' : 'true', async () => {
      out.lit = of(rest, await picture());
    });
  // A switch is drawn from what it is, not from what is said of it: it is switched over, and back.
  if (checked && !kind.off) {
    const over = async (to: string) => {
      await at.click();
      // Audience and Stage ask first while something is live.
      const sure = page.getByRole('button', { name: 'Turn off', exact: true });
      await expect
        .poll(async () => (await at.getAttribute('aria-checked')) === to || (await sure.count()) > 0)
        .toBe(true);
      if ((await sure.count()) > 0) await sure.click();
      await page.mouse.move(1, 1);
      await expect(at).toHaveAttribute('aria-checked', to);
      await expect(sure).toHaveCount(0);
    };
    await over(checked === 'true' ? 'false' : 'true');
    out.lit = of(rest, await picture());
    await over(checked);
  }
  // Only the app's own buttons are ever switched off; a row or a calendar's day never is.
  if (variant !== null || kind.off)
    await saying(page, kind.n, 'disabled', kind.off ? null : '', async () => {
      out.off = of(rest, await picture());
    });
  if (kind.off) return out;
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: `[data-a31-kind="${kind.n}"]`,
  });
  const hold = (forcedPseudoClasses: string[]) =>
    cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses });
  await hold(['hover']);
  const hover = await picture();
  await hold(['hover', 'active']);
  out.press = of(hover, await picture());
  await hold([]);
  return out;
}

/**
 * The keyboard's ring on many controls, from few pictures: those with room between them have it together, told to
 * Chromium. The measure is ringSeen's (everyone.ts): what changes by 3 to 1 or more, as a share of a line round it.
 */
export async function ringsAtOnce(
  page: Page,
  cdp: CDPSession,
  kinds: readonly { n: string; name: string }[],
  rest: Decoded,
): Promise<{ n: string; name: string; share: number; best: number; picture: Buffer }[]> {
  const boxes = await page.evaluate(
    (ns) =>
      ns.map((n) => {
        const r = document.querySelector(`[data-a31-kind="${n}"]`)?.getBoundingClientRect();
        return r && r.width > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth } : null;
      }),
    kinds.map((k) => k.n),
  );
  const groups: { name: string; n: string; box: NonNullable<(typeof boxes)[number]> }[][] = [];
  kinds.forEach((kind, i) => {
    const box = boxes[i];
    if (!box) return;
    const near = (o: typeof box) =>
      box.x - 14 < o.x + o.w &&
      o.x < box.x + box.w + 14 &&
      box.y - 14 < o.y + o.h &&
      o.y < box.y + box.h + 14;
    const room = groups.find((g) => !g.some((other) => near(other.box)));
    const it = { ...kind, box };
    if (room) room.push(it);
    else groups.push([it]);
  });
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const out: { n: string; name: string; share: number; best: number; picture: Buffer }[] = [];
  for (const group of groups) {
    const nodes: number[] = [];
    for (const { n } of group) {
      const { nodeId } = await cdp.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: `[data-a31-kind="${n}"]`,
      });
      if (nodeId) nodes.push(nodeId);
    }
    const hold = (forcedPseudoClasses: string[]) =>
      Promise.all(nodes.map((nodeId) => cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses })));
    await hold(['focus', 'focus-visible', 'focus-within']);
    await frames(page);
    const picture = await windowPicture(page);
    await hold([]);
    const on = decodePng(picture);
    if (on.width !== rest.width || on.height !== rest.height) continue;
    for (const { n, name, box } of group) {
      const scale = on.width / box.vw;
      const x0 = Math.max(0, Math.floor((box.x - 6) * scale));
      const y0 = Math.max(0, Math.floor((box.y - 6) * scale));
      const x1 = Math.min(on.width, Math.ceil((box.x + box.w + 6) * scale));
      const y1 = Math.min(on.height, Math.ceil((box.y + box.h + 6) * scale));
      const ratios: number[] = [];
      let strong = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const at = (y * on.width + x) * 4;
          const [r, g, b] = [on.rgba[at] ?? 0, on.rgba[at + 1] ?? 0, on.rgba[at + 2] ?? 0];
          const [r0, g0, b0] = [rest.rgba[at] ?? 0, rest.rgba[at + 1] ?? 0, rest.rgba[at + 2] ?? 0];
          if (Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(b - b0) < 12) continue;
          const ratio = between(lightOf(r, g, b), lightOf(r0, g0, b0));
          ratios.push(ratio);
          if (ratio >= 3) strong += 1;
        }
      ratios.sort((a, b) => a - b);
      out.push({
        n,
        name,
        share: strong / (scale * scale) / (2 * (box.w + box.h)),
        best: ratios[Math.floor(ratios.length * 0.9)] ?? 1,
        picture,
      });
    }
  }
  return out;
}

/** What of a place cannot be come to: each control brought into sight as the keyboard does, and then looked for. */
export const outOfReach = (page: Page, root: string): Promise<string[]> =>
  page.evaluate(async (root) => {
    const out: string[] = [];
    const top = [...document.querySelectorAll(root)].filter((el) => !el.closest('[inert]')).pop();
    if (!top) return [`nothing: ${root} is not there`];
    let looked = 0;
    const [sx, sy] = [scrollX, scrollY];
    const stood = new Map(
      [...document.querySelectorAll('*')].map((el) => [el, [el.scrollLeft, el.scrollTop]]),
    );
    for (const el of top.querySelectorAll<HTMLElement>(
      'button, a[href], select, input:not([type="hidden"]), textarea, summary, [role="separator"][tabindex="0"], [role="menuitem"]',
    )) {
      if (el.offsetParent === null || el.closest('[hidden], [aria-hidden="true"], [inert]')) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      let r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue; // For a screen reader alone, or with a label that is pressed.
      looked += 1;
      const label = el instanceof HTMLInputElement ? el.closest('label') : null;
      const hitNow = () => {
        r = el.getBoundingClientRect();
        return document.elementFromPoint(
          Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)),
          Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)),
        );
      };
      const its = (hit: Element | null) =>
        hit !== null && (el.contains(hit) || hit.contains(el) || label?.contains(hit) === true);
      let hit = hitNow();
      // A key's press area is anchored to it (hit-areas.css) and goes with it as the next picture is drawn, not before.
      if (!its(hit)) {
        await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        hit = hitNow();
      }
      if (!its(hit))
        out.push(
          `${el.dataset['testid'] ?? el.tagName.toLowerCase()} “${(el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/gu, ' ').slice(0, 40)}” at ${String(Math.round(r.left))},${String(Math.round(r.top))} ${String(Math.round(r.width))}×${String(Math.round(r.height))}, under ${hit?.closest('[data-testid]')?.getAttribute('data-testid') ?? hit?.tagName ?? 'nothing'}`,
        );
    }
    for (const el of document.querySelectorAll('*')) {
      if (el.contains(top)) {
        if (el.scrollTop > 0) el.scrollTop = 0;
        continue;
      }
      // As it was: what is looked at next is not a table left halfway, its headings and first column over the others.
      const [left = 0, down = 0] = stood.get(el) ?? [];
      if (el.scrollLeft !== left || el.scrollTop !== down) el.scrollTo(left, down);
    }
    scrollTo(sx, sy);
    if (looked === 0) out.push('nothing: no control was found to look for');
    return out;
  }, root);
