import { contrastRatio, luminance, WORDS_CONTRAST_AIM } from '../../../../shared/words/contrast';
import { channels31 } from './answers';

/*
 * The light that crosses words saying that work is running (ui/movement/Answers31.tsx): which words those are, and its two
 * colours. The words stay readable at every moment (7:1, shared/words/contrast.ts): both colours are worked out against what
 * the words stand on, and anything between two such colours keeps it too.
 */

/** "Importing…", "Making a 720p copy… 40%": a doing word first, and not over yet. Never "Import…". */
export const workingWords31 = (words: string): boolean =>
  /^\p{Lu}\p{Ll}+ing\b(?:[^.!?…]|\.(?=\S))*…(?:\s*\d+\s*%)?$/u.test(words.trim());

/**
 * "Saved to Documents.", "3 presentations imported": a notice of work that ended well has a tick. Not where some of it
 * did not, or where it is a question or a warning.
 */
export const endedWell31 = (words: string): boolean =>
  /\b(?:saved|imported|exported|copied|downloaded|added|installed|recorded)\b/iu.test(words) &&
  !/\b(?:not|no|could|couldn[’']t|can[’']t|cannot|failed|unless|until|if|before|already|only|but|missing|stopped)\b|n[’']t\b|\?/iu.test(
    words,
  );

type Colour = readonly [number, number, number];
export const hex31 = (c: Colour): string =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mixed = (top: Colour, share: number, under: Colour): Colour => [
  top[0] * share + under[0] * (1 - share),
  top[1] * share + under[1] * (1 - share),
  top[2] * share + under[2] * (1 - share),
];
const COLOURS = /#[\da-f]{3,8}\b|(?:rgba?|hsla?|color|ok(?:lab|lch)|la[bh]|lch)\([^()]*\)/giu;

const MOST_GROUNDS = 64;
/** Every colour the words may stand on: a button's face is a gradient. None where a picture is behind them. */
export function groundsUnder31(node: Element): Colour[] {
  const doc = node.ownerDocument;
  const over: (readonly [number, number, number, number])[][] = [];
  for (let at: Element | null = node; at; at = at.parentElement) {
    const { backgroundColor, backgroundImage } = getComputedStyle(at);
    if (backgroundImage.includes('url(')) return [];
    const flat = channels31(backgroundColor, doc);
    const lit = (backgroundImage.match(COLOURS) ?? []).map((colour) => channels31(colour, doc));
    if (lit.length > 0) over.push([...lit, [0, 0, 0, 0]]);
    if (flat[3] > 0) over.push([flat]);
    if (flat[3] < 0.99) continue;
    let grounds: Colour[] = [[flat[0], flat[1], flat[2]]];
    // Pools of light drift over the window's own ground (styles/light.css): it is that at their strongest too.
    const lit31 = getComputedStyle(doc.documentElement).getPropertyValue('--console-wbg').trim();
    if (lit31 !== '' && at.matches('[data-light-ground31]')) {
      const [r, g, b] = channels31(lit31, doc);
      grounds.push([r, g, b]);
    }
    for (const layer of over.reverse().slice(1))
      grounds = grounds
        .flatMap((under) => layer.map(([r, g, b, a]) => mixed([r, g, b], a, under)))
        .slice(0, MOST_GROUNDS);
    return grounds;
  }
  return [];
}

/**
 * The words' own colour while work runs, and the light's. Words that stand out more than they need to are a little
 * quieter meanwhile, so that the light is seen to pass; words with nothing to spare keep their colour, and the light is
 * the brighter one.
 */
export function workColours31(
  words: Colour,
  grounds: readonly Colour[],
): { base: string; band: string } | null {
  const first = grounds[0];
  if (!first) return null;
  const worst = (colour: Colour) =>
    Math.min(...grounds.map((ground) => contrastRatio(hex31(colour), hex31(ground))));
  const least = Math.min(worst(words), WORDS_CONTRAST_AIM + 0.2);
  // The light is on the words' own side of the ground, or a moment between the two would be the ground's own colour.
  const far: Colour = luminance(hex31(words)) > luminance(hex31(first)) ? [255, 255, 255] : [0, 0, 0];
  const band = worst(far) > worst(words) ? far : words;
  let base = words;
  for (let share = 0.98; share >= 0.5; share -= 0.02) {
    const quieter = mixed(words, share, first);
    if (worst(quieter) < least) break;
    base = quieter;
  }
  return { base: hex31(base), band: hex31(band) };
}

/** Sets the light's two colours on words, for what they and the ground under them are now (ui/movement/answers31.css). */
export function lightWords31(node: HTMLElement): void {
  node.style.removeProperty('--work-base31');
  node.style.removeProperty('--work-band31');
  // A button that turns itself off for its work eases to its new colours: read where they go, not where they were.
  const control = node.closest<HTMLElement>('button');
  const eases = control?.style.transition ?? '';
  if (control) control.style.transition = 'none';
  const [r, g, b] = channels31(getComputedStyle(node).color, node.ownerDocument);
  const colours = workColours31([r, g, b], groundsUnder31(node));
  if (control) control.style.transition = eases;
  if (!colours) return;
  node.style.setProperty('--work-base31', colours.base);
  node.style.setProperty('--work-band31', colours.band);
}
