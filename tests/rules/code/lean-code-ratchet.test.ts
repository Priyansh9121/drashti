import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * alpha.30's lean-code rule (owner, 18 Dec 2026): "keep the code organised and always remove unused code, and keep only
 * required code". The lightest tier of alpha.30's tests: what alpha.29 (6a023b2b65) carries that nothing uses is
 * listed in tests/rules/code/lists/lean-code.txt, one line each, and the list may only shrink. New code that nothing uses (a
 * file nothing loads, an export no file imports and its own file never uses, a body copied whole) fails here by name;
 * a change that removes old unused code strikes its lines off the list in the same commit (the snapshot's diff says
 * which), so the list is always exactly what is left. Read by TypeScript's own parser, without a type check:
 *
 *   unreachable    a source file neither the built app (electron.vite.config.ts's inputs, the pages' scripts) nor any
 *                  test, script or tool loads
 *   test-only      a source file only tests, scripts or tools load: the built app never does
 *   dead           an export nothing imports and its own file never uses
 *   unresolved     a relative import naming no file (alpha.29 has some: copies kept outside their folder)
 *   copied         a function body of 300 characters or more, the same (spacing aside) in two or more places
 *
 * Out of scope: exports used in their own file (an unneeded `export`, not dead code), and exports only tests use.
 */

