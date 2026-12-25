import { describe, expect, it } from 'vitest';
import type { ParsedPresentation, ParsedSlide } from '../../work/model';
import { DECK_SHOW_DEFAULT, readDeckShow, withDeckShow } from './show-setup';

/*
 * A deck's slide show as it was set up (alpha.27 loop, ./show-setup.ts): p:showPr read from its show properties or
 * (older files) its presentation part, PowerPoint's defaults when it says nothing, and the presentation it makes.
 */

const NS = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const parts = (entries: Record<string, string>) =>
  new Map(Object.entries(entries).map(([name, xml]) => [name, Buffer.from(xml, 'utf8')]));
const props = (showPr: string) => `<p:presentationPr ${NS}>${showPr}</p:presentationPr>`;

const slide = (autoAdvanceMs?: number | null): ParsedSlide => ({
  label: '',
  notes: '',
  background: null,
  enabled: true,
  elements: [],
  cues: [],
  ...(autoAdvanceMs === undefined ? {} : { autoAdvanceMs }),
});
const presentation = (slides: ParsedSlide[]): ParsedPresentation => ({
  name: 'Placeholder deck',
  ref: null,
  width: 1920,
  height: 1080,
  notes: '',
  groups: [{ name: '', color: null, slides }],
  arrangements: [],
  selectedArrangement: null,
  media: [],
  issues: [],
});

describe('a deck’s slide show as it was set up', () => {
  it('reads Loop continuously and Using timings from its show properties', () => {
    expect(
      readDeckShow(parts({ 'ppt/presProps.xml': props('<p:showPr loop="1" showNarration="1"/>') })),
    ).toEqual({
      loop: true,
      timings: true,
    });
    expect(
      readDeckShow(parts({ 'ppt/presProps.xml': props('<p:showPr loop="true" useTimings="false"/>') })),
    ).toEqual({ loop: true, timings: false });
    expect(readDeckShow(parts({ 'ppt/presProps.xml': props('<p:showPr useTimings="0"/>') }))).toEqual({
      loop: false,
      timings: false,
    });
  });

  it('reads an older file’s from its presentation part, and PowerPoint’s defaults when it says nothing', () => {
    expect(
      readDeckShow(
        parts({
          'ppt/presProps.xml': props(''),
          'ppt/presentation.xml': `<p:presentation ${NS}><p:showPr loop="1"/></p:presentation>`,
        }),
      ),
    ).toEqual({ loop: true, timings: true });
    expect(readDeckShow(parts({}))).toEqual(DECK_SHOW_DEFAULT);
    expect(DECK_SHOW_DEFAULT).toEqual({ loop: false, timings: true });
  });

  it('takes a show part that is not XML as saying nothing', () => {
    expect(readDeckShow(parts({ 'ppt/presProps.xml': '<p:presentationPr><p:showPr loop="1"' }))).toEqual(
      DECK_SHOW_DEFAULT,
    );
  });

  it('keeps a slide’s own time already set, leaves out a time of 0, and says it of one slide in the singular', () => {
    const own = slide(3000);
    const timed = slide();
    const nought = slide();
    const parsed = presentation([own, timed, nought]);
    const times = new Map<ParsedSlide, number>([
      [own, 8000],
      [timed, 4200.4],
      [nought, 0],
    ]);
    withDeckShow(parsed, { loop: false, timings: true }, (s) => times.get(s));
    expect([own.autoAdvanceMs, timed.autoAdvanceMs, nought.autoAdvanceMs]).toEqual([3000, 4200, undefined]);
    expect(parsed.loop).toBeUndefined();
    expect(parsed.issues.map((i) => i.message)).toEqual([
      '2 slides move on by themselves after some seconds, as in the deck (each slide’s Moves on by itself, in the editor).',
    ]);
    const one = presentation([slide()]);
    withDeckShow(one, { loop: false, timings: true }, () => 2000);
    expect(one.issues.map((i) => i.message)).toEqual([
      '1 slide moves on by itself after some seconds, as in the deck (each slide’s Moves on by itself, in the editor).',
    ]);
  });

  it('says the deck’s timings once, in place of any line the deck’s movie gave them', () => {
    const parsed = presentation([slide()]);
    parsed.issues.push({ severity: 'info', code: 'deck-advance', message: 'An earlier line.', fix: null });
    withDeckShow(parsed, { loop: true, timings: false }, () => 5000);
    expect(parsed.loop).toBe(true);
    expect(parsed.groups[0]?.slides[0]?.autoAdvanceMs).toBeUndefined();
    expect(parsed.issues.map((i) => i.code)).toEqual(['deck-loop', 'deck-advance']);
    expect(parsed.issues[1]?.message).toBe(
      '1 slide moved on by itself after some seconds in the deck: in Drashti each waits for Next (a Repeat Slides playlist moves on by itself).',
    );
  });
});
