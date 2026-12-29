import type { ImportIssue } from '../../../../shared/library/import';
import { plural } from '../../../../shared/words/text';
import { MAX_AUTO_ADVANCE_MS } from '../../../../shared/slides/model';
import type { ParsedPresentation, ParsedSlide } from '../../work/model';
import { parseXml, type XmlNode } from '../../files/xml';
import { readZipEntries } from '../../files/zip';

/*
 * How a PowerPoint deck's slide show runs (alpha.27, the owner's "loop continuously until Esc"; PowerPoint's Set Up
 * Slide Show, p:showPr): whether it loops continuously, and whether it uses its slides' own timings ("Using timings,
 * if present", PowerPoint's default). A deck that loops comes in looping: after its last slide its first, by Next as
 * by its slides' own time. A deck that uses its timings keeps each slide's own "after N s" as the slide's Moves on by
 * itself. The native deck, PowerPoint's movie of it and its pictures all come in through `withDeckShow`.
 */

export interface DeckShow {
  /** Loop continuously until Esc. */
  loop: boolean;
  /** Its slides move on by their own timings: true unless its show says useTimings "0" or "false". */
  timings: boolean;
}

/** A deck that says nothing of its show: PowerPoint's own defaults. */
export const DECK_SHOW_DEFAULT: DeckShow = { loop: false, timings: true };

/** Where a deck keeps its p:showPr: its show properties, or (older files) the presentation. */
export const SHOW_PARTS = ['ppt/presProps.xml', 'ppt/presentation.xml'] as const;

const yes = (value: string | undefined) => value === '1' || value === 'true';
const no = (value: string | undefined) => value === '0' || value === 'false';

function showPr(node: XmlNode): XmlNode | null {
  for (const child of node.children) {
    if (child.name === 'p:showPr') return child;
    const found = showPr(child);
    if (found) return found;
  }
  return null;
}

/**
 * The deck's show from its parts (by name, SHOW_PARTS): the first that has a p:showPr, else PowerPoint's defaults. A
 * part that cannot be read says nothing of it: the deck comes in as it would without it.
 */
export function readDeckShow(parts: ReadonlyMap<string, Buffer>): DeckShow {
  for (const name of SHOW_PARTS) {
    const xml = parts.get(name);
    if (xml === undefined) continue;
    let node: XmlNode | null;
    try {
      node = showPr(parseXml(xml.toString('utf8')));
    } catch {
      node = null;
    }
    if (node) return { loop: yes(node.attrs['loop']), timings: !no(node.attrs['useTimings']) };
  }
  return DECK_SHOW_DEFAULT;
}

/** A .pptx's show (readDeckShow), read from the file; PowerPoint's defaults for a file whose parts cannot be read. */
export async function readDeckShowOf(path: string): Promise<DeckShow> {
  const wanted = new Set<string>(SHOW_PARTS);
  return readZipEntries(path, (name) => wanted.has(name)).then(readDeckShow, () => DECK_SHOW_DEFAULT);
}

const info = (code: string, message: string): ImportIssue => ({ severity: 'info', code, message, fix: null });

/**
 * The presentation as the deck's show runs it: looping when the deck loops, and each slide that moved on by itself in
 * the deck (`advanceOf`, its "after N s") moving on by itself here too when the show uses its timings; a slide's own
 * time already set is kept. The report says so, in place of any line of the deck's own on its timings.
 */
export function withDeckShow(
  parsed: ParsedPresentation,
  show: DeckShow,
  advanceOf: (slide: ParsedSlide) => number | null | undefined,
): void {
  if (show.loop) {
    parsed.loop = true;
    parsed.issues.push(
      info(
        'deck-loop',
        'The deck loops continuously: after its last slide, the first comes again (the editor’s Loop back to the first slide).',
      ),
    );
  }
  const timed = parsed.groups
    .flatMap((group) => group.slides)
    .flatMap((slide) => {
      const ms = advanceOf(slide);
      return ms !== null && ms !== undefined && ms > 0
        ? [{ slide, ms: Math.min(MAX_AUTO_ADVANCE_MS, Math.max(100, Math.round(ms))) }]
        : [];
    });
  if (timed.length === 0) return;
  if (show.timings) for (const { slide, ms } of timed) slide.autoAdvanceMs ??= ms;
  parsed.issues = parsed.issues.filter((issue) => issue.code !== 'deck-advance');
  parsed.issues.push(
    info(
      'deck-advance',
      show.timings
        ? `${plural(timed.length, 'slide moves on by itself', 'slides move on by themselves')} after some seconds, as in the deck (each slide’s Moves on by itself, in the editor).`
        : `${plural(timed.length, 'slide moved on by itself', 'slides moved on by themselves')} after some seconds in the deck: in Drashti each waits for Next (a Repeat Slides playlist moves on by itself).`,
    ),
  );
}
