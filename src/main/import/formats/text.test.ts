import { describe, expect, it } from 'vitest';
import type { TextElement } from '../../../shared/slides/model';
import { slideElementSchema } from '../../../shared/slides/model-schema';
import { groupColor, LYRICS_STYLE, nameFromFile, parseLyricsText } from './text';

const parse = (text: string, name = 'Placeholder Song.txt') => parseLyricsText(Buffer.from(text), name);
const texts = (p: ReturnType<typeof parse>) =>
  p.groups.map((g) => [g.name, g.slides.map((s) => (s.elements[0] as TextElement).text)]);

describe('parseLyricsText', () => {
  it('splits slides at blank lines and starts groups at [headers]', () => {
    const p = parse(
      [
        '[Verse 1]',
        'Placeholder line one',
        'Placeholder line two',
        '',
        'Placeholder line three',
        '',
        '',
        '[Chorus]',
        'Placeholder chorus',
        '',
      ].join('\n'),
    );
    expect(p.name).toBe('Placeholder Song');
    expect(texts(p)).toEqual([
      ['Verse 1', ['Placeholder line one\nPlaceholder line two', 'Placeholder line three']],
      ['Chorus', ['Placeholder chorus']],
    ]);
    expect(p.groups.map((g) => g.color)).toEqual(['#3e63dd', '#ffc53d']);
    expect(p.arrangements).toEqual([]);
    expect(p.issues).toEqual([]);
    expect(p.ref).toBeNull();
  });

  it('puts text before the first header into a group with no name', () => {
    const p = parse('Placeholder title\n\n[Verse]\nPlaceholder verse');
    expect(texts(p)).toEqual([
      ['', ['Placeholder title']],
      ['Verse', ['Placeholder verse']],
    ]);
  });

  it('turns a repeated header with no text into an arrangement', () => {
    const p = parse('[Verse 1]\nV1\n\n[Chorus]\nC\n\n[Verse 2]\nV2\n\n[Chorus]\n\n[chorus]\n');
    expect(p.groups.map((g) => g.name)).toEqual(['Verse 1', 'Chorus', 'Verse 2']);
    expect(p.arrangements).toEqual([{ name: 'As written', groups: [0, 1, 2, 1, 1], ref: null }]);
    // As written is how it is sung: it is the arrangement played.
    expect(p.selectedArrangement).toBe(0);
  });

  it('leaves out a header with no text that repeats nothing, and says so', () => {
    const p = parse('[Verse]\nV\n\n[Bridge]\n');
    expect(p.groups.map((g) => g.name)).toEqual(['Verse']);
    expect(p.issues.map((i) => i.code)).toEqual(['empty-group']);
  });

  it('handles Windows and old Mac line endings, tabs and trailing spaces', () => {
    const p = parse('[Verse]\r\nfirst\tline  \r\nsecond\r\r\nthird\rfourth');
    expect(texts(p)).toEqual([['Verse', ['first line\nsecond', 'third\nfourth']]]);
  });

  it('gives each line the language of its script, and one box styled runs when they differ', () => {
    const p = parse('નમૂનાની પહેલી પંક્તિ\nNamūnānī pahelī paṅkti\n\nPlaceholder English only');
    const [mixed, english] = p.groups[0]?.slides.map((s) => s.elements[0] as TextElement) ?? [];
    expect(mixed?.lang).toBe('gu');
    expect(mixed?.runs).toEqual([
      { text: 'નમૂનાની પહેલી પંક્તિ\n', lang: 'gu' },
      { text: 'Namūnānī pahelī paṅkti', lang: 'translit' },
    ]);
    expect(english?.lang).toBe('en');
    expect(english?.runs).toBeUndefined();
    for (const el of [mixed, english]) expect(slideElementSchema.safeParse(el).success).toBe(true);
  });

  it('reports a file with no text', () => {
    const p = parse('\n\n  \n[Verse]\n');
    expect(p.groups).toEqual([]);
    expect(p.issues.map((i) => i.code)).toEqual(['empty-group', 'no-slides']);
  });

  it('goes on in the next slide when one is too long for its text box, and says so', () => {
    const p = parse('x'.repeat(25_000));
    const texts = p.groups[0]?.slides.map((slide) => (slide.elements[0] as TextElement).text);
    expect(texts).toEqual(['x'.repeat(20_000), 'x'.repeat(5000)]);
    expect(p.issues.map((i) => i.code)).toEqual(['goes-on']);
  });

  it('says nothing is left out only where nothing is', () => {
    const p = parse(`${'Placeholder\n\n'.repeat(1998)}${'Placeholder words. '.repeat(4800)}`);
    expect(p.issues.map((i) => i.code)).toEqual(['too-many-slides', 'goes-on']);
    expect(p.issues[0]?.message).toContain('left out');
    expect(p.issues[1]?.message).toMatch(/^Slide 1999 has more words .* go on in the next\. To choose/u);
  });

  it('names presentations after the file', () => {
    expect(nameFromFile('/a/b/Placeholder Song.txt')).toBe('Placeholder Song');
    expect(nameFromFile('C:\\Lyrics\\Other Song.TXT')).toBe('Other Song');
    expect(nameFromFile('/a/.txt')).toBe('Untitled');
  });

  it('colours the usual group names', () => {
    expect(groupColor('Verse 2')).toBe('#3e63dd');
    expect(groupColor('Pre-Chorus')).toBe('#f76b15');
    // Chorus gold since alpha.31 (teal from Session 26g): no red among the defaults, too near LIVE.
    expect(groupColor('CHORUS')).toBe('#ffc53d');
    expect(groupColor('ટેક')).toBe('#ffc53d');
    expect(groupColor('Bridge')).toBe('#8ec5ff');
    expect(groupColor('Ending')).toBe('#a7b0c0');
    expect(groupColor('Announcement')).toBeNull();
  });
});

describe('lyrics', () => {
  it('get 1.35 between their lines, room for Gujarati and Hindi marks (Sessions 31–36, I18N-2)', () => {
    expect(LYRICS_STYLE.lineHeight).toBe(1.35);
  });
});
