import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Source-only inspection: the test never imports or starts the operator and its services. */
const raw = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '../../../shared/**/*.ts', '!../**/*.test.{ts,tsx}', '!../../../shared/**/*.test.ts'],
  { query: '?raw', import: 'default', eager: true },
);
function normalise(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}
const sources: Record<string, string> = Object.fromEntries(
  Object.entries(raw).map(([path, text]) => [normalise(`renderer/src/operator/${path}`), text]),
);
const entry = 'renderer/src/operator/App.tsx';
// Parsed without parent links: the walk below reads each statement and its own fields, never a node's parent, and
// linking every node of every file the operator reaches was a second pass over each (9.2 s under load).
const source = (file: string) =>
  ts.createSourceFile(file, sources[file] ?? '', ts.ScriptTarget.Latest, false);

/** Follow actual value imports: type-only edges cannot put code in the startup bundle. */
function eagerFiles(file: string, found = new Set<string>()): Set<string> {
  if (found.has(file)) return found;
  found.add(file);
  for (const node of source(file).statements) {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) continue;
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
    const name = node.moduleSpecifier.text;
    if (!name.startsWith('.')) continue;
    const base = normalise(`${file.split('/').slice(0, -1).join('/')}/${name}`);
    const next = ['.ts', '.tsx', '/index.ts', '/index.tsx']
      .map((ext) => base + ext)
      .find((path) => path in sources);
    if (next) eagerFiles(next, found);
  }
  return found;
}

describe('operator startup', () => {
  it('asks for mode and single-letter keys before any other mount connection', () => {
    const text = sources[entry] ?? '';
    const effect = text.slice(text.indexOf('function useConnections'));
    const calls = [...effect.matchAll(/^ {4}(connect\w+|watch\w+)\(/gmu)].map((m) => m[1]);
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
