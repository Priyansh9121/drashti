import { describe, expect, it } from 'vitest';

/*
 * Every dialog's footer in one look (alpha.27, ui-dialogs11's second pass: the owner's "fix all UI issues"). Cancel or
 * Close is the same edged button in each, beside the main action. Until alpha.27 four dialogs drew Cancel or Close as a
 * ghost (no edge) and the timer's look pushed its Cancel to the far left, away from Save.
 * Read from the code as text: each footer={…} and the buttons in it, in their order.
 */

const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

interface FooterButton {
  readonly words: string;
  readonly variant: string;
  readonly mrAuto: boolean;
}

interface Footer {
  readonly at: string;
  readonly buttons: readonly FooterButton[];
}

/** The text from `open` (just after a `{`) to its matching `}`. */
function block(text: string, open: number): string {
  let depth = 1;
  let i = open;
  while (depth > 0 && i < text.length) {
    const c = text[i];
    if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    i += 1;
  }
  return text.slice(open, i - 1);
}

/** Each <Button …>…</Button> in a footer: its words (when plain), its variant and whether it is pushed left. */
function buttonsIn(footer: string): FooterButton[] {
  const out: FooterButton[] = [];
  const start = /<Button\b/gu;
  for (let m = start.exec(footer); m; m = start.exec(footer)) {
    // The tag's end: the first > outside braces (an arrow's => is inside them).
    let depth = 0;
    let i = m.index + m[0].length;
    for (; i < footer.length; i++) {
      const c = footer[i];
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      else if (c === '>' && depth === 0) break;
    }
    const attrs = footer.slice(m.index, i);
    const selfClosing = attrs.endsWith('/');
    const close = selfClosing ? i : footer.indexOf('</Button>', i);
    const words = selfClosing
      ? ''
      : footer
          .slice(i + 1, close)
          .replace(/\s+/gu, ' ')
          .trim();
    const variant =
      /\bvariant="([a-z]+)"/u.exec(attrs)?.[1] ?? (/\bvariant=\{/u.test(attrs) ? '(chosen)' : 'secondary');
    out.push({ words, variant, mrAuto: /\bmr-auto\b/u.test(attrs) });
    start.lastIndex = close;
  }
  return out;
}

const footers: Footer[] = Object.entries(sources).flatMap(([file, text]) => {
  const found: Footer[] = [];
  const at = /\bfooter=\{/gu;
  for (let m = at.exec(text); m; m = at.exec(text)) {
    const line = text.slice(0, m.index).split('\n').length;
    found.push({
      at: `${file.replace('../', '')}:${line}`,
      buttons: buttonsIn(block(text, m.index + m[0].length)),
    });
  }
  return found;
});

const leave = (b: FooterButton) => b.words === 'Cancel' || b.words === 'Close';

describe('dialog footers: one order and one look', () => {
  it('reads the dialogs’ footers', () => {
    // Dozens of dialogs have one; Keep your changes? and Combine videos among them.
    expect(footers.length).toBeGreaterThan(50);
    expect(footers.some((f) => f.at.startsWith('ui/KeepChanges.tsx'))).toBe(true);
    expect(footers.some((f) => f.at.startsWith('library/CombineVideosDialog.tsx'))).toBe(true);
  });

  it('Cancel and Close are never a ghost and never pushed to the left: the same edged button in every dialog', () => {
    const odd = footers.flatMap((f) =>
      f.buttons
        .filter((b) => leave(b) && (b.variant === 'ghost' || b.mrAuto))
        .map((b) => `${f.at}: ${b.words} (${b.variant}${b.mrAuto ? ', mr-auto' : ''})`),
    );
    expect(odd).toEqual([]);
  });
});
