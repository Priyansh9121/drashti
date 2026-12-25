import type { ImportIssue } from '../../../shared/library/import';
import { SLIDES_MOST, type TextElement, type TextRun, type TextStyle } from '../../../shared/slides/model';
import { mainLang, mergeRuns, withDetectedLangs } from '../../../shared/words/text-runs';
import { decodeText } from '../media/decode';
import type { LegacyFontUse } from '../decks/legacy-fonts';
import { parseLyrics } from '../../../shared/words/lyrics';
import type { ParsedArrangement, ParsedGroup, ParsedPresentation, ParsedSlide } from '../work/model';

/*
 * Plain-text lyrics (the format is in src/shared/words/lyrics.ts): [Verse 1]
 * lines start groups, blank lines split slides, and a header again with no
 * words repeats that group, so the presentation gets an arrangement. A Word
 * file's lyrics (Session 26f, ./docx.ts) go through the same code, their
 * paragraphs as the lines, with the runs each line was typed in.
 */

/** Groups without text named one by one; a file of nothing but headings would fill the report. */
const EMPTY_GROUPS_NAMED = 20;

export const LYRICS_STYLE: TextStyle = {
  fontFamily: null,
  fontSize: 80,
  fontWeight: 500,
  color: '#ffffff',
  align: 'center',
  verticalAlign: 'middle',
  // New text (Sessions 31–36, I18N-2): room for Gujarati and Hindi marks.
  lineHeight: NEW_TEXT_LINE_HEIGHT,
  shadow: true,
};

// The usual colours for the usual group names: shared/slides/group-colors.ts (Session 26g: Chorus teal).
import { groupColor } from '../../../shared/slides/group-colors';
import { NEW_TEXT_LINE_HEIGHT } from '../../../shared/slides/model';
import { cutText, slidesHave } from '../../../shared/words/text';
export { groupColor };

/**
 * A Word file's lines as typed (Session 26f): each line's runs, by its text, in the order written (null for
 * a line with nothing to keep but its words), and the use of legacy fonts for the report.
 */
export interface TypedLines {
  runsOf(line: string): TextRun[] | null;
  legacy: LegacyFontUse;
}

function slideFromLines(kept: string[], typed?: TypedLines): ParsedSlide {
  // One run per line (a Word file's: its runs as typed, a legacy font's marked), each with the language of
  // its script; neighbours in the same language merge.
  const lineRuns = kept.flatMap((line, i): TextRun[] => {
    const own = typed?.runsOf(line) ?? [{ text: line }];
    if (i === kept.length - 1) return own;
    const last = own.length - 1;
    return own.map((r, j) => (j === last ? { ...r, text: `${r.text}\n` } : r));
  });
  const runs: TextRun[] = mergeRuns(withDetectedLangs(typed ? typed.legacy.apply(lineRuns) : lineRuns));
  const element: TextElement = {
    id: 'text',
    kind: 'text',
    frame: { x: 96, y: 96, width: 1728, height: 888 },
    text: kept.join('\n'),
    lang: mainLang(runs),
    style: LYRICS_STYLE,
  };
  if (runs.length > 1 || runs.some((r) => r.font !== undefined || r.legacy)) element.runs = runs;
  return { label: '', notes: '', background: null, enabled: true, elements: [element], cues: [] };
}

/** The file name without its folder or extension, as a presentation name. */
export function nameFromFile(fileName: string): string {
  const base = fileName.split(/[\\/]/u).pop() ?? fileName;
  const name = base.replace(/\.[^.]+$/u, '').trim();
  return name === '' ? 'Untitled' : cutText(name, 200);
}

export function parseLyricsText(bytes: Uint8Array, fileName: string): ParsedPresentation {
  const decoded = decodeText(bytes);
  return lyricsPresentation(decoded.text, fileName, [...decoded.issues]);
}

/**
 * Lyrics as text made into a presentation, by the format's rules (src/shared/words/lyrics.ts); `issues` so far
 * (the file's own) are kept. `typed`: a Word file's lines as typed.
 */
export function lyricsPresentation(
  text: string,
  fileName: string,
  issues: ImportIssue[],
  typed?: TypedLines,
): ParsedPresentation {
  const parsed = parseLyrics(text, undefined, true);
  if (parsed.droppedSlides > 0) {
    issues.push({
      severity: 'warning',
      code: 'too-many-slides',
      message: `Only the first ${SLIDES_MOST.toLocaleString('en')} slides were imported; ${parsed.droppedSlides} more were left out.`,
      fix: null,
    });
  }
  if (parsed.goOn.length > 0)
    issues.push({
      severity: 'warning',
      code: 'goes-on',
      message: `${slidesHave(parsed.goOn)} more words than one slide can hold, so they go on in the next${parsed.droppedSlides > 0 ? '' : ': none is left out'}. To choose where a slide ends, put an empty line there in the file, then import it again.`,
      fix: null,
    });
  for (const name of parsed.emptyGroups.slice(0, EMPTY_GROUPS_NAMED)) {
    issues.push({
      severity: 'info',
      code: 'empty-group',
      message: `The group [${name}] has no text, so it was left out.`,
      fix: null,
    });
  }
  const unnamed = parsed.emptyGroups.length - EMPTY_GROUPS_NAMED;
  if (unnamed > 0) {
    issues.push({
      severity: 'info',
      code: 'empty-group',
      message: `${unnamed.toLocaleString('en')} more ${unnamed === 1 ? 'group has no text, so it was' : 'groups have no text, so they were'} left out.`,
      fix: null,
    });
  }
  const groups: ParsedGroup[] = parsed.groups.map((g) => ({
    name: g.name,
    color: groupColor(g.name),
    slides: g.slides.map((lines) => slideFromLines(lines, typed)),
  }));
  // The song as written (with its repeats) is how it is sung: that arrangement is the one played.
  const arrangements: ParsedArrangement[] = parsed.repeats
    ? [{ name: 'As written', groups: parsed.order, ref: null }]
    : [];

  if (groups.length === 0) {
    issues.push({
      severity: 'error',
      code: 'no-slides',
      message:
        'The file has no text to make slides from. If its words should be there, copy it again, then import it again.',
      fix: null,
    });
  }
  return {
    name: nameFromFile(fileName),
    ref: null,
    width: 1920,
    height: 1080,
    notes: '',
    groups,
    arrangements,
    selectedArrangement: parsed.repeats ? 0 : null,
    media: [],
    issues,
  };
}
