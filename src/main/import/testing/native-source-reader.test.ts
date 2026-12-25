import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import ts from 'typescript';
import { afterEach, expect, it } from 'vitest';
import { readEditablePptx } from '../deck/powerpoint/editable-pptx';
import { editablePptxFixture, slideXml, wordsShape } from './editable-pptx-fixture';
import { nativeSourceReader } from './native-source-reader';

const require = createRequire(import.meta.url);
const pdfRequire = createRequire(require.resolve('pdfjs-dist/package.json'));
const canvasLoadedAtCollection = Boolean(pdfRequire.cache[pdfRequire.resolve('@napi-rs/canvas')]);
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

// C23's review LOW-3: the unit seam answers as the document reader does, a page over a limit with its own note, so
// a test can run a deck from the reader to Edit slides in one piece.
it('passes on a PowerPoint page’s own note and the deck’s page count, as the document reader does', async () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-placeholder-seam-notes-'));
  roots.push(root);
  const file = join(root, 'Placeholder seam notes.pptx');
  const words = wordsShape('<a:p><a:r><a:t>Placeholder readable words</a:t></a:r></a:p>');
  writeFileSync(
    file,
    editablePptxFixture({ slides: [slideXml(words), slideXml(words.repeat(501)), slideXml(words)] }),
  );
  const read = await nativeSourceReader({
    ext: 'pptx',
    file,
    outDir: join(root, 'prepared'),
    sourcePages: [0, 1, 2],
    signal: new AbortController().signal,
    checkpoint: () => Promise.resolve(true),
  });
  expect(read).toMatchObject({
    ok: true,
    total: 3,
    failed: [1],
    pages: [{ sourceIndex: 0 }, { sourceIndex: 2 }],
  });
  // The reader's own note for that page, whatever its words, and no other.
  const direct = await readEditablePptx(file, join(root, 'direct'));
  expect(direct.failedNotes?.[1]).toHaveLength(1);
  expect(read.ok ? read.failedNotes : undefined).toEqual({ 1: direct.failedNotes?.[1] });
});

// Collection owns the process-wide PDF.js/canvas startup, rather than whichever PDF row runs first.
it('loads PDF.js and its native canvas dependency during module collection', () => {
  const file = join(__dirname, 'native-source-reader.ts');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const pdfModules = ['pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/legacy/build/pdf.worker.mjs'];
  const deferred: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require' &&
          node.arguments.some(
            (arg) => ts.isStringLiteral(arg) && /pdfjs-dist|@napi-rs\/canvas/u.test(arg.text),
          )))
    ) {
      deferred.push(node.getText(source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  expect(deferred, 'PDF runtime initialization must not be deferred into a reader call').toEqual([]);
  const imports = source.statements.flatMap((statement) =>
    ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)
      ? [statement.moduleSpecifier.text]
      : [],
  );
  expect(imports).toEqual(expect.arrayContaining(pdfModules));
  expect(canvasLoadedAtCollection, 'PDF.js must load its native canvas before any test runs').toBe(true);
});
