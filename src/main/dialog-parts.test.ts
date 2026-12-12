import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The dialogs' shared parts (alpha.28 UI pass, P6; reports/ui29/audit/tools.md X1, X3, X4). Read from the source, as
 * motion.test.ts and look-depth.test.ts do (a renderer's tests have no page):
 * - X1: a dialog never draws Tailwind's bare `rounded` (a fixed 4 px that ignores every look's corners: Diya's square
 *   ones, Parijat's round ones, each Layout's own).
 * - X4 / O5: a choice card says "chosen" by a ring drawn inside its edge and a mark in a slot it always holds, never by
 *   bold words or a thicker edge, and it answers the pointer as Sutra's buttons do: its look at once, its moving only
 *   once the window has opened with a graphics chip, Lively's lift with the chip, and never on a show control.
 * - X3: a dialog's section titles are one component with one hook (data-section-title) the Layouts style.
 */

const renderer = join(__dirname, '..', 'renderer', 'src');
const read = (path: string) => readFileSync(join(renderer, path), 'utf8');

/** Every .ts and .tsx under `dir` but tests. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

/** Every rule of a style sheet, blocks inside an at-rule too: its selectors and its declarations. */
const rules = (text: string) =>
  [...text.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}@;]+)\{([^{}]*)\}/gu)].map((m) => ({
    selectors: (m[1] ?? '')
      .split(',')
      .map((sel) => sel.trim().replace(/\s+/gu, ' '))
      .filter(Boolean),
    body: (m[2] ?? '').trim(),
  }));

/** A dialog: a file that draws ui/Dialog's Dialog or ConfirmDialog, and the shared parts in ui/ and appearance/. */
const DIALOG = /import\s*\{[^}]*\b(?:Dialog|ConfirmDialog)\b[^}]*\}\s*from\s*'(?:\.\.\/ui|\.)\/Dialog'/u;
const inScope = (path: string) => {
  const at = relative(renderer, path).split('\\').join('/');
  return at.startsWith('ui/') || at.startsWith('appearance/') || DIALOG.test(readFileSync(path, 'utf8'));
};

/**
 * The bare `rounded` classes in a file's source, by line: the word alone in a string of two classes or more (a class
 * list), comments left out. A name (`{ rounded }`, a picture-in-picture box's rounded corners) or a one-word string (the
 * editor's "rounded" shape) is not a class.
 */
const PROSE = /[A-Z,;…’?]|[:.](?:\s|$)/u;

function bareRounded(text: string): number[] {
  const code = text
    .replace(/\/\*[\s\S]*?\*\//gu, (c) => c.replace(/[^\n]/gu, ' '))
    .replace(/^\s*\/\/.*$/gmu, '');
  const lines: number[] = [];
  for (const m of code.matchAll(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/gu)) {
    const inner = m[0].slice(1, -1);
    // Words for people, never a class list: a capital, a comma, an ellipsis or a sentence's colon or full stop
    // (outside an arbitrary value's [...] and a template's ${...}). P0's Ek card says "rounded panels" in words.
    if (PROSE.test(inner.replace(/\[[^\]]*\]|\$\{[^}]*\}/gu, ''))) continue;
    const words = inner.trim().split(/\s+/u);
    if (words.length > 1 && words.includes('rounded')) lines.push(code.slice(0, m.index).split('\n').length);
  }
  return lines;
}

