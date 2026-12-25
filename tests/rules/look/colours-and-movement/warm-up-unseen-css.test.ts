import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { windowStyleRules } from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * What the operator window draws and nobody is to see stays unseen in a contrast theme too (forced colours: alpha.31's
 * access check). The LIVE warm-up is unseen as black on LIVE's black, but such a theme paints every ground its own
 * colour, while a filter and a part that keeps its own colours stay black: black shapes lay over a white LIVE at a
 * start. So LIVE's box keeps its colours, and all that is drawn in it inherits that. The lights are not drawn there at
 * all. And a slide is drawn as it was made, whatever theme the computer has: on the hall's screens, on the Stage, in the
 * stream, in a PDF copy, and in every picture of one the operator's windows draw. Source only: tests/e2e/buttons-and-movement/words-and-targets.spec.ts reads it in the windows.
 */
const RENDERER = join(import.meta.dirname, '../../../../src/renderer/src');
const read = (path: string) => readFileSync(join(RENDERER, path), 'utf8');
const live = read('operator/live/LivePreview.tsx');

describe('the LIVE warm-up in a contrast theme', () => {
  /** LIVE's box: from the start of its own tag to its end tag, at the same indent. */
  const box = /\n( *)<div\n(?:(?!\n\1<).)*?data-testid="live-preview".*?\n\1<\/div>/su.exec(live)?.[0] ?? '';

  it('keeps LIVE’s black under it, whatever LIVE shows: its box is one of the pictures below', () => {
    expect(box).toMatch(/\n *'[^'?]*\bbg-black\b[^']*',/u);
    expect(box).toMatch(/\n *data-a11y-picture\n/u);
  });

  it('draws all of it on that ground: in LIVE’s box, or over it in black covers that keep their colour', () => {
    expect(box).toContain('<PanelWarmUp />');
    expect(box).toMatch(/\{picture\}/u);
    expect(live).toMatch(/const picture = \((?:(?!\n {2}\);).)*<WarmUp\b/su);
    // The two tiles that hang on the page itself (createPortal to document.body).
    const tiles = read('ui/panels/structure-warm-up.tsx').split('data-chip-warm-up=""').slice(1, 3);
    expect(tiles).toHaveLength(2);
    for (const tile of tiles) {
      expect(tile).toMatch(/^\s*data-warm-native-/u);
      expect(tile.slice(0, tile.indexOf('}}'))).toContain("forcedColorAdjust: 'none'");
      expect(tile.match(/background: '#000',\s*opacity: 0\.999/gu)).toHaveLength(2);
      // Over LIVE's own layers (2 at most), and under the window's (20) and all that opens over it (30 and up).
      const layer = Number(/zIndex: (\d+)/u.exec(tile)?.[1]);
      expect(layer).toBeGreaterThan(2);
      expect(layer).toBeLessThan(20);
    }
  });

  it('gives nothing in it back to the theme', () => {
    for (const path of [
      'operator/start/PanelWarmUp.tsx',
      'render/warm-up/WarmUp.tsx',
      'render/warm-up/LiveAppearanceWarmUp.tsx',
      'ui/panels/structure-warm-up.tsx',
      'ui/movement/small-answers-warm-up.tsx',
    ])
      expect(read(path), path).not.toMatch(/forced-color-adjust-auto|forcedColorAdjust: '(?!none')/u);
  });
});

