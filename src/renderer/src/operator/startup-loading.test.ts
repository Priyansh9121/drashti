import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const entry = resolve('src/renderer/src/operator/App.tsx');
const source = (file: string) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

/** Follow actual value imports: type-only edges cannot put code in the startup bundle. */
function eagerFiles(file: string, found = new Set<string>()): Set<string> {
  if (found.has(file)) return found;
  found.add(file);
  for (const node of source(file).statements) {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) continue;
    const clause = node.importClause;
    if (clause?.isTypeOnly) continue;
    if (
      clause &&
      !clause.name &&
      clause.namedBindings &&
      ts.isNamedImports(clause.namedBindings) &&
      clause.namedBindings.elements.every((item) => item.isTypeOnly)
    )
      continue;
    const name = node.moduleSpecifier.text;
    if (!name.startsWith('.')) continue;
    const base = resolve(dirname(file), name);
    const next = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find(existsSync);
    if (next) eagerFiles(next, found);
  }
  return found;
}

describe('operator startup', () => {
  it('asks for mode and single-letter keys before any other mount connection', () => {
    const text = readFileSync(entry, 'utf8');
    const effect = text.slice(text.indexOf('function useConnections'));
    const calls = [...effect.matchAll(/^    (connect\w+|watch\w+)\(/gmu)].map((m) => m[1]);
    expect(calls.slice(0, 2)).toEqual(['connectMode', 'connectSingleKeys']);
    expect(calls.filter((name) => name === 'connectMode')).toHaveLength(1);
    expect(calls.filter((name) => name === 'connectSingleKeys')).toHaveLength(1);
  });

  it('keeps rarely opened content out of the eager import graph in either mode', () => {
    const files = [...eagerFiles(entry)].map((file) => file.split('/').at(-1));
    for (const name of [
      'TimerForm.tsx',
      'MessagesPanel.tsx',
      'ReportDialog.tsx',
      'StageLayoutEditor.tsx',
      'StageLayoutCanvas.tsx',
    ])
      expect(files, `${name} should load only when opened`).not.toContain(name);
  });
});