describe('a dialog’s corners are the look’s (X1)', () => {
  it('no dialog, and nothing in ui/ or appearance/, draws a bare `rounded`', () => {
    const found = sources(renderer)
      .filter(inScope)
      .flatMap((path) =>
        bareRounded(readFileSync(path, 'utf8')).map((line) => `${relative(renderer, path)}:${String(line)}`),
      );
    expect(found).toEqual([]);
  });

  it('would see one, and only a class (the patterns)', () => {
    for (const text of [
      `className="rounded border"`,
      'cx(`rounded ${x}`)',
      `'p-1 rounded'`,
      `'hover:bg-panel-2 rounded p-0.5'`,
      `'rounded bg-[#FFF]'`,
      // Tailwind's important mark, before (v3) or after (v4): a class list still (a28-integ-trial's nit).
      `'!p-1 rounded'`,
      `'p-1! rounded'`,
    ])
      expect(bareRounded(text), text).not.toEqual([]);
    for (const text of [
      `className="rounded-sm border"`,
      `'rounded-[3px] p-1'`,
      `'rounded'`,
      `change({ rounded });`,
      `{/* a rounded border */}`,
      `// the rounded corners`,
      ` * rounded rows`,
      `words: 'Open and friendly: rounded panels resting on a warm ground, and round, bold titles.',`,
      `'soft and rounded, as before'`,
    ])
      expect(bareRounded(text), text).toEqual([]);
    expect(bareRounded(`const a = 1;\nconst b = 'x rounded';`)).toEqual([2]);
  });

  it('finds the dialogs by what they draw', () => {
    const dialogs = sources(renderer).filter(
      (path) => !relative(renderer, path).startsWith('ui') && inScope(path),
    );
    expect(dialogs.length).toBeGreaterThan(60);
  });
});

