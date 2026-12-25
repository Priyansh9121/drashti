import { parseLyrics } from '../../../shared/words/lyrics';
import {
  type Lang,
  SLIDES_MOST,
  TEXT_MOST,
  type TextElement,
  type TextRun,
  type TextStyle,
} from '../../../shared/slides/model';
import type { SlideLook } from '../../../shared/decks/slide-edit';
import { slidesHave } from '../../../shared/words/text';
import { mainLang, mergeRuns, withDetectedLangs } from '../../../shared/words/text-runs';
import type { ContentRows } from '../../db/library/content';
import { elementFromRow, type NewPresentation } from '../../db/library/presentations';
import { groupColor } from '../../import/formats/text';

/*
 * Words put on slides: a new presentation from pasted words (the lyrics format of src/shared/words/lyrics.ts) in the
 * theme's look, and what is said when a slide would get more words than one text box holds.
 */

interface TextProps {
  text: string;
  lang: Lang | null;
  style: TextStyle;
  runs?: TextRun[];
}

/** How a slide looks in a group that has none yet: the theme's text box. */
export type NewSlideLook = SlideLook;

const inOrder = <T extends { position: number }>(list: readonly T[]) =>
  [...list].sort((a, b) => a.position - b.position);

/** A text box in the theme's look for these lines: each line in its language's look. */
export function lookText(lines: readonly string[], look: NewSlideLook): TextProps {
  const runs = mergeRuns(
    withDetectedLangs(lines.map((line, i) => ({ text: i < lines.length - 1 ? `${line}\n` : line }))).map(
      (r) => ({
        ...(r.lang ? (look.langs[r.lang] ?? {}) : {}),
        ...r,
      }),
    ),
  );
  const props: TextProps = { text: lines.join('\n'), lang: mainLang(runs), style: look.style };
  if (runs.length > 1 || runs.some((r) => Object.keys(r).length > 2)) props.runs = runs;
  return props;
}

/**
 * Why changed words cannot be saved, said to the operator: more on a slide than one text box holds, which could not be
 * read back, so the slide would show none of them. Null when they all fit.
 */
export function tooManyWords(before: ContentRows, after: ContentRows): { ok: false; message: string } | null {
  const was = new Map(before.elements.map((row) => [row.id, row.props]));
  const changed = after.elements.filter((row) => row.kind === 'text' && row.props !== was.get(row.id));
  const full = new Set(
    changed
      .filter((row) => row.props.length > TEXT_MOST.letters && !elementFromRow(row))
      .map((row) => row.slide_id),
  );
  if (full.size === 0) return null;
  const numbers = inOrder(after.groups)
    .flatMap((g) => inOrder(after.slides.filter((s) => s.group_id === g.id)))
    .flatMap((s, i) => (full.has(s.id) ? [i + 1] : []));
  return {
    ok: false,
    message: `${slidesHave(numbers)} more words than one slide can hold (${TEXT_MOST.letters.toLocaleString('en')} letters), so nothing was saved: put some of them on a slide of their own, then try again.`,
  };
}

/**
 * Why words are not saved that make more slides than one presentation holds, said to the operator: the last of them
 * would be lost. Null when they all fit.
 */
export function tooManySlides(text: string): { ok: false; message: string } | null {
  const more = parseLyrics(text, undefined, true).droppedSlides;
  if (more === 0) return null;
  const said = (slides: number) => slides.toLocaleString('en');
  return {
    ok: false,
    message: `These words make ${said(SLIDES_MOST + more)} slides, ${said(more)} more than one presentation can hold (${said(SLIDES_MOST)}), so nothing was saved: make two presentations of them.`,
  };
}

/** A new presentation from pasted words, in the theme's look. Null when there are no words. */
export function presentationFromWords(
  libraryId: string,
  name: string,
  text: string,
  look: NewSlideLook,
  size = { width: 1920, height: 1080 },
): NewPresentation | null {
  const parsed = parseLyrics(text, undefined, true);
  if (parsed.groups.length === 0) return null;
  return {
    libraryId,
    name,
    width: size.width,
    height: size.height,
    groups: parsed.groups.map((g) => ({
      name: g.name,
      color: groupColor(g.name),
      slides: g.slides.map((lines) => {
        const props = lookText(lines, look);
        const element: TextElement = { id: 'text', kind: 'text', frame: look.frame, ...props };
        return { elements: [element], background: look.background };
      }),
    })),
    arrangements: parsed.repeats ? [{ name: 'As written', groups: parsed.order }] : [],
    selectedArrangement: parsed.repeats ? 0 : null,
    source: { kind: 'drashti', path: null, ref: null, importedAt: null },
  };
}
