import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * What alpha.31's access check found, held to in every window's source: words that change in place are a box of their own,
 * so the line they stand in no longer shortens them; a place that waits draws grey shapes, which say nothing; a count read
 * out is several pieces; and a contrast theme or a small target needs its own rule. Read here from the sources, as
 * forced-colors.test.ts reads its rules (renderer tests take no Node APIs); tests/e2e/a31-words-and-targets.spec.ts sees
 * it in the window.
 */
const RENDERER = join(__dirname, '../renderer/src');
const read = (path: string): string => readFileSync(join(RENDERER, path), 'utf8');
const css = (path: string): string =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ');
const COMPONENTS = (readdirSync(RENDERER, { recursive: true }) as string[])
  .map((path) => path.split(sep).join('/'))
  .filter((path) => path.endsWith('.tsx') && !path.endsWith('.test.tsx'))
  .sort();

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
const nameOf = (tag: Tag): string => tag.tagName.getText();
const said = (tag: Tag, name: string): string | undefined =>
  tag.attributes.properties
    .find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name)
    ?.getText();
/** The elements round this one, the nearest first, in its own component. */
function around(node: ts.Node): ts.JsxOpeningElement[] {
  const out: ts.JsxOpeningElement[] = [];
  for (let at = node.parent; !ts.isSourceFile(at); at = at.parent)
    if (ts.isJsxElement(at) && at.openingElement !== node) out.push(at.openingElement);
  return out;
}
interface Found {
  where: string;
  tag: Tag;
}
/** Every element of these names, in every window. */
function elements(...names: string[]): Found[] {
  const out: Found[] = [];
  for (const path of COMPONENTS) {
    const text = read(path);
    if (!names.some((name) => text.includes(`<${name}`))) continue;
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const look = (node: ts.Node): void => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && names.includes(nameOf(node)))
        out.push({
          where: `${path}:${String(file.getLineAndCharacterOfPosition(node.getStart()).line + 1)}`,
          tag: node,
        });
      ts.forEachChild(node, look);
    };
    look(file);
  }
  return out;
}

