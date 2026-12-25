import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * alpha.27 A03 (the arch audit's runtime cycle): perf-scenarios.ts runs the animations scenario, so it loads
 * perf-animations.ts when it runs, and perf-animations.ts takes only types from perf-scenarios.ts (its pictures and
 * videos come from perf-fixtures.ts). Were perf-animations.ts, or anything it loads, to load perf-scenarios.ts again,
 * each would start with the other half made; perf-fixtures.test.ts checks the fixtures, not this. The build keeps
 * import syntax as written (verbatimModuleSyntax), so only a whole `import type` or `export type` is gone when the
 * code runs: `import { type A } from` still loads its module, as a bare import, import() and require() do.
 */

const MAIN = join(__dirname, '..');
const APP = join(MAIN, '..', '..');
const SCENARIOS = join(MAIN, 'performance/perf-scenarios.ts');

/** The modules a file loads when it runs, by the names it gives them. */
function loads(file: string, text = readFileSync(file, 'utf8')): string[] {
  const named: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      // `import type` only: `import defer` still loads its module.
      const typeOnly = node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword;
      if (!typeOnly && ts.isStringLiteral(node.moduleSpecifier)) named.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node)) {
      if (!node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier))
        named.push(node.moduleSpecifier.text);
    } else if (ts.isImportEqualsDeclaration(node)) {
      const reference = node.moduleReference;
      if (
        !node.isTypeOnly &&
        ts.isExternalModuleReference(reference) &&
        ts.isStringLiteral(reference.expression)
      )
        named.push(reference.expression.text);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      const [first] = node.arguments;
      if (first && ts.isStringLiteralLike(first)) named.push(first.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  return named;
}

/** A relative name's file: TypeScript as Vite finds it (`.js` written for `.ts` too), or another kind as named. */
function fileOf(from: string, named: string): string | undefined {
  const base = resolve(dirname(from), named);
  const kind = extname(base);
  const stem = ['.js', '.mjs', '.ts', '.tsx'].includes(kind) ? base.slice(0, -kind.length) : base;
  const typescript = [`${stem}.ts`, `${stem}.tsx`, join(stem, 'index.ts'), join(stem, 'index.tsx')];
  if (kind !== '' && !['.js', '.mjs', '.ts', '.tsx'].includes(kind)) typescript.push(base);
  return typescript.find((file) => existsSync(file));
}

/**
 * Every file of Drashti's own that `start` loads when it runs, directly or through what those load, each with the
 * file that first loaded it (`start` itself too, if something loads it again); and any relative name that is no
 * file, a path the walk could not follow.
 */
function walk(start: string): { by: Map<string, string>; lost: string[] } {
  const by = new Map<string, string>();
  const lost: string[] = [];
  const queue = [start];
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (!/\.tsx?$/u.test(file)) continue;
    for (const named of loads(file)) {
      if (!named.startsWith('.')) continue;
      const next = fileOf(file, named);
      if (next === undefined) lost.push(`${relative(APP, file)}: ${named}`);
      else if (!by.has(next)) {
        by.set(next, file);
        if (next !== start) queue.push(next);
      }
    }
  }
  return { by, lost };
}

/** How `start` comes to load `file`, as a chain of paths from `start`; [] when it does not. */
function chain(start: string, by: Map<string, string>, file: string): string[] {
  if (!by.has(file)) return [];
  const path = [relative(APP, file)];
  for (let at = by.get(file); at !== undefined && at !== start; at = by.get(at))
    path.unshift(relative(APP, at));
  return [relative(APP, start), ...path];
}

describe('the performance scenarios load without a cycle (alpha.27 A03)', () => {
  it('perf-animations.ts never loads perf-scenarios.ts when it runs, directly or through what it loads', () => {
    const start = join(MAIN, 'performance/perf-animations.ts');
    const { by, lost } = walk(start);
    expect(lost).toEqual([]);
    // The walk follows what it loads: its fixtures come from perf-fixtures.ts.
    expect(by.get(join(MAIN, 'performance/perf-fixtures.ts'))).toBe(start);
    expect(chain(start, by, SCENARIOS)).toEqual([]);
  });

  it('perf-scenarios.ts is in no cycle: nothing it loads when it runs loads it again', () => {
    const { by, lost } = walk(SCENARIOS);
    expect(lost).toEqual([]);
    expect(by.get(join(MAIN, 'performance/perf-animations.ts'))).toBe(SCENARIOS);
    expect(chain(SCENARIOS, by, SCENARIOS)).toEqual([]);
  });

  it('sees every way a file loads a module, and leaves out what the build erases', () => {
    const named = './perf-scenarios';
    const loaded = (line: string) =>
      loads(join(MAIN, 'performance/perf-animations.ts'), line).includes(named);
    for (const line of [
      `import { scenario } from '${named}';`,
      `import scenarios from '${named}';`,
      `import * as scenarios from '${named}';`,
      `import { type ScenarioDeps } from '${named}';`,
      `import defer * as scenarios from '${named}';`,
      `import '${named}';`,
      `export { scenario } from '${named}';`,
      `export * from '${named}';`,
      `export { type ScenarioDeps } from '${named}';`,
      `const scenarios = await import('${named}');`,
      `const scenarios = require('${named}');`,
      `import scenarios = require('${named}');`,
    ])
      expect(loaded(line), line).toBe(true);
    for (const line of [
      `import type { ScenarioDeps, ScenarioRun } from '${named}';`,
      `import type * as scenarios from '${named}';`,
      `export type { ScenarioDeps } from '${named}';`,
      `type Scenarios = typeof import('${named}');`,
    ])
      expect(loaded(line), line).toBe(false);
    // A name written with .js finds the .ts file, as Vite and TypeScript's bundler resolution do.
    expect(fileOf(join(MAIN, 'performance/perf-animations.ts'), './perf-scenarios.js')).toBe(SCENARIOS);
  });
});
