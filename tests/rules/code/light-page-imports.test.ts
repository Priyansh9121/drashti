import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** A plain name or vector mark must not make these small pages load the appearance colour-rule engine. */
function eagerFiles(file: string, files = new Set<string>()): Set<string> {
  if (files.has(file)) return files;
  files.add(file);
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
    const specifier = node.moduleSpecifier;
    if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) continue;
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (clause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      if (
        clause &&
        !clause.name &&
        clause.namedBindings &&
        ts.isNamedImports(clause.namedBindings) &&
        clause.namedBindings.elements.every((item) => item.isTypeOnly)
      )
        continue;
    } else if (node.isTypeOnly) continue;
    const base = resolve(dirname(file), specifier.text);
    const next = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find(existsSync);
    if (next) eagerFiles(next, files);
  }
  return files;
}

describe('small page startup imports', () => {
  it.each([
    ['pairing', 'src/renderer/src/web/pair/main.tsx'],
    ['Access List', 'src/renderer/src/access-list/main.tsx'],
    ['lock', 'src/renderer/src/access/main.tsx'],
  ])('%s does not eagerly import the appearance colour-rule engine', (_name, entry) => {
    const files = [...eagerFiles(resolve(entry))].map((file) =>
      relative(resolve('src'), file).split(sep).join('/'),
    );
    expect(files).not.toContain('shared/appearance/colours/rules.ts');
  });

  // Until 25 Dec 2026 they were 50 KB of the 450 the Access List may start with, and the page had no room left.
  it('Access List starts without its dialogs and what only a dialog needs', () => {
    const files = [...eagerFiles(resolve('src/renderer/src/access-list/main.tsx'))].map((file) =>
      relative(resolve('src/renderer/src'), file).split(sep).join('/'),
    );
    expect(files).toContain('access-list/AccessListApp.tsx');
    for (const later of [
      'access-list/AccessDialogs.tsx',
      'ui/dialogs/Dialog.tsx',
      'motion/showpieces/pour.ts',
      'ui/buttons/Toggle.tsx',
    ])
      expect(files).not.toContain(later);
  });

  // Until 25 Dec 2026 the other four tabs and their search were 26 KB of the 750 the studio may start with.
  it('the Lower Thirds studio starts with the tab it opens on, not the others and their search', () => {
    const files = [...eagerFiles(resolve('src/renderer/src/lower-thirds/studio/main.tsx'))].map((file) =>
      relative(resolve('src'), file).split(sep).join('/'),
    );
    expect(files).toContain('renderer/src/lower-thirds/studio/WordsTab.tsx');
    for (const later of [
      'renderer/src/lower-thirds/studio/StudioTabs.tsx',
      'renderer/src/lower-thirds/studio/FindBox.tsx',
      'shared/lower-thirds/templates/lower-third-search.ts',
    ])
      expect(files).not.toContain(later);
  });

  // Until 25 Dec 2026 the "?" on a panel brought the whole show's state and its checks with it, over 130 KB, by way of
  // the manual's list of chapters: one question asked only by the manual's own Print… (shared/words/print-waits.ts).
  it('a panel and its "?" do not bring the show\'s state and its checks along', () => {
    const files = [...eagerFiles(resolve('src/renderer/src/help/WhatIsThis.tsx'))].map((file) =>
      relative(resolve('src'), file).split(sep).join('/'),
    );
    expect(files).toContain('shared/help/manual.ts');
    expect(files).not.toContain('shared/engine/state.ts');
  });

  // Until 25 Dec 2026 one question each asked of the dialogs' stepping back and of the choices' pill brought all their
  // movements to every page: 22 KB of the 400 the lock page may start with.
  it.each([
    [
      'a button',
      'ui/buttons/Button.tsx',
      [
        'motion/showpieces/step-back.ts',
        'motion/cards/stage.ts',
        'motion/showpieces/pour.ts',
        'ui/panels/fold.ts',
        'ui/dialogs/Dialog.tsx',
      ],
    ],
    [
      'a field',
      'ui/panels/Field.tsx',
      ['ui/buttons/ConsoleChoicePill.tsx', 'motion/console/console-choice-motion.ts'],
    ],
  ])('%s does not bring the movements of dialogs and choices along', (_name, entry, later) => {
    const files = [...eagerFiles(resolve('src/renderer/src', entry))].map((file) =>
      relative(resolve('src/renderer/src'), file).split(sep).join('/'),
    );
    expect(files).toContain(entry);
    expect(files.filter((file) => later.includes(file))).toEqual([]);
  });

  // Until 25 Dec 2026 these were 80 KB of the 2348 the main window may start with: each is drawn only once it is
  // opened, and its code is read ahead as the window rests (operator/LazyDialogs.tsx).
  it('the main window starts without the dialogs that wait for a press', () => {
    const files = [...eagerFiles(resolve('src/renderer/src/operator/main.tsx'))].map((file) =>
      relative(resolve('src'), file).split(sep).join('/'),
    );
    expect(files).toContain('renderer/src/operator/LazyDialogs.tsx');
    const later = [
      'renderer/src/markers/MarkersDialog.tsx',
      'renderer/src/markers/Timeline.tsx',
      'renderer/src/pictures/PictureEditor.tsx',
      'renderer/src/pictures/CropBox.tsx',
      'renderer/src/operator/pip/PipDialog.tsx',
      'renderer/src/operator/pip/PipPreview.tsx',
      'renderer/src/operator/timers/TimerLookDialog.tsx',
      'renderer/src/operator/keys/KeysSheet.tsx',
      'renderer/src/backups/BackupsDialog.tsx',
      'renderer/src/ui/numbers/TimeInput.tsx',
      'renderer/src/ui/numbers/time-wheel.ts',
      'shared/controls/window-keys.ts',
    ];
    expect(later.filter((file) => !existsSync(resolve('src', file)))).toEqual([]);
    expect(files.filter((file) => later.includes(file))).toEqual([]);
  });
});