describe('a long name in a line that shortens ends in "…"', () => {
  const inLines = elements('Words31').filter(({ tag }) =>
    /\btruncate\b|\$\{line\}/u.test(said(around(tag.parent)[0] ?? tag, 'className') ?? ''),
  );
  it('the words alone in such a line shorten themselves, the light on them too', () => {
    expect(inLines.length).toBeGreaterThanOrEqual(5);
    expect(css('ui/answers31.css')).toMatch(
      /\.truncate > \[data-words31\]:only-child, \.truncate > \[data-words31\]:only-child > \[data-work-light31\] > \[data-words\]::before \{ overflow: hidden; text-overflow: ellipsis; \}/u,
    );
    expect(css('operator/layout-today.css')).toMatch(
      /\.today-tile-name > \[data-help-link-words30\]:only-child \{ max-width: 100%; overflow: hidden; text-overflow: ellipsis;/u,
    );
  });
  it('and the whole of them is the line’s tip', () => {
    const cut = inLines.filter(
      ({ tag }) =>
        !said(tag, 'working') &&
        !around(tag.parent)
          .slice(0, 2)
          .some((line) => said(line, 'title')),
    );
    expect(cut.map(({ where }) => where)).toEqual([]);
  });
});

describe('what a screen reader is told', () => {
  it('a list on its way says so beside its grey shapes', () => {
    const lists = elements('OperatorSkeleton30').filter(({ tag }) => said(tag, 'rows') ?? said(tag, 'shape'));
    expect(lists.length).toBeGreaterThanOrEqual(7);
    // The shapes may stand in a row that is hidden from a screen reader, in a list which takes rows alone: the words are
    // looked for outside both.
    const silent = lists.filter(({ tag }) => {
      const place = around(tag).find((at) => !said(at, 'aria-hidden') && nameOf(at) !== 'ul')?.parent;
      return !place || !/<Loading\b|role="status"/u.test(place.getText());
    });
    expect(silent.map(({ where }) => where)).toEqual([]);
  });
  it('and never says it where a screen reader does not look', () => {
    const hidden = elements('Loading').filter(({ tag }) => around(tag).some((at) => said(at, 'aria-hidden')));
    // The stage preview is a picture, hidden whole, its words with it.
    expect(hidden.map(({ where }) => where.split(':')[0])).toEqual(['operator/StageControls.tsx']);
  });
  it('words that say Drashti is looking, asking or reading are a status', () => {
    const silent = elements('Words31').filter(({ tag }) => {
      const words = ts.isJsxOpeningElement(tag) ? tag.parent.getText() : '';
      return (
        /Looking for|Asking|Reading/u.test(words) &&
        !around(tag.parent).some((at) => /status|alert/u.test(said(at, 'role') ?? ''))
      );
    });
    expect(silent.map(({ where }) => where)).toEqual([]);
  });
  it('a count in a place that is read out as it changes is read whole, never its new figures alone', () => {
    const bare = elements('CountWords31', 'RollNumber30').filter(({ tag }) => {
      const at = around(tag);
      const live = at.findIndex((a) => said(a, 'aria-live')?.includes('polite') && !said(a, 'role'));
      return live >= 0 && !at.slice(0, live + 1).some((a) => said(a, 'aria-atomic'));
    });
    expect(bare.map(({ where }) => where)).toEqual([]);
    // The import's line stands in the cards' own place, which another component of the file draws.
    const importing = elements('RollNumber30').filter(({ where }) =>
      where.startsWith('operator/StatusBar.tsx'),
    );
    expect(importing.length).toBeGreaterThan(0);
    for (const { tag, where } of importing)
      expect(
        around(tag).some((at) => said(at, 'aria-atomic')),
        where,
      ).toBe(true);
  });
});

describe('a contrast theme', () => {
  const forced = '@media (forced-colors: active) {';
  it('draws the shapes of what is on its way by their edges, as it takes their grounds away', () => {
    expect(css('operator/operator-skeleton30.css')).toContain(
      `${forced} [data-skeleton-shape30] > i, [data-shape31='picture'] > [data-skeleton-face31] { border: 1px solid GrayText; } }`,
    );
  });
  it('has no knob beside Pro and Simple, which are plain buttons there', () => {
    expect(css('ui/console-choice-motion30.css')).toContain(
      `${forced} .console-mode-group [data-console-choice-pill] { display: none !important; }`,
    );
  });
});

describe('small targets grown to their half of the gap (ui/hit-areas30.css)', () => {
  const sheet = css('ui/hit-areas30.css');
  it('takes in every button of a card and of a group that asks', () => {
    expect(sheet).toMatch(/button:is\( \[data-notice-card\] button, \[data-targets31\] > button,/u);
    // The sheet comes with whatever names a group: the operator window's own (operator/main.tsx) or the component's.
    expect(read('operator/main.tsx')).toMatch(/hit-areas30'/u);
    const groups = COMPONENTS.filter((path) => read(path).includes('data-targets31='));
    expect(groups.length).toBeGreaterThanOrEqual(3);
    for (const path of groups.filter((p) => !p.startsWith('operator/')))
      expect(read(path), path).toMatch(/import '(?:\.\.\/)+ui\/hit-areas30';/u);
  });
  it('holds them in their own card or group, so what scrolls cuts them with it', () => {
    expect(sheet).toMatch(/:is\(\[data-notice-card\], \[data-targets31\]\) \{ contain: layout; \}/u);
  });
  it('holds a standing key’s in what stands round it: placed in the window, each was worked out again at every layout', () => {
    const held =
      /body\.operator \[data-strip\]:not\(header, \[data-tool-strip\]\),[^{}]*\{ contain: layout; \}/u.exec(
        sheet,
      )?.[0];
    expect(held).toBeDefined();
    // Named by what it is: a :has() of its own would ask every element of the window as each is styled.
    expect(held).not.toMatch(/(?:^|[\s,(>]):has\(/u);
    // A tool's are held round the box it scrolls in, never in it: a key scrolled away then takes its target with it.
    expect(held).toContain('.arrangement-tool-stack,');
    expect(held).toContain("[data-testid='tool-dock']:has(> [data-targets-box31='tool'])");
    expect(held).not.toMatch(/data-tool-keys31|data-empty-action/u);
    const keys = /button:is\( (.*?) \):not\(\[inert\] \*\) \{ anchor-name/u.exec(sheet)?.[1] ?? '';
    const standing = [...keys.matchAll(/\[data-testid='([\w-]+)'\]/gu)]
      .map((m) => m[1] ?? '')
      // The editor's three are the only ones of its window.
      .filter((id) => !id.startsWith('zoom-'));
    expect(standing.length).toBeGreaterThanOrEqual(12);
    for (const id of standing) {
      // A sound's switch stands in its level's own row.
      const by = id.startsWith('sound-mute-') ? id.replace('mute', 'level') : id;
      const all = /^(?:live|flow)-zoom-/u.exec(by)?.[0];
      expect(held, id).toContain(all ? `[data-testid^='${all}']` : `[data-testid='${by}']`);
    }
    for (const row of [
      '.arrangement-header-calendar',
      '.arrangement-list-head',
      '.arrangement-wallpaper-row',
    ])
      expect(held, row).toContain(row);
  });
  it('ends them in a tool where the tool’s own box does, and with their key: one scrolled away takes no press', () => {
    expect(sheet).toMatch(/\[data-targets-box31\] \{ clip-path: inset\(0\); \}/u);
    expect(sheet).toMatch(
      /\[data-targets-box31='tool'\] :is\([^)]*\) button::before \{ position-visibility: anchors-visible; \}/u,
    );
    const dock = read('operator/ToolDock.tsx');
    expect(dock).toContain("data-targets-box31={arranged || standing ? 'tool' : undefined}");
    // A list in a tool that scrolls by itself is a box too.
    expect(read('lower-thirds/LowerThirdsPanel.tsx')).toMatch(
      /data-testid="lower-thirds"\s+data-targets-box31=""/u,
    );
  });
  it('gives a switch, a tick box and a choice in a dialog 32 px to press, and moves nothing for it', () => {
    // A line of their words is 20 px high: 6 px above and below it, by what is not laid out.
    expect(sheet).toMatch(
      /\[role='dialog'\] :is\(\[data-console-choice-toggle\], \[data-tick31\]\) \{ position: relative; &::before \{ content: ''; position: absolute; inset: -6px 0; \} \}/u,
    );
    const toggles = read('ui/Toggle.tsx');
    expect(toggles).toContain('data-console-choice-toggle=""');
    expect(toggles).toMatch(/<label\s+data-tick31=""/u);
    for (const path of ['screens/LanguagePicker.tsx', 'stage/StageTemplateDialog.tsx'])
      expect(read(path).match(/<label data-tick31="" className="inline-flex/gu), path).toHaveLength(2);
  });
  it('leaves the Screens key its own edge, 2 px beside the count of screens', () => {
    expect(css('operator/header-arrangement.css')).toMatch(/\[data-top-group\] \{[^}]*gap: 2px;/u);
    expect(sheet).toMatch(/\[data-testid='screens-summary'\] \{ --compact-right-cap30: 2px; \}/u);
  });
  it('lets them take a press only where their button does: a notice behind another takes none', () => {
    expect(sheet).not.toContain('pointer-events');
  });
  it('keeps them under a button that moves as it is pressed: each measure has a second answer', () => {
    const measures = sheet.match(/anchor(?:-size)?\((?:left|top|width|height)[^;]*;/gu) ?? [];
    expect(measures).toHaveLength(4);
    for (const measure of measures)
      expect(measure).toMatch(/^anchor(?:-size)?\(\w+, (?:-1px|calc\(100% \+ 2px\))\)/u);
  });
});
