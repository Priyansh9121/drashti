import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_FONT_CHOICES } from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import type { TextElement, TextRun } from '../../../../shared/slides/model';
import { facesChange, familiesIn, fontFamilyFor, textFontLists } from './fonts';

/*
 * A text box measured where it is drawn (a thumbnail's, the slide editor's) draws and measures its words again when a
 * font it is drawn in arrives, and only then (owner's item 7, second track): each of the Lower Thirds studio's 50 faces
 * loads once the operator window has drawn (studio-fonts.ts), and each `loadingdone` drew and measured again every
 * thumbnail's words, none of which is in a studio font.
 */

function box(runs?: TextRun[], fontFamily: string | null = null): TextElement {
  return {
    id: 'placeholder-box',
    kind: 'text',
    frame: { x: 0, y: 0, width: 800, height: 300 },
    text: runs ? runs.map((r) => r.text).join('') : 'Placeholder words',
    lang: 'en',
    ...(runs ? { runs } : {}),
    style: {
      fontFamily,
      fontSize: 40,
      fontWeight: 400,
      color: '#ffffff',
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1.2,
      shadow: false,
      shrinkToFit: true,
    },
  };
}

const face = (family: string) => ({ family });
const studioFaces = LOWER_THIRD_FONT_CHOICES.filter((c) => c.bundled === 'studio').flatMap((c) =>
  c.families.map(face),
);

describe('which arriving fonts can change a text box’s words', () => {
  it('a box in the bundled fonts: theirs, in any language, never a studio face', () => {
    const families = familiesIn(textFontLists(box()));
    for (const family of ['Noto Sans', 'Noto Sans Gujarati', 'Noto Sans Devanagari'])
      expect(facesChange(families, [face(family)]), family).toBe(true);
    // As FontFace.family may give it: quoted, or in another case.
    expect(facesChange(families, [face('"Noto Sans Gujarati"')])).toBe(true);
    expect(facesChange(families, [face("'noto sans'")])).toBe(true);
    expect(studioFaces.length).toBeGreaterThan(0);
    for (const f of studioFaces) expect(facesChange(families, [f]), f.family).toBe(false);
  });

  it('a box’s own font, its substitutes, a run’s and a bullet’s own fonts', () => {
    const runs: TextRun[] = [
      { text: 'Placeholder one ', font: 'Placeholder Run Font' },
      {
        text: 'Placeholder two',
        lang: 'gu',
        paragraph: { align: 'left', bullet: '•', bulletFont: 'Placeholder Bullet Font' },
      },
    ];
    const families = familiesIn(textFontLists(box(runs, 'Arial')));
    for (const family of [
      'Arial',
      'Liberation Sans',
      'Placeholder Run Font',
      'Placeholder Bullet Font',
      'Noto Sans',
    ])
      expect(facesChange(families, [face(family)]), family).toBe(true);
    expect(facesChange(families, [face('Placeholder Unused Font')])).toBe(false);
    // One of several faces that arrived together is enough.
    expect(facesChange(families, [face('Placeholder Unused Font'), face('Placeholder Run Font')])).toBe(true);
  });

  it('a box in one of the studio’s fonts: that font’s faces', () => {
    const choice = LOWER_THIRD_FONT_CHOICES.find((c) => c.bundled === 'studio');
    expect(choice).toBeDefined();
    if (!choice) return;
    const families = familiesIn(textFontLists(box(undefined, choice.name)));
    expect(fontFamilyFor(choice.name, null)).toContain(choice.families[0]);
    for (const family of choice.families) expect(facesChange(families, [face(family)]), family).toBe(true);
  });

  it('a face as the browser names one of its @font-face rules (plainly, CI 47009: "Mukta"), not a name with quotes in it', () => {
    const families = familiesIn(textFontLists(box(undefined, 'Placeholder Own Font')));
    expect(facesChange(families, [face('Placeholder Own Font')])).toBe(true);
    expect(facesChange(families, [face('placeholder own font')])).toBe(true);
    // A family whose own name has quote characters in it, as CSS writes one ("\"x\"": a face made in script from the
    // string '"x"' may be named so) is another family: no box is drawn in it.
    expect(facesChange(families, [face('"\\"Placeholder Own Font\\""')])).toBe(false);
  });

  it('with no face named, any could have arrived: the box measures again', () => {
    expect(facesChange(familiesIn(textFontLists(box())), [])).toBe(true);
    expect(facesChange(familiesIn(textFontLists(box())), undefined)).toBe(true);
  });
});
