import { describe, expect, it } from 'vitest';

/*
 * Every dialog's footer in one order and one look (alpha.27, ui-dialogs11's second pass: the owner's "fix all UI
 * issues"). Cancel or Close is the same edged button in each, beside the main action and before it; the main action
 * comes last, at the right; and "keep your changes?" asks the same way wherever it is asked: Keep editing on its own at
 * the left, quiet, and throwing the changes away in the danger colour. Until alpha.27 four dialogs drew Cancel or Close
 * as a ghost (no edge), the timer's look pushed its Cancel to the far left, Combine videos put Close after Combine,
 * and Edit Video's question drew its three answers alike, unlike Keep your changes?.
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

/**
 * A prop's string default in its file's destructured props (`keepLabel = 'Keep editing',`), or null: a button whose
 * words are only that prop ({keepLabel}) says those words unless it is given others (ui/dialogs/KeepChanges.tsx, rc6).
 */
function stringDefault(file: string, prop: string): string | null {
  const name = prop.replace(/\$/gu, '\\$');
  const m = new RegExp(`[{,]\\s*${name}\\s*=\\s*(['"])([^'"\\n]*)\\1\\s*[,}]`, 'u').exec(file);
  return m?.[2] ?? null;
}

/** Each <Button …>…</Button> in a footer: its words (when plain), its variant and whether it is pushed left. */
function buttonsIn(footer: string, file: string): FooterButton[] {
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
    const written = selfClosing
      ? ''
      : footer
          .slice(i + 1, close)
          .replace(/\s+/gu, ' ')
          .trim();
    const prop = /^\{([A-Za-z_$][\w$]*)\}$/u.exec(written)?.[1];
    const words = (prop === undefined ? null : stringDefault(file, prop)) ?? written;
    const variant =
      /\bvariant="([a-z]+)"/u.exec(attrs)?.[1] ?? (/\bvariant=\{/u.test(attrs) ? '(chosen)' : 'secondary');
    out.push({ words, variant, mrAuto: /\bmr-auto\b/u.test(attrs) });
    start.lastIndex = close;
  }
  return out;
}

/** A file's place under src/renderer/src: the glob names this test's own folder's files ./X, the others ../folder/X. */
const place = (file: string): string =>
  file.startsWith('./') ? `ui/${file.slice(2)}` : file.replace(/^\.\.\//u, '');

const footers: Footer[] = Object.entries(sources).flatMap(([file, text]) => {
  const found: Footer[] = [];
  const at = /\bfooter=\{/gu;
  for (let m = at.exec(text); m; m = at.exec(text)) {
    const line = text.slice(0, m.index).split('\n').length;
    found.push({
      at: `${place(file)}:${line}`,
      buttons: buttonsIn(block(text, m.index + m[0].length), text),
    });
  }
  return found;
});

const leave = (b: FooterButton) => b.words === 'Cancel' || b.words === 'Close';

describe('dialog footers: one order and one look', () => {
  it('reads the dialogs’ footers', () => {
    // Dozens of dialogs have one; Keep your changes? and Combine videos among them.
    expect(footers.length).toBeGreaterThan(50);
    expect(footers.some((f) => f.at.startsWith('ui/dialogs/KeepChanges.tsx'))).toBe(true);
    expect(footers.some((f) => f.at.startsWith('library/videos/CombineVideosDialog.tsx'))).toBe(true);
  });

  it('Cancel and Close are never a ghost and never pushed to the left: the same edged button in every dialog', () => {
    const odd = footers.flatMap((f) =>
      f.buttons
        .filter((b) => leave(b) && (b.variant === 'ghost' || b.mrAuto))
        .map((b) => `${f.at}: ${b.words} (${b.variant}${b.mrAuto ? ', mr-auto' : ''})`),
    );
    expect(odd).toEqual([]);
  });

  it('the main action comes last, after Cancel or Close', () => {
    const odd = footers.flatMap((f) => {
      const primaries = f.buttons.filter((b) => b.variant === 'primary');
      // One main action (a wizard draws a different footer at each step: several, each alone in its step).
      const [only] = primaries;
      if (primaries.length !== 1 || !only) return [];
      const main = f.buttons.indexOf(only);
      const wrong: string[] = [];
      if (main !== f.buttons.length - 1)
        wrong.push(`${f.at}: ${f.buttons.map((b) => b.words || '?').join(' | ')} (the main action not last)`);
      const cancel = f.buttons.findIndex((b) => leave(b) && b.variant !== 'primary');
      if (cancel > main) wrong.push(`${f.at}: ${f.buttons[cancel]?.words} after the main action`);
      return wrong;
    });
    expect(odd).toEqual([]);
  });

  it('“keep your changes?” asks the same way everywhere: Keep editing quiet at the left, throwing away in danger', () => {
    const asks = footers.filter((f) => f.buttons.some((b) => b.words === 'Keep editing'));
    // Keep your changes? (ui/dialogs/KeepChanges.tsx) and Edit Video's own (library/videos/EditVideoDialog.tsx).
    expect(asks.map((f) => f.at.split(':')[0]).sort()).toEqual([
      'library/videos/EditVideoDialog.tsx',
      'ui/dialogs/KeepChanges.tsx',
    ]);
    for (const f of asks) {
      const [keep, away] = f.buttons;
      expect(keep, f.at).toMatchObject({ words: 'Keep editing', variant: 'ghost', mrAuto: true });
      expect(away?.variant, `${f.at}: ${away?.words}`).toBe('danger');
    }
  });
});