const ROOT = resolve(__dirname, '..', '..', '..');
const EXT = ['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx'];
const rel = (p: string) => relative(ROOT, p).split(sep).join('/');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'out', 'dist', '__inventory__', '__snapshots__'].includes(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXT.includes(extname(e.name)) && !e.name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

interface Import {
  to: string | null;
  spec: string;
  names: Set<string> | '*';
}
interface Info {
  imports: Import[];
  exports: Map<string, string>;
  text: string;
  bodies: { name: string; body: string }[];
}

function survey() {
  const files = ['src', 'tests', 'scripts', 'tools']
    .map((d) => join(ROOT, d))
    .filter((d) => existsSync(d))
    .flatMap((d) => walk(d));
  for (const f of readdirSync(ROOT)) if (/\.(config\.)?(ts|mjs|js|cjs)$/u.test(f)) files.push(join(ROOT, f));
  const fileSet = new Set(files);
  const resolveSpec = (from: string, spec: string): string | null => {
    const clean = spec.split('?')[0] ?? '';
    if (!clean.startsWith('.')) return null;
    const base = resolve(dirname(from), clean);
    const tries = [base, ...EXT.map((e) => base + e), ...EXT.map((e) => join(base, `index${e}`))];
    if (/\.(m|c)?js$/u.test(base)) {
      const stem = base.replace(/\.(m|c)?js$/u, '');
      tries.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`);
    }
    for (const t of tries) if (fileSet.has(t)) return t;
    if (existsSync(base) && statSync(base).isFile()) return base;
    return `UNRESOLVED:${clean}`;
  };
  const info = new Map<string, Info>();
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    const sf = ts.createSourceFile(
      f,
      text,
      ts.ScriptTarget.Latest,
      true,
      f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const imports: Import[] = [];
    const exports = new Map<string, string>();
    const bodies: { name: string; body: string }[] = [];
    const modifiers = (n: ts.Node) => (ts.canHaveModifiers(n) ? (ts.getModifiers(n) ?? []) : []);
    const exported = (n: ts.Node) => modifiers(n).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const isDefault = (n: ts.Node) => modifiers(n).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    const spec = (n: ts.Expression | undefined) => (n && ts.isStringLiteral(n) ? n.text : null);
    for (const st of sf.statements) {
      if (ts.isImportDeclaration(st)) {
        const s = spec(st.moduleSpecifier);
        if (s === null) continue;
        const c = st.importClause;
        const names = new Set<string>();
        let star = false;
        if (c?.name) names.add('default');
        if (c?.namedBindings) {
          if (ts.isNamespaceImport(c.namedBindings)) star = true;
          else for (const el of c.namedBindings.elements) names.add((el.propertyName ?? el.name).text);
        }
        imports.push({ to: resolveSpec(f, s), spec: s, names: star ? '*' : names });
      } else if (ts.isExportDeclaration(st)) {
        const s = spec(st.moduleSpecifier);
        if (s !== null) {
          if (st.exportClause && ts.isNamedExports(st.exportClause)) {
            const names = new Set<string>();
            for (const el of st.exportClause.elements) {
              names.add((el.propertyName ?? el.name).text);
              exports.set(el.name.text, 're-export');
            }
            imports.push({ to: resolveSpec(f, s), spec: s, names });
          } else imports.push({ to: resolveSpec(f, s), spec: s, names: '*' });
        } else if (st.exportClause && ts.isNamedExports(st.exportClause))
          for (const el of st.exportClause.elements) exports.set(el.name.text, 'list');
      } else if (ts.isExportAssignment(st)) exports.set('default', 'default');
      else if (exported(st)) {
        if (ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations)
            if (ts.isIdentifier(d.name)) exports.set(d.name.text, 'const');
        } else if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st))
          exports.set(
            isDefault(st) ? 'default' : (st.name?.text ?? 'default'),
            ts.isClassDeclaration(st) ? 'class' : 'function',
          );
        else if (ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st))
          exports.set(st.name.text, 'type');
        else if (ts.isEnumDeclaration(st)) exports.set(st.name.text, 'enum');
      }
    }
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const a0 = n.arguments[0];
        const lit = a0 && (ts.isStringLiteral(a0) || ts.isNoSubstitutionTemplateLiteral(a0)) ? a0.text : null;
        const callee = n.expression.getText(sf);
        if (
          lit !== null &&
          (n.expression.kind === ts.SyntaxKind.ImportKeyword ||
            callee === 'require' ||
            callee === 'import.meta.glob')
        )
          imports.push({ to: resolveSpec(f, lit), spec: lit, names: '*' });
      }
      if (ts.isNewExpression(n) && n.expression.getText(sf) === 'URL' && n.arguments?.length === 2) {
        const a0 = n.arguments[0];
        if (a0 && ts.isStringLiteral(a0) && n.arguments[1]?.getText(sf) === 'import.meta.url')
          imports.push({ to: resolveSpec(f, a0.text), spec: a0.text, names: '*' });
      }
      if (
        ts.isImportTypeNode(n) &&
        ts.isLiteralTypeNode(n.argument) &&
        ts.isStringLiteral(n.argument.literal)
      )
        imports.push({
          to: resolveSpec(f, n.argument.literal.text),
          spec: n.argument.literal.text,
          names: new Set([n.qualifier ? (n.qualifier.getText(sf).split('.')[0] ?? '') : 'default']),
        });
      const body =
        (ts.isFunctionDeclaration(n) ||
          ts.isMethodDeclaration(n) ||
          ts.isFunctionExpression(n) ||
          ts.isArrowFunction(n)) &&
        n.body &&
        ts.isBlock(n.body)
          ? n.body.getText(sf).replace(/\s+/gu, ' ')
          : null;
      if (body !== null && body.length >= 300) {
        const named = n as ts.FunctionDeclaration;
        const parent = n.parent as ts.Node | undefined;
        const name =
          named.name?.getText(sf) ??
          (parent && ts.isVariableDeclaration(parent) ? parent.name.getText(sf) : null) ??
          (parent && ts.isPropertyAssignment(parent) ? parent.name.getText(sf) : null) ??
          '(anonymous)';
        bodies.push({ name, body });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    info.set(f, { imports, exports, text, bodies });
  }
  return { files, info };
}

function leanLines(): string[] {
  const { files, info } = survey();
  const src = join(ROOT, 'src') + sep;
  const isTest = (f: string) =>
    /\.(test|spec|probe)\.(m|c)?[jt]sx?$/u.test(f) ||
    !f.startsWith(src) ||
    /[\\/](testing|__fixtures__|fixtures)[\\/]/u.test(f) ||
    /\.fixture\.tsx?$/u.test(f);
  const vite = readFileSync(join(ROOT, 'electron.vite.config.ts'), 'utf8');
  const entries = new Set<string>();
  for (const m of vite.matchAll(/resolve\('(src\/[^']+\.(?:ts|tsx|mjs|js))'\)/gu))
    entries.add(join(ROOT, m[1] ?? ''));
  for (const h of readdirSync(join(ROOT, 'src', 'renderer')).filter((x) => x.endsWith('.html'))) {
    const html = readFileSync(join(ROOT, 'src', 'renderer', h), 'utf8');
    for (const m of html.matchAll(/src="\.\/(src\/[^"]+)"/gu))
      entries.add(join(ROOT, 'src', 'renderer', m[1] ?? ''));
  }
  const reach = (from: Iterable<string>) => {
    const seen = new Set<string>();
    const stack = [...from];
    while (stack.length) {
      const f = stack.pop() ?? '';
      if (seen.has(f)) continue;
      seen.add(f);
      for (const i of info.get(f)?.imports ?? [])
        if (i.to && !i.to.startsWith('UNRESOLVED')) stack.push(i.to);
    }
    return seen;
  };
  const product = reach(entries);
  const tested = reach(files.filter(isTest));
  const sources = files.filter((f) => f.startsWith(src) && !isTest(f));
  const lines: string[] = [];
  for (const f of sources)
    if (!product.has(f)) lines.push(`${tested.has(f) ? 'test-only' : 'unreachable'} ${rel(f)}`);
  // Each export's importers, anywhere.
  const named = new Map<string, number>();
  const starred = new Map<string, number>();
  for (const i of info.values())
    for (const im of i.imports) {
      if (!im.to || !info.has(im.to)) continue;
      if (im.names === '*') starred.set(im.to, (starred.get(im.to) ?? 0) + 1);
      else for (const n of im.names) named.set(`${im.to}#${n}`, (named.get(`${im.to}#${n}`) ?? 0) + 1);
    }
  for (const f of sources) {
    if (entries.has(f)) continue;
    const i = info.get(f);
    if (!i) continue;
    for (const [name, kind] of i.exports) {
      if ((named.get(`${f}#${name}`) ?? 0) + (starred.get(f) ?? 0) > 0) continue;
      const own =
        name === 'default'
          ? 0
          : (i.text.match(new RegExp(`\\b${name.replace(/\$/gu, '\\$')}\\b`, 'gu'))?.length ?? 1) - 1;
      if (own === 0) lines.push(`dead ${rel(f)} ${name} (${kind})`);
    }
  }
  for (const [f, i] of info)
    for (const im of i.imports)
      if (im.to?.startsWith('UNRESOLVED')) lines.push(`unresolved ${rel(f)} -> ${im.spec}`);
  const copies = new Map<string, string[]>();
  for (const f of sources)
    for (const b of info.get(f)?.bodies ?? []) {
      const key = createHash('sha256').update(b.body).digest('hex').slice(0, 12);
      copies.set(key, [...(copies.get(key) ?? []), `${rel(f)}:${b.name}`]);
    }
  for (const [key, at] of copies)
    if (at.length > 1) lines.push(`copied ${key} x${String(at.length)} ${at.sort().join(' | ')}`);
  return lines.sort();
}

describe("alpha.30's lean code: nothing new that nothing uses (owner, 18 Dec)", () => {
  it('lists exactly the unused code alpha.29 left, and never more', async () => {
    const lines = leanLines();
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./lists/lean-code.txt');
  }, 120_000);
});