describe('a slide is a picture of what the hall sees: its own colours stay in a contrast theme', () => {
  const rules = windowStyleRules();
  const keeping = (selector: string) =>
    rules
      .filter((r) => r.selectors.includes(selector) && /(?:^|\s)forced-color-adjust: none;/u.test(r.body))
      .map(({ file, media, body }) => ({ file, media, body }));

  it('on every page the audience and the Stage see', () => {
    expect(keeping('body.output')).toMatchObject([{ file: 'styles/app.css', media: [] }]);
    for (const page of ['output', 'stage-display', 'stream', 'zoom'])
      expect(readFileSync(join(RENDERER, `../${page}.html`), 'utf8'), page).toMatch(
        /<body class="output(?: [^"]*)?">/u,
      );
  });

  it('in a PDF copy and in a phone’s picture of a slide', () => {
    expect(keeping(':root')).toMatchObject([{ file: 'pdf-export/print.css', media: [] }]);
    expect(read('pdf-export/main.tsx')).toContain("import './print.css';");
  });

  it('in the box each window draws one in, whose frame alone is the theme’s', () => {
    const [rule, ...more] = keeping('[data-a11y-picture].bg-black');
    expect(more).toEqual([]);
    expect(rule).toMatchObject({ file: 'styles/app.css', media: ['@media (forced-colors: active)'] });
    expect(rule?.body).toContain('border-color: CanvasText;');
    expect(rule?.body).toContain('box-shadow: none;');
  });

  /** Drawn in a box that another part gives it, or on a page that keeps its colours whole. */
  const GIVEN: Record<string, string> = {
    'operator/live/NextPreview.tsx': 'operator/keys/NextBack.tsx',
    'operator/pip/PipPreview.tsx': 'operator/pip/PipPreview.tsx',
    'operator/live/LivePreview.tsx': 'operator/live/LivePreview.tsx',
    'editor/words/TranslationPreview.tsx': 'editor/words/TranslationPreview.tsx',
    'node/ControllerView.tsx': 'node/ControllerView.tsx',
  };
  /** The cards that fan out behind Continue are a movement: never there in a contrast theme (motion/showpieces/showpiece.ts). */
  const NEVER = ['operator/layout/CardFan.tsx'];
  const boxes = (path: string) => {
    const text = read(path);
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: { where: string; black: boolean | null }[] = [];
    /** Whether an element is marked as a picture, and then whether the black is under it: its class, or a constant's. */
    const blackUnder = (tag: ts.JsxOpeningElement): boolean | null => {
      const said = (name: string) =>
        tag.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === name)?.getText();
      if (said('data-a11y-picture') === undefined) return null;
      const name = said('className') ?? '';
      const constant = /^className=\{([A-Z_]+)\}$/u.exec(name)?.[1];
      const worn = constant
        ? (new RegExp(`const ${constant} =\\s*'([^']*)'`, 'u').exec(text)?.[1] ?? '')
        : name;
      return /\bbg-black\b/u.test(worn);
    };
    const look = (node: ts.Node): void => {
      if (
        ts.isJsxSelfClosingElement(node) &&
        /^(?:SlideView|Scene|ProgramView)$/u.test(node.tagName.getText())
      ) {
        let black: boolean | null = null;
        for (let at: ts.Node = node.parent; black === null && !ts.isSourceFile(at); at = at.parent)
          if (ts.isJsxElement(at)) black = blackUnder(at.openingElement);
        found.push({
          where: `${path}:${String(file.getLineAndCharacterOfPosition(node.getStart()).line + 1)}`,
          black,
        });
      }
      ts.forEachChild(node, look);
    };
    look(file);
    return found;
  };

  it('wherever a window of the operator’s draws one: rows, cards, Up next, the editor’s lists and dialogs', () => {
    const drawing = (readdirSync(RENDERER, { recursive: true }) as string[])
      .map((path) => path.split(sep).join('/'))
      .filter((path) => path.endsWith('.tsx') && !path.endsWith('.test.tsx'))
      .filter((path) => !/^(?:output|program|pdf-export|render|web)\//u.test(path) && !NEVER.includes(path))
      .sort();
    const all = drawing.flatMap((path) => boxes(path).map((box) => ({ ...box, path })));
    expect(all.length).toBeGreaterThan(12);
    const bare = all.filter(({ path, black }) => black === false || (black === null && !(path in GIVEN)));
    expect(bare.map(({ where }) => where)).toEqual([]);
    for (const [path, giver] of Object.entries(GIVEN))
      expect(read(giver), `${giver} gives ${path} its black`).toMatch(
        /data-a11y-picture(?:(?!<\/?[a-zA-Z]).)*\bbg-black\b|\bbg-black\b(?:(?!<\/?[a-zA-Z]).)*data-a11y-picture/su,
      );
  });

  it('on the editor’s canvas, with what lies over it, and in the gallery of changes', () => {
    const canvas = read('editor/canvas/Canvas.tsx');
    // From the slide's own scale to the slide: the selection, the handles and the guides are drawn in there too.
    expect(canvas).toMatch(
      /transform: `scale\(\$\{scale\}\)`,(?:(?!<).)*forcedColorAdjust: 'none',\s*\}\}\s*>\s*<div\s*data-a11y-picture\s*data-testid="editor-slide"/su,
    );
    // The rulers' numbers lie beside it, on the window's ground.
    expect(canvas).toMatch(/data-testid="editor-rulers"(?:(?!>).)*\bforced-color-adjust-auto\b/su);
    expect(keeping('.tg31-sample')).toMatchObject([
      { file: 'editor/tools/transition-gallery.css', media: [] },
    ]);
  });
});

it('takes the lights of the window and of an edge away in a contrast theme, not only their colours', () => {
  const css = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//gu, '');
  expect(css('styles/light.css')).toMatch(
    /@media \(forced-colors: active\)[^{]*\{\s*\.light31 \{\s*display: none;/u,
  );
  expect(css('motion/cards/edge-light.css')).toMatch(
    /@media \(forced-colors: active\) \{\s*\[data-answer-layer31='edge-light'\] \{\s*display: none;/u,
  );
});
