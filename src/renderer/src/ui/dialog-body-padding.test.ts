import { describe, expect, it } from 'vitest';

/*
 * A dialog's body has px-5 and py-4 of its own (ui/dialogs/Dialog.tsx). A bodyClassName that asks for less only gets it marked
 * important (alpha.27, ui-dialogs11's second pass): Tailwind writes p-* before px-* and py-* in the sheet, and smaller
 * values before larger ones, so a plain p-0, px-3 or py-2 loses to the body's own whatever its order in the class list.
 * The manual and the guides asked for p-0 and kept 20 px either side until alpha.27: their toolbar's line stopped 20 px
 * short of each edge and the search field, the chapters and the words all stood 20 px in from the title.
 * Read from the code as text: each <Dialog …>'s bodyClassName.
 */

const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Each <Dialog …> tag's bodyClassName (a plain string), where it is. */
const bodies = Object.entries(sources).flatMap(([file, text]) => {
  const found: { at: string; classes: string[] }[] = [];
  const tag = /<Dialog\s/gu;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    // The tag's end: the first > outside braces.
    let depth = 0;
    let i = m.index + m[0].length;
    for (; i < text.length; i++) {
      const c = text[i];
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      else if (c === '>' && depth === 0) break;
    }
    const body = /\bbodyClassName="([^"]*)"/u.exec(text.slice(m.index, i))?.[1];
    if (body === undefined) continue;
    const line = text.slice(0, m.index).split('\n').length;
    found.push({ at: `${file.replace('../', '')}:${String(line)}`, classes: body.split(/\s+/u) });
  }
  return found;
});

/** A padding class that loses to the body's own px-5 py-4 unless marked important. */
function loses(cls: string): boolean {
  if (cls.endsWith('!')) return false;
  const m = /^(p|px|py)-(\d+(?:\.\d+)?)$/u.exec(cls);
  if (!m) return false;
  const [, side, size] = m;
  const n = Number(size);
  if (side === 'p') return true;
  return side === 'px' ? n < 5 : n < 4;
}

describe('a dialog body’s own padding', () => {
  it('reads the dialogs’ bodies, the manual’s and the guides’ among them', () => {
    expect(bodies.length).toBeGreaterThan(10);
    expect(bodies.some((b) => b.at.startsWith('help/ManualDialog.tsx'))).toBe(true);
    expect(bodies.some((b) => b.at.startsWith('help/GuidesDialog.tsx'))).toBe(true);
  });

  it('is only ever made smaller marked important (p-0!), never by a plain class that loses', () => {
    const odd = bodies.flatMap((b) => b.classes.filter(loses).map((cls) => `${b.at}: ${cls}`));
    expect(odd).toEqual([]);
  });

  it('the manual and the guides have none: their toolbar edge to edge', () => {
    for (const file of ['help/ManualDialog.tsx', 'help/GuidesDialog.tsx'])
      expect(bodies.find((b) => b.at.startsWith(file))?.classes, file).toContain('p-0!');
  });
});
