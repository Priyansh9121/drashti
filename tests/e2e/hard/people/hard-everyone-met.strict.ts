import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

/*
 * No window or dialog of Drashti is left out of the walks (alpha.31, the hard tests). The walks (walk.ts) find their
 * places in the running app; this reads the source for every dialog and every window's page it has, and names those that
 * no walk has met. No window is opened.
 *   A31_WALKED=<folder>,<folder>   what the walks kept (their A31_OUT)
 */
const SOURCE = join(__dirname, '../../../../src/renderer');

/** Not met by any walk, and why: a walk presses what stands there, and these need something to happen first. */
const NOT_WALKED: Record<string, string> = {
  'drop-new-dialog': 'files let go over the playlists: drop-new-playlist.spec.ts',
  'flow-replace-confirm': 'a PDF let go over a running order: sabha-flow-drop.spec.ts',
  'Playlist file: entries not taken': 'a playlist file that names what is not there: audio-panel.spec.ts',
  'keep-screens': 'real screens, a change of them: keep-screens.spec.ts',
  'cover-confirm': 'a real screen over the controls: operator-safety.spec.ts, setup.spec.ts',
  'wide-picture': 'two screens or more: screen-geometry.spec.ts',
  'node-remove-confirm': 'a second computer: nodes-pairing.spec.ts',
  'nodes-new-identity-confirm': 'a damaged file of the nodes: state-files.spec.ts',
  'remove-not-used-confirm': 'a phone not used for weeks: network-not-used.spec.ts',
  'source-conversion': 'a deck with its own movements: deck-native-motion.spec.ts',
  'dashboard-remove-node': 'a second computer: a31-hard-everyone-asks',
  'node-unpair-confirm': 'this computer as a node: a31-hard-everyone-asks',
  'node-use-as-main-confirm': 'this computer as a node: a31-hard-everyone-asks',
  'remove-items-confirm': 'several rows, the live one among them: a31-hard-everyone-asks',
  'Delete the audio playlist': 'its key has no word that says it asks: a31-hard-everyone-asks',
  'video-input-remove': 'its key comes with the keyboard on its row: a31-hard-everyone-asks',
  'RemoveAsk.tsx': 'its name comes with it: met as “Remove …?” in the Screens dashboard',
  'chat-remove-all-confirm': 'people with phones in the chat: chat-operator.spec.ts',
  'go-live-confirm': 'a stream: stream-live.spec.ts',
  'end-confirm': 'a stream on air: stream-live.spec.ts',
  'youtube-schedule': 'a YouTube account: youtube-schedule.spec.ts',
  'updates-dialog': 'it asks the internet: a31-hard-upgrade-live',
  'source-link-dialog': 'pages brought in by an old Drashti: in no test',
  'gallery.html': 'the parts, for whoever builds Drashti: a31-hard-everyone-places (A31_ROOM=parts)',
  'lock.html': 'a computer without access: access-lock.spec.ts',
  'node.html': 'this computer as a node: a31-hard-everyone-asks',
  'relay-forget-confirm': 'a relay on the internet: in no test',
  'pdf-history-pending': 'an Undo slower than the window: a31-hard-everyone-asks',
  'conflict-confirm': 'the same presentation changed elsewhere: a31-hard-everyone-asks',
  'Keep these video edits': 'a change not kept: a31-hard-everyone-asks',
};

/** The pages a person works in: what the hall, the stage, the stream and the phones are shown is tested on its own. */
const SHOWN =
  /^(output|stage-display|stream|stream-sound|audio|pdf|pdf-export|display-copy|sharpen|camera|pair|remote|chat)\.html$/u;

interface Dialog {
  file: string;
  /** What it may be called in a walk's list: its test id, else its title with "…" for a name in quotes. */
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
    if (!/<(Confirm)?Dialog\b/u.test(text) || name === join('ui', 'dialogs', 'Dialog.tsx')) continue;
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
        const ids = of('testId').map((id) => new RegExp(`dialog ${id.replace('\u0000', '.*')} “`, 'u'));
        out.push({
          file: `${relative(join(SOURCE, 'src'), file)}:${String(line)}`,
          // By its title only where it has no test id: many questions are called "Remove …?".
          called: ids.length > 0 ? ids : of('title').map(said),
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
  ].filter((line) => !Object.keys(NOT_WALKED).some((known) => line.includes(known)));
  console.log(
    `${String(dialogs.length)} dialogs and ${String(windows.length)} windows in the source, ${String(left.length)} met by no walk`,
  );
  expect(
    left,
    'windows and dialogs no walk has opened: open them from a room of walk.ts, or say why not',
  ).toEqual([]);
});
