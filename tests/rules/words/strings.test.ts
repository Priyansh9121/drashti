import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYER_NAMES } from '../../../src/shared/engine/state';
import { GUIDES } from '../../../src/shared/help/guides';
import { MANUAL_CHAPTERS } from '../../../src/shared/help/manual';
import { MIDI_ACTION_NAMES } from '../../../src/shared/controls/midi';

/*
 * One name for each action, and the words as they are written (Sessions 31–36, DOC-2): the screens'
 * setup is "Set Up Screens…" everywhere (the menu, its buttons, its own title, the guides); a slide or
 * message that is up is "On the screens", never "On screens"; apostrophes are typographic (’), never
 * &apos; and never a straight one in words people read; a sentence that ends on a menu name's "…" has no
 * full stop after it (alpha.28). Comments and log lines are not words people read.
 */

const app = join(__dirname, '..', '..', '..');
const src = join(app, 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

const LOG = /\b(log|warn)(\.(warn|info|error|debug))?\??\.?\(|\.log\(|console\.|\bsay\(/u;

/** A source's lines that are code (not comments, not log lines), with their numbers. */
function codeLines(path: string): { line: string; n: number }[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/u.test(line) && !LOG.test(line));
}

/** The guides people read (the four inside Drashti, the manual's chapters, and the parallel run's), line by line. */
const guideLines = [
  ...GUIDES.map((g) => g.file),
  ...MANUAL_CHAPTERS.map((c) => `manual/${c.file}`),
  'parallel-run.md',
].flatMap((file) =>
  readFileSync(join(app, 'docs', file), 'utf8')
    .split('\n')
    .map((line, i) => ({ where: `docs/${file}:${String(i + 1)}`, line })),
);

/** Other names the screens' setup has had: only "Set Up Screens" (with "…" where it opens) stands. */
const SETUP_NAMES = /setup wizard|set up (?:the )?screens|set up drashti/giu;

/**
 * A full stop after a menu name's "…" (not the first of three dots), also after the bold or code marks that close the
 * name (`**Check for Updates…**.`): the "…" ends the sentence by itself.
 */
const STOP_AFTER_ELLIPSIS = /…[*_`]*\.(?!\.)/u;

/** A Markdown file's lines, each with where it is (its path from the app's folder, and its line number). */
function markdownLines(path: string): { where: string; line: string }[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((line, i) => ({ where: `${relative(app, path)}:${String(i + 1)}`, line }));
}

/** Every Markdown file under docs/ (the guides, the manual and the rest), line by line: the owner's 10 Dec 2026 call. */
function docsLines(dir = join(app, 'docs')): { where: string; line: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return docsLines(path);
    return name.endsWith('.md') ? markdownLines(path) : [];
  });
}

/** The access list's own files (pasted into Apps Script by the owner), whose words people read on its pages. */
const accessListFiles = readdirSync(join(app, 'access-list'))
  .filter((name) => /\.(js|html)$/u.test(name))
  .map((name) => join(app, 'access-list', name));

/**
 * Straight apostrophes that are not words people read, each named with why: the guides' own words, which
 * these quote to find their passage (the guides are Markdown, with straight ones), and AppleScript.
 */
const STRAIGHT_KEPT: { file: string; line: RegExp; why: string }[] = [
  {
    file: join('shared', 'help', 'panel-help.ts'),
    line: /^\s*guide:/u,
    why: 'the operator guide’s words, as written',
  },
  {
    file: join('shared', 'help', 'guide-answers.ts'),
    line: /^\s*words:/u,
    why: 'a guide’s words, as written',
  },
  {
    file: join('main', 'import', 'decks', 'deck-converters.ts'),
    line: /AppleScript's/u,
    why: 'AppleScript, which Keynote runs',
  },
];

describe('one name for each action, and the words as written', () => {
  it('the screens’ setup is “Set Up Screens…” in the window, the menu and the guides', () => {
    const found = [
      ...files(src).flatMap((path) =>
        codeLines(path).flatMap(({ line, n }) =>
          [...line.matchAll(SETUP_NAMES)]
            .filter((m) => m[0] !== 'Set Up Screens')
            .map((m) => `${relative(src, path)}:${String(n)} “${m[0]}”`),
        ),
      ),
      ...guideLines.flatMap(({ where, line }) =>
        [...line.matchAll(SETUP_NAMES)]
          .filter((m) => m[0] !== 'Set Up Screens')
          .map((m) => `${where} “${m[0]}”`),
      ),
    ];
    expect(found).toEqual([]);
  });

  it('what is up is “On the screens”, never “On screens”', () => {
    const found = files(join(src, 'renderer')).flatMap((path) =>
      codeLines(path)
        .filter(({ line }) => /\bOn screens\b/u.test(line))
        .map(({ n }) => `${relative(src, path)}:${String(n)}`),
    );
    expect(found).toEqual([]);
  });

  it('apostrophes are typographic: never &apos;, never a straight one in words people read', () => {
    const found = files(src).flatMap((path) => {
      const file = relative(src, path);
      return codeLines(path).flatMap(({ line, n }) => {
        const where = `${file}:${String(n)}`;
        if (line.includes('&apos;')) return [`${where} &apos;`];
        if (STRAIGHT_KEPT.some((k) => k.file === file && k.line.test(line))) return [];
        // Words in double quotes or a template (single quotes cannot hold one unescaped).
        const words = [...line.matchAll(/"([^"\n]*)"|`([^`\n]*)`/gu)].map((m) => m[1] ?? m[2] ?? '');
        return words.some((w) => /\p{L}'\p{L}/u.test(w)) ? [`${where} a straight apostrophe`] : [];
      });
    });
    expect(found).toEqual([]);
  });

  it('a sentence that ends on a menu name’s “…” has no full stop after it (Restore Library…, never Restore Library….)', () => {
    // The owner, 10 Dec 2026 (alpha.28): "Choose File › Restore Library…", the "…" ends the sentence.
    expect(STOP_AFTER_ELLIPSIS.test('Restore one with File, Restore Library….')).toBe(true);
    expect(STOP_AFTER_ELLIPSIS.test('Drop pictures here, or Import…. The one you choose')).toBe(true);
    expect(STOP_AFTER_ELLIPSIS.test('Restore one with File, Restore Library…')).toBe(false);
    expect(STOP_AFTER_ELLIPSIS.test('Drop pictures here, or Import… The one you choose')).toBe(false);
    // The owner, 10 Dec 2026: the guides' bold form too, "**X…**." becomes "**X…**".
    expect(STOP_AFTER_ELLIPSIS.test('choose **Help › Check for Updates…**.')).toBe(true);
    expect(STOP_AFTER_ELLIPSIS.test('choose **Load a book…**. **Import…** works too.')).toBe(true);
    expect(STOP_AFTER_ELLIPSIS.test('choose **Load a book…** **Import…** works too.')).toBe(false);
    expect(STOP_AFTER_ELLIPSIS.test('choose **Help › Check for Updates…**')).toBe(false);
    const found = [
      ...[...files(src), ...accessListFiles].flatMap((path) =>
        codeLines(path)
          .filter(({ line }) => STOP_AFTER_ELLIPSIS.test(line))
          .map(({ n }) => `${relative(app, path)}:${String(n)}`),
      ),
      // The README too, the project's own page (the lead's call, 10 Dec 2026: every document matches the app).
      ...[...docsLines(), ...markdownLines(join(app, 'README.md'))]
        .filter(({ line }) => STOP_AFTER_ELLIPSIS.test(line))
        .map(({ where }) => where),
    ];
    expect(found).toEqual([]);
  });

  it('the window’s words name no layer that is gone: the props, the masks or the ticker', () => {
    // Props and masks went in Session 55, the ticker after alpha.25: the layers left are LAYER_NAMES.
    expect(LAYER_NAMES).not.toContain('props');
    expect(LAYER_NAMES).not.toContain('masks');
    expect(LAYER_NAMES).not.toContain('ticker');
    const found = files(join(src, 'renderer')).flatMap((path) =>
      codeLines(path)
        .filter(({ line }) => /\bthe (props|masks|ticker)\b/iu.test(line))
        .map(({ n }) => `${relative(src, path)}:${String(n)}`),
    );
    expect(found).toEqual([]);
  });

  it('the MIDI dialog’s Simple Mode note names every pad action Simple Mode does', () => {
    const simple = readFileSync(join(src, 'renderer', 'src', 'simple', 'SimpleApp.tsx'), 'utf8');
    const handler = simple.slice(simple.indexOf('setMidiHandler((action)'));
    const kinds = [...handler.slice(0, handler.indexOf('});')).matchAll(/action\.kind === '(\w+)'/gu)].map(
      (m) => m[1] as keyof typeof MIDI_ACTION_NAMES,
    );
    expect(kinds).toEqual(['next', 'back', 'clearAll', 'blackout', 'wallpaper']);
    const note = codeLines(join(src, 'renderer', 'src', 'midi', 'MidiDialog.tsx')).find(({ line }) =>
      line.includes('work in Simple Mode too'),
    )?.line;
    for (const kind of kinds) expect(note, kind).toContain(MIDI_ACTION_NAMES[kind]);
  });

  it('Save key that fails says the owner’s words (O27 A), byte for byte', () => {
    const keyForm = readFileSync(join(src, 'renderer', 'src', 'stream', 'key-form.ts'), 'utf8');
    expect(keyForm).toContain(
      "'The key could not be saved. It is still in the field: Save key again to try once more.'",
    );
  });
});
