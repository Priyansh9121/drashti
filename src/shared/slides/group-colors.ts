/*
 * The default colours of groups (Verse, Chorus…), Session 26g: shown as a strip beside a slide's
 * number, never behind text. There is no red among them, because red sits too close to LIVE: every
 * one is at least 10 (CIEDE2000) from the live colour in usual colour vision and in simulated
 * protanopia, deuteranopia and tritanopia (group-colors.test.ts). Since alpha.31 none is teal,
 * purple or cyan, which the owner's design rules leave out. Groups already made, and colours a
 * presentation brings with it (an import from ProPresenter, say), keep their own as stored.
 */

export const GROUP_COLOURS = {
  gold: '#ffc53d',
  blue: '#3e63dd',
  orange: '#f76b15',
  sky: '#8ec5ff',
  silver: '#a7b0c0',
  cream: '#f0d9a8',
} as const;

/** The colours offered for a group, in the order a new group takes them. */
export const GROUP_COLORS = Object.values(GROUP_COLOURS);

/** The three colours groups had until alpha.30, and what each is drawn in since. */
const EARLIER: Readonly<Record<string, string>> = {
  '#12a594': GROUP_COLOURS.gold,
  '#8e4ec6': GROUP_COLOURS.sky,
  '#00a2c7': GROUP_COLOURS.silver,
};

/** A group's colour as it is drawn: its own as stored, but for the earlier defaults, drawn in today's. */
export const drawnGroupColor = (stored: string | null): string | null =>
  stored === null ? null : (EARLIER[stored] ?? stored);

/** The usual colours for the usual group names, so groups stand apart in the slide grid. */
export function groupColor(name: string): string | null {
  const n = name.toLowerCase().replace(/[\d\s.:#-]+$/u, '');
  const starts = (...prefixes: string[]) => prefixes.some((p) => n.startsWith(p));
  if (starts('verse', 'stanza', 'pad')) return GROUP_COLOURS.blue;
  if (starts('pre-chorus', 'prechorus')) return GROUP_COLOURS.orange;
  if (starts('chorus', 'refrain', 'tek', 'ટેક', 'टेक')) return GROUP_COLOURS.gold;
  if (starts('bridge')) return GROUP_COLOURS.sky;
  if (starts('intro', 'outro', 'ending', 'tag', 'coda')) return GROUP_COLOURS.silver;
  return null;
}

/** A new group's colour: its name's usual colour, else the first default no other group is drawn in. */
export function newGroupColor(name: string, used: ReadonlySet<string | null>): string {
  const drawn = new Set([...used].map(drawnGroupColor));
  return groupColor(name) ?? GROUP_COLORS.find((c) => !drawn.has(c)) ?? GROUP_COLOURS.gold;
}
