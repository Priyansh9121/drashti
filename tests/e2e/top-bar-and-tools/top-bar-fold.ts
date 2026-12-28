import { expect, type Page } from '@playwright/test';

/*
 * The top bar's measured fold, read in the operator page (the lead's rulings of 16 Dec 2026; top-bar-fold.ts): "Nothing
 * live", its badge and the on-air states always whole; as the bar narrows the group's words become icons first, then a
 * long live line shortens (its full words in its title) to the room "Nothing live" takes, then the network's badge
 * (Phones on) gives up its words for its icon and count, then the sound's part beside the line (♪ and its name) gives
 * way wholly, and only then do tools fold into More, from the last, the fewest that floor needs, never one alone. Shared by topbar-status.spec.ts and the
 * specs that once pinned the fixed fold below 1280 px (live-tools.ts, live-sections, focus-keeper, ui29-tool-identity,
 * a25-rail-drawer, access-stop).
 */

/** The tools in the top bar's toolbar, in their order (live-tools.tsx; Picture in Picture is the top bar's own). */
export const TOP_BAR_ORDER = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
].map((id) => `tool-rail-${id}`);
/**
 * top-bar-fold.ts UNFOLD_MARGIN, and the pixels it adds against cut sub-pixels: one to the states' width, and to the
 * floor "Nothing live"'s width rounded up and one more; and one of rounding here.
 */
const MARGIN = 16 + 4;

export interface TopBar {
  placement: string | null;
  chips: string[];
  folded: string[];
  /** How many pixels of the live status are cut by a box that clips it (its parts past their place). */
  cut: number;
  /** How many pixels of what is live its words' ellipsis hides (a long live line shortened). */
  short: number;
  /** The live words' width drawn, and the width "Nothing live" takes in their font. */
  shown: number;
  floor: number;
  /** Room the live status has to spare in its place, past its last part. */
  spare: number;
  /** A chip's width (More's, where every tool is folded). */
  chip: number;
  words: string;
  /** The live words' title (their full words). */
  title: string | null;
  /** Whether the group's words show, and how much wider they make the bar (0 where it has none to show). */
  shownWords: boolean;
  wordsRoom: number;
  /**
   * The network's badge (Phones on): how wide its words are drawn (0 as its icon and count), whether the top bar made
   * it its icon and count (data-header-network-icon), and how wide its words are with that put back.
   */
  badgeWords: number;
  badgeIcon: boolean;
  badgeRoom: number;
  /**
   * The sound's part beside the line (♪ and the sound's name, with the audio up): how wide it is drawn (0 given way, or
   * with no sound up), whether the top bar made it give way (data-header-sound-hidden), and the room it takes with that
   * put back, its name shortened to the room "Nothing live" takes in its font, and the line's gap before it.
   */
  sound: number;
  soundHidden: boolean;
  soundRoom: number;
  /** The sound's name (its part's words; '' with no sound up). */
  soundName: string;
  /** What the window's own tooltip round the live words says (data-tip-words; null with none round them). */
  tipWords: string | null;
}