describe('one choice card (X4, O5)', () => {
  const sheet = rules(read('ui/choice.css'));
  const choiceTs = read('ui/choice.ts');
  const drawing = (where: (sel: string) => boolean) =>
    sheet.filter((r) => r.selectors.some(where)).map((r) => r.body);

  it('is loaded with the card, and marks its element for the sheet', () => {
    expect(choiceTs).toMatch(/^import '\.\/choice\.css';$/mu);
    expect(choiceTs).toContain("'data-choice-card': ''");
  });

  it('says chosen by a ring inside its edge, never bold words or a thicker edge', () => {
    const chosen = drawing((sel) => sel.includes('[data-chosen]') && !sel.includes(':hover')).join('\n');
    expect(chosen).toMatch(/box-shadow:\s*inset 0 0 0 2px var\(--color-second\)/u);
    const all = sheet.map((r) => r.body).join('\n');
    expect(all).not.toMatch(/font-weight|border-width|(?:^|;)\s*border:\s*[2-9]/u);
  });

  it('pointed at: its fill and a lit top edge, only where a pointer can hover, never while disabled', () => {
    const text = read('ui/choice.css');
    const hover = sheet.filter((r) => r.selectors.some((sel) => sel.includes(':hover')));
    expect(hover.length).toBeGreaterThan(0);
    for (const r of hover) for (const sel of r.selectors) expect(sel, sel).toContain(':not(:disabled)');
    expect(hover.map((r) => r.body).join('\n')).toMatch(/inset 0 1px 0 var\(--depth-light\)/u);
    // Every pointed-at look is inside (hover: hover): a touch screen never keeps one.
    const outside = text.replace(/@media \(hover: hover\) \{[\s\S]*?\n\}/gu, '');
    expect(rules(outside).filter((r) => r.selectors.some((sel) => sel.includes(':hover')))).toEqual([]);
  });

  it('moves only once the window has opened with a graphics chip, and Lively’s lift only with the chip', () => {
    const TRANSITION = /(?:^|;)\s*transition[a-z-]*\s*:/u;
    const MOVES_A_BOX = /(?:^|;)\s*(?:translate|rotate|scale|transform)\s*:/u;
    for (const r of sheet.filter((r) => TRANSITION.test(r.body)))
      for (const sel of r.selectors) expect(sel, sel).toMatch(/^:root\[data-opened\]\[data-chip='yes'\] /u);
    const boxes = sheet.filter((r) => MOVES_A_BOX.test(r.body));
    expect(boxes.length).toBe(2);
    for (const r of boxes)
      for (const sel of r.selectors) {
        expect(sel, sel).toMatch(/^:root\[data-chip='yes'\]/u);
        expect(sel, sel).not.toContain('[data-opened]');
        expect(sel, sel).toContain(':not([data-show-control])');
        expect(sel, sel).toContain(':not(:disabled)');
      }
    // The lift is Lively's, the press (Sutra's sink) every motion's but Off: its distance is the token.
    expect(boxes.map((r) => r.body).join('\n')).toMatch(/translate:\s*0 var\(--press-sink\)/u);
    expect(
      boxes
        .filter((r) => r.selectors.some((sel) => sel.includes(':hover:not(:active)')))
        .flatMap((r) => r.selectors),
    ).toEqual([
      ":root[data-chip='yes'][data-interface-motion='lively'] [data-choice-card]:not([data-show-control]):not(:disabled):hover:not(:active)",
    ]);
    // Times and curves are the tokens; nothing says a number of its own.
    const times = sheet
      .filter((r) => TRANSITION.test(r.body))
      .map((r) => r.body)
      .join('\n');
    expect(times).not.toMatch(/\d+m?s\b|cubic-bezier/u);
    expect(read('ui/choice.css').replace(/\/\*[\s\S]*?\*\//gu, '')).not.toMatch(/outline|\bfilter\s*:|blur/u);
  });

  it('in forced colours the chosen one keeps a system-coloured edge of the same width', () => {
    const text = read('ui/choice.css');
    const forced = /@media \(forced-colors: active\) \{([\s\S]*?)\n\}/u.exec(text)?.[1] ?? '';
    const chosen = rules(forced).find((r) => r.selectors.some((sel) => sel.includes('[data-chosen]')));
    expect(chosen?.body).toMatch(/border-color:\s*Highlight;/u);
  });
});

describe('one section title in dialogs (X3)', () => {
  it('carries the hook the Layouts style, and names itself in its own words', () => {
    const title = read('ui/DialogSectionTitle.tsx');
    expect(title).toContain('data-section-title=""');
    expect(title).toMatch(/aria-label=\{typeof children === 'string' \? children : undefined\}/u);
  });
});

describe('the thread a dialog or sheet arrives with (O8, Sutra)', () => {
  const css = () => read('ui/layout-dialogs.css');
  const bare = () => css().replace(/\/\*[\s\S]*?\*\//gu, '');
  const ARRIVING = "body.operator :is([data-motion='dialog'], [data-motion='sheet'])";
  const TOP = `${ARRIVING}::before`;
  const RULE = `${ARRIVING} > div > header::after`;
  const HOLDING = `${ARRIVING}:has([data-show-control])`;
  const bodyOf = (sel: string) =>
    rules(bare())
      .filter((r) => r.selectors.length === 1 && r.selectors[0] === sel)
      .map((r) => r.body)
      .join('\n');

  it('is loaded with every dialog', () => {
    expect(read('ui/Dialog.tsx')).toMatch(/^import '\.\/layout-dialogs\.css';$/mu);
  });

  it('is drawn only on an arriving dialog or sheet of the operator window that holds no show control', () => {
    const drawn = rules(bare()).filter((r) => /animation\s*:/u.test(r.body));
    expect(drawn.flatMap((r) => r.selectors)).toEqual([TOP, RULE]);
    const body = drawn[0]?.body ?? '';
    expect(body).toMatch(/animation:\s*sutra-thread var\(--dur-thread\) var\(--ease-glide\);/u);
    // Nothing stays: it rests unseen and takes no pointer.
    expect(body).toMatch(/opacity:\s*0;/u);
    expect(body).toMatch(/pointer-events:\s*none;/u);
    expect(body).toMatch(/height:\s*var\(--thread-size, var\(--thread\)\);/u);
    expect(body).toMatch(/background-color:\s*var\(--color-next\);/u);
    // A surface holding a show control draws none (a rule of its own, which starts nothing: copy-look-styles.test).
    const held = rules(bare()).filter((r) => r.selectors.some((sel) => sel.includes('data-show-control')));
    expect(held.flatMap((r) => r.selectors)).toEqual([
      `${HOLDING}::before`,
      `${HOLDING} > div > header::after`,
    ]);
    expect(held.map((r) => r.body)).toEqual(['content: none;']);
  });

  it('Saral and Ek: across the top edge, clear of the corners, its height given back; Rekha: along the rule under the title', () => {
    const top = bodyOf(TOP);
    expect(top).toMatch(/display:\s*var\(--thread-top, block\);/u);
    expect(top).toMatch(/margin-block-end:\s*calc\(var\(--thread-size, var\(--thread\)\) \* -1\);/u);
    expect(top).toMatch(/margin-inline:\s*var\(--thread-inset, 0px\);/u);
    const rule = bodyOf(RULE);
    expect(rule).toMatch(/display:\s*var\(--thread-rule, none\);/u);
    expect(rule).toMatch(/position:\s*absolute;/u);
    expect(rule).toMatch(/inset-block-end:\s*calc\(var\(--thread-size, var\(--thread\)\) \* -1\);/u);
    // The Layout picks the place by its classes (P0's variants), so this file names no Layout of its own.
    const dialog = read('ui/Dialog.tsx');
    for (const cls of [
      '[--thread-inset:var(--radius-xl)]',
      'rekha:[--thread-size:calc(var(--thread)/2)]',
      'rekha:[--thread-top:none]',
      'rekha:[--thread-rule:block]',
    ])
      expect(dialog).toContain(cls);
    const header = /<header className="([^"]*)"/u.exec(dialog)?.[1]?.split(' ') ?? [];
    expect(header).toEqual(
      expect.arrayContaining(['border-b', 'rekha:relative', 'rekha:border-line-strong']),
    );
  });

  it('moves only its width and opacity, drawn from the centre, and never in forced colours', () => {
    const frames = /@keyframes sutra-thread \{([\s\S]*?)\n\}/u.exec(bare())?.[1] ?? '';
    expect(frames).not.toBe('');
    for (const r of rules(frames))
      for (const line of r.body.split(';').filter((l) => l.trim()))
        expect(line.trim()).toMatch(/^(?:transform: scaleX\([01]\)|opacity: [01])$/u);
    expect(frames).toMatch(/from \{\s*transform: scaleX\(0\);\s*opacity: 1;\s*\}/u);
    expect(frames).toMatch(/65% \{\s*transform: scaleX\(1\);\s*opacity: 1;\s*\}/u);
    expect(frames).toMatch(/to \{\s*transform: scaleX\(1\);\s*opacity: 0;\s*\}/u);
    // Every thread rule sits inside the forced-colours guard (R2); the file names no time or curve of its own.
    const guarded = /@media not \(forced-colors: active\) \{([\s\S]*)\n\}/u.exec(bare())?.[1] ?? '';
    for (const sel of [TOP, RULE])
      expect(
        rules(guarded).some((r) => r.selectors.includes(sel)),
        sel,
      ).toBe(true);
    expect(bare()).not.toMatch(/\d+m?s\b|cubic-bezier|will-change|filter|blur/u);
    expect(bare()).not.toMatch(/:root\[/u);
  });
});

describe('what a dialog leaves still or unfocused (a28-review-ui #2, #7)', () => {
  it('a field’s edge eases only once the window has opened with a graphics chip, as a button’s (a28-review-ui)', () => {
    const field = read('ui/Field.tsx');
    expect(field).toContain('[:root[data-opened][data-chip=yes]_&]:transition-[border-color]');
    // No class that eases it at any other time (a bare transition class, not behind that gate).
    expect(field).not.toMatch(/(?:^|[\s'"`])transition(?:-[a-z]+|-\[[^\]]*\])?(?=[\s'"`])/u);
  });
});
