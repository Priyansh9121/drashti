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
    expect(files).not.toContain('shared/appearance/rules.ts');
  });
});