/** Runs in the operator page. Self-contained: Playwright sends its source. */
export function readTopBar(): TopBar {
  const header = document.querySelector('header[data-header]');
  const status = header?.querySelector<HTMLElement>('[data-header-states] [data-testid="live-status"]');
  const words = status?.querySelector<HTMLElement>('[data-testid="live-text"]');
  const place = status?.parentElement;
  if (!header || !status || !words || !place) throw new Error('No live status in the top bar');
  const own = status.getBoundingClientRect();
  let left = own.right;
  let right = own.left;
  for (const part of status.children) {
    const box = part.getBoundingClientRect();
    // A part given way (the sound's: drawn for screen readers alone) is not drawn.
    if (box.width === 0 || getComputedStyle(part).position === 'absolute') continue;
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  }
  let cut = 0;
  for (let at: HTMLElement | null = place; at && at !== document.body; at = at.parentElement) {
    if (!/hidden|clip|auto|scroll/u.test(getComputedStyle(at).overflowX)) continue;
    const box = at.getBoundingClientRect();
    cut = Math.max(cut, right - box.right, box.left - left);
  }
  if (own.width === 0 || words.getBoundingClientRect().width === 0) cut = Math.max(cut, 1);
  const tools =
    header.querySelector('[data-tool-placement]') ??
    document.querySelector('.placed-tools[data-tool-placement="rail"]');
  const ids = (root: Element | null | undefined) =>
    [...(root?.querySelectorAll('[data-testid^="tool-rail-"]') ?? [])].map(
      (node) => node.getAttribute('data-testid') ?? '',
    );
  const bar = tools?.querySelector('[role="toolbar"]');
  const menu = document.querySelector('[data-testid="tool-more-menu"]');
  const chip =
    bar?.querySelector('.placed-tool-trigger, .placed-tool-more')?.getBoundingClientRect().width ?? 0;
  // "Nothing live" in the live words' own font.
  const style = getComputedStyle(words);
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) throw new Error('No canvas');
  pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const floor = pen.measureText('Nothing live').width;
  // The sound's part: drawn, given way, and its room with it put back (its natural width, its name at most "Nothing
  // live"'s in its own font, and the line's gap), the header put back as it was in the same task.
  const soundPart = status.querySelector<HTMLElement>(':scope > [data-top-sound]');
  const soundHidden = soundPart !== null && header.hasAttribute('data-header-sound-hidden');
  const sound =
    soundPart && getComputedStyle(soundPart).position !== 'absolute'
      ? soundPart.getBoundingClientRect().width
      : 0;
  let soundRoom = 0;
  if (soundPart) {
    header.toggleAttribute('data-header-sound-hidden', false);
    const shrink = soundPart.style.flexShrink;
    soundPart.style.flexShrink = '0';
    const whole = soundPart.getBoundingClientRect().width;
    const name = soundPart.querySelector<HTMLElement>('[data-top-shortens]');
    let gives = 0;
    if (name) {
      const font = getComputedStyle(name);
      pen.font = `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
      const width = name.getBoundingClientRect().width;
      gives = Math.max(0, width - pen.measureText('Nothing live').width);
    }
    soundPart.style.flexShrink = shrink;
    header.toggleAttribute('data-header-sound-hidden', soundHidden);
    soundRoom = whole - gives + Number.parseFloat(getComputedStyle(status).columnGap || '0');
  }
  // The group's words: whether any is drawn, and the group's and Picture in Picture's width with them and without,
  // the header put back as it was in the same task (nothing is drawn in between).
  // Picture in Picture in the group (the tools on their rail) is the group's width already.
  const worded = () =>
    [...header.querySelectorAll('[data-top-group], [data-top-pip]')]
      .filter((part) => !part.parentElement?.closest('[data-top-group]'))
      .reduce((sum, part) => sum + part.getBoundingClientRect().width, 0);
  const shownWords = [...header.querySelectorAll('[data-header-words]')].some(
    (part) => part.getBoundingClientRect().width > 1,
  );
  const fit = header.hasAttribute('data-header-words-fit');
  const now = worded();
  header.toggleAttribute('data-header-words-fit', !fit);
  const other = worded();
  header.toggleAttribute('data-header-words-fit', fit);
  // The network's badge's words in the flow (not its words for screen readers alone), with the icon put back after.
  const badge = header.querySelector('[data-testid="network-badge"]');
  const badgeWords = () =>
    [...(badge?.querySelectorAll(':scope > span > span') ?? [])]
      .filter((part) => /\p{L}/u.test(part.textContent) && getComputedStyle(part).position !== 'absolute')
      .reduce((sum, part) => sum + part.getBoundingClientRect().width, 0);
  const badgeIcon = header.hasAttribute('data-header-network-icon');
  const badgeShown = badgeWords();
  header.toggleAttribute('data-header-network-icon', false);
  const badgeRoom = badgeWords();
  header.toggleAttribute('data-header-network-icon', badgeIcon);
  return {
    placement: tools?.getAttribute('data-tool-placement') ?? null,
    chips: ids(bar).filter((id) => id !== 'tool-rail-scroll'),
    folded: ids(menu),
    cut,
    // A slide's line is two parts, and the name's own is what is cut (ui/lists/Truncate.tsx).
    short: Math.max(0, ...[words, ...words.children].map((part) => part.scrollWidth - part.clientWidth)),
    shown: words.getBoundingClientRect().width,
    floor,
    // The line stands in a pill: the room inside its end is taken too, as the bar itself reckons it.
    spare:
      place.getBoundingClientRect().right - right - Number.parseFloat(getComputedStyle(status).paddingRight),
    chip,
    words: words.textContent,
    title: words.getAttribute('title'),
    shownWords,
    wordsRoom: Math.abs(now - other),
    badgeWords: badgeShown,
    badgeIcon,
    badgeRoom,
    sound,
    soundHidden,
    soundRoom,
    soundName: soundPart?.textContent.trim() ?? '',
    tipWords: words.parentElement?.closest('[data-tip-words]')?.getAttribute('data-tip-words') ?? null,
  };
}

export const topBar = (win: Page) => win.evaluate(readTopBar);

/** Two frames after the fonts: the top bar measured and folded for what it now holds. */
export async function settle(win: Page) {
  await win.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          done();
        });
      });
    });
  });
}

/** What is wrong with the top bar `bar` by the rulings, as lines (none when it is right). */
export function topBarFaults(bar: TopBar): string[] {
  const out: string[] = [];
  if (bar.cut > 0) out.push(`"${bar.words}" cut ${String(bar.cut)} px`);
  // With the sound's part given way, the line's own tooltip has the sound's name after its words (the window's own,
  // audit topbar S3: data-tip-words is what it says).
  if (bar.soundHidden && bar.tipWords !== `${bar.words} · ${bar.soundName}`)
    out.push(`the sound's name given way and not in the line's tooltip ("${String(bar.tipWords)}")`);
  // With its own tooltip shown, no system title beside it, so two tips never disagree (sc-trproof's review of
  // b332d42842); with it not shown, the line's title as ever.
  if (bar.soundHidden && bar.title !== null)
    out.push(`the line's title ("${bar.title}") beside its own tooltip`);
  if (bar.short > 0) {
    // Only a live line shortens, its full words in its title (in its own tooltip, before the sound's name, while the
    // sound's part has given way: checked above), and never under the room "Nothing live" takes.
    if (bar.words === 'Nothing live') out.push(`"Nothing live" cut ${String(bar.short)} px`);
    if (!bar.soundHidden && bar.title !== bar.words)
      out.push(`"${bar.words}" shortened without its words in its title`);
    if (bar.shown < bar.floor - 1)
      out.push(
        `"${bar.words}" shortened to ${String(bar.shown)} px, under "Nothing live"'s ${String(bar.floor)}`,
      );
  }
  if (bar.placement === 'rail') {
    if (JSON.stringify(bar.chips) !== JSON.stringify(TOP_BAR_ORDER))
      out.push(`rail tools out of order: ${bar.chips.join(' ')}`);
    if (bar.folded.length !== 0) out.push(`Console rail folded tools: ${bar.folded.join(' ')}`);
  }
  if (bar.placement !== 'topbar' && bar.placement !== 'rail') return out;
  if (JSON.stringify([...bar.chips, ...bar.folded]) !== JSON.stringify(TOP_BAR_ORDER))
    out.push(`tools out of order: ${[...bar.chips, '|', ...bar.folded].join(' ')}`);
  if (bar.folded.length === 1) out.push(`one tool alone folded (${bar.folded.join('')})`);
  // A tool folds only for the floor: with the line shortened to "Nothing live"'s room, one fewer would not fit.
  const floorSpare = bar.spare + (bar.short > 0 ? Math.max(0, bar.shown - bar.floor) : 0);
  if (bar.folded.length > 0 && floorSpare >= bar.chip + MARGIN)
    out.push(
      `${String(bar.folded.length)} folded with ${String(floorSpare)} px to spare (a chip is ${String(bar.chip)})`,
    );
  // The group's words give way first: never shown with a tool folded, the line shortened, the network's badge its icon
  // or the sound's part given way, and shown where they fit.
  if (bar.shownWords && (bar.folded.length > 0 || bar.short > 0 || bar.badgeIcon || bar.soundHidden))
    out.push(
      `the group's words shown with ${String(bar.folded.length)} folded, the line ${String(bar.short)} px short${bar.badgeIcon ? ', the network badge its icon' : ''}${bar.soundHidden ? ", the sound's name given way" : ''}`,
    );
  // The network's badge gives up its words after the line and before any tool folds, and has them where they fit.
  if (bar.badgeWords > 1 && bar.folded.length > 0)
    out.push(
      `${String(bar.folded.length)} folded with the network badge's words shown (${String(bar.badgeWords)} px)`,
    );
  // (With the sound's part given way, its room comes back first.)
  const soundBack = bar.soundHidden ? bar.soundRoom : 0;
  if (bar.badgeIcon && bar.folded.length === 0 && floorSpare >= bar.badgeRoom + soundBack + MARGIN)
    out.push(
      `the network badge's words held back with ${String(floorSpare)} px to spare (they take ${String(bar.badgeRoom)})`,
    );
  // The sound's part gives way after the network badge's words and before any tool folds: never shown with a tool
  // folded, never given way with the badge's words shown, and shown where it fits (the lead's ruling of 16 Dec 2026).
  if (bar.sound > 1 && bar.folded.length > 0)
    out.push(`${String(bar.folded.length)} folded with the sound's name shown (${String(bar.sound)} px)`);
  if (bar.soundHidden && bar.badgeWords > 1)
    out.push(
      `the sound's name given way with the network badge's words shown (${String(bar.badgeWords)} px)`,
    );
  if (bar.soundHidden && bar.folded.length === 0 && floorSpare >= bar.soundRoom + MARGIN)
    out.push(
      `the sound's name held back with ${String(floorSpare)} px to spare (it takes ${String(bar.soundRoom)})`,
    );
  if (
    !bar.shownWords &&
    bar.wordsRoom > 0 &&
    bar.folded.length === 0 &&
    bar.short === 0 &&
    bar.spare >= bar.wordsRoom + soundBack + MARGIN
  )
    out.push(
      `the group's words held back with ${String(bar.spare)} px to spare (they take ${String(bar.wordsRoom)})`,
    );
  return out;
}

/**
 * The tools the top bar folds into More now (their ids, without `tool-rail-`), once it has settled, checked against
 * the measured rule: what is live whole or shortened as it may be, the fewest folded, from the last, never one alone.
 */
export async function expectTopBarFold(win: Page, where = 'the top bar'): Promise<string[]> {
  await settle(win);
  const bar = await topBar(win);
  expect(topBarFaults(bar), `${where}: folded as measured`).toEqual([]);
  return bar.folded.map((id) => id.replace(/^tool-rail-/u, ''));
}
