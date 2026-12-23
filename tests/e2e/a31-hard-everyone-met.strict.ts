import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

/*
 * No window or dialog of Drashti is left out of the walks (alpha.31, the hard tests). The walks (a31-walk.ts) find their
 * places in the running app; this reads the source for every dialog and every window's page it has, and names those that
 * no walk has met. No window is opened.
 *   A31_WALKED=<folder>,<folder>   what the walks kept (their A31_OUT)
 */
const SOURCE = join(__dirname, '../../src/renderer');

/** Not met by any walk, and why. */
const NOT_WALKED: Record<string, string> = {};

/** The pages a person works in: what the hall, the stage, the stream and the phones are shown is tested on its own. */
const SHOWN =
  /^(output|stage-display|stream|stream-sound|audio|pdf|pdf-export|display-copy|sharpen|camera|pair|remote|chat)\.html$/u;

interface Dialog {
  file: string;
  /** What it may be called in a walk's list: its test id, or its title with "…" for a name in quotes. */
  called: RegExp[];
}

/** The words of an attribute: each string in it, what is worked out at the time as anything. */
function wordsOf(node: ts.Node | undefined): string[] {
  if (!node) return [];
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isJsxText(node)) return node.text.trim() === '' ? [] : [node.text.trim()];
  if (ts.isTemplateExpression(node))
    return [node.head.text + node.templateSpans.map((s) => `\u0000${s.literal.text}`).join('')];
  // A question's answer is not the title: only what follows it.
  if (ts.isConditionalExpression(node)) return [...wordsOf(node.whenTrue), ...wordsOf(node.whenFalse)];
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) return [];
  const out: string[] = [];
  ts.forEachChild(node, (child) => {
    out.push(...wordsOf(child));
  });
  return out;
}
const said = (words: string) =>
  new RegExp(
    `“${words
      .replace(/\s+/gu, ' ')
      .replace(/[“"].*[”"]/u, '…')
      .split('\u0000')
      .map((part) => part.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&'))
      .join('.*')}”`,
    'u',
  );

function dialogsOfTheApp(): Dialog[] {
  const out: Dialog[] = [];
  const files = readdirSync(join(SOURCE, 'src'), { recursive: true, encoding: 'utf8' });
  for (const name of files.filter(
    (f) => f.endsWith('.tsx') && !f.includes('.test.') && !/^(web|gallery)/u.test(f),
  )) {
    const file = join(SOURCE, 'src', name);
    const text = readFileSync(file, 'utf8');
    if (!/<(Confirm)?Dialog\b/u.test(text) || name === join('ui', 'Dialog.tsx')) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const look = (node: ts.Node): void => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        /^(Confirm)?Dialog$/u.test(node.tagName.getText())
      ) {
        const of = (attribute: string) =>
          wordsOf(
            node.attributes.properties.find(
              (p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === attribute,
            )?.initializer,
          );
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        out.push({
          file: `${relative(join(SOURCE, 'src'), file)}:${String(line)}`,
          called: [
            ...of('testId').map((id) => new RegExp(`dialog ${id.replace('\u0000', '.*')} “`, 'u')),
            ...of('title').map(said),
          ],
        });
      }
      ts.forEachChild(node, look);
    };
    look(source);
  }
  return out;
}

test('no window and no dialog of the app was left out of the walks', () => {
  const folders = (process.env['A31_WALKED'] ?? 'test-results/a31-places').split(',').filter(existsSync);
  const met = folders
    .flatMap((folder) =>
      readdirSync(folder)
        .filter((f) => f.endsWith('.txt'))
        .map((f) => join(folder, f)),
    )
    .flatMap((f) => readFileSync(f, 'utf8').split('\n'))
    .filter((line) => line.includes('  =>  '));
  expect(met.length, `what the walks met, in ${folders.join(', ')}`).toBeGreaterThan(20);
  const dialogs = dialogsOfTheApp();
  expect(dialogs.length, 'dialogs found in the source').toBeGreaterThan(80);
  const windows = readdirSync(SOURCE).filter(
    (f) => f.endsWith('.html') && !SHOWN.test(f) && f !== 'index.html',
  );
  const left = [
    ...dialogs
      .filter(({ called }) => !met.some((line) => called.some((words) => words.test(line))))
      .map(
        ({ file, called }) =>
          `${file}  ${called.map((c) => c.source).join('  or  ') || 'its title comes from elsewhere'}`,
      ),
    ...windows
      .filter((page) => !met.some((line) => line.includes(`window ${page}`)))
      .map((page) => `the window ${page}`),
  ].filter((line) => !Object.keys(NOT_WALKED).some((known) => line.startsWith(known)));
  console.log(
    `${String(dialogs.length)} dialogs and ${String(windows.length)} windows in the source, ${String(left.length)} met by no walk`,
  );
  expect(
    left,
    'windows and dialogs no walk has opened: open them from a room of a31-walk.ts, or say why not',
  ).toEqual([]);
});
