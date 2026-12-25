import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

export interface LtSourceClosure {
  files: string[];
  missing: string[];
}
/** Actual local static import/resource closure; this is not semantic recognition of abstract art. */
export function ltSourceClosure(root: string, entries: readonly string[]): LtSourceClosure {
  const absoluteRoot = resolve(root);
  const pending = entries.map((entry) => resolve(absoluteRoot, entry));
  const files = new Set<string>();
  const missing = new Set<string>();
  const add = (source: string, specifier: string) => {
    if (!specifier.startsWith('.')) return;
    const clean = specifier.split(/[?#]/u)[0] ?? '';
    const stem = resolve(dirname(source), clean);
    if (!stem.startsWith(absoluteRoot + sep)) throw new Error('LT import escapes the candidate checkout');
    const candidates = [
      stem,
      ...['.ts', '.tsx', '.js', '.jsx', '.json', '/index.ts', '/index.tsx'].map((ext) => stem + ext),
    ];
    if (/\.[cm]?js$/u.test(stem)) candidates.push(stem.replace(/\.[cm]?js$/u, '.ts'));
    const found = candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
    if (found) pending.push(found);
    else missing.add(`${relative(absoluteRoot, source)} -> ${specifier}`);
  };
  while (pending.length > 0) {
    const file = pending.pop();
    if (!file) continue;
    // By one name on every system: Windows writes its folders with a backslash.
    const name = relative(absoluteRoot, file).replaceAll(sep, '/');
    if (files.has(name)) continue;
    if (!existsSync(file) || !statSync(file).isFile()) {
      missing.add(name);
      continue;
    }
    files.add(name);
    const ext = extname(file);
    if (/\.[cm]?[jt]sx?$/u.test(ext)) {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node) => {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          !(ts.isExportDeclaration(node) && node.isTypeOnly) &&
          !(ts.isImportDeclaration(node) && node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        )
          add(file, node.moduleSpecifier.text);
        if (
          ts.isCallExpression(node) &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
        ) {
          const argument = node.arguments[0];
          if (argument && ts.isStringLiteral(argument)) add(file, argument.text);
        }
        if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL') {
          const argument = node.arguments?.[0];
          if (argument && ts.isStringLiteral(argument)) add(file, argument.text);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    } else if (ext === '.css') {
      const css = readFileSync(file, 'utf8');
      for (const match of css.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)|@import\s+['"]([^'"]+)['"]/gu))
        add(file, match[1] ?? match[2] ?? '');
    }
  }
  return { files: [...files].sort(), missing: [...missing].sort() };
}
