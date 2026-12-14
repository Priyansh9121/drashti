import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const app = join(__dirname, '..', '..');

async function importMessages(path: string): Promise<string[]> {
  const lint = new ESLint({ cwd: app });
  const results = await lint.lintText(`import { value } from '${path}';\nexport { value };\n`, {
    filePath: join(app, 'src/renderer/src/render/catalogue-motion.ts'),
  });
  return results.flatMap((result) =>
    result.messages.filter((message) => message.ruleId === 'no-restricted-imports').map((m) => m.message),
  );
}

describe('the audience motion policy import boundary', () => {
  it('allows only the exact motion policy module, retaining the other operator import bans', async () => {
    expect(await importMessages('../motion/policy')).toEqual([]);
    expect(await importMessages('../motion/policy.ts')).toEqual([]);
    for (const path of ['../motion', '../motion/index', '../motion/MotionChoice', '../appearance/store'])
      expect(await importMessages(path), path).not.toEqual([]);
  });

  it('keeps policy loading independent of operator UI, React, animation targets and runtime imports', () => {
    const path = join(app, 'src/renderer/src/motion/policy.ts');
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const runtimeImports: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) && node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword)
        runtimeImports.push(node.moduleSpecifier.getText(source));
      if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly)
        runtimeImports.push(node.moduleSpecifier.getText(source));
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
        runtimeImports.push(node.getText(source));
      ts.forEachChild(node, visit);
    };
    visit(source);
    expect(runtimeImports, 'the audience policy has no operator or library runtime dependency').toEqual([]);
    expect(source.text).not.toMatch(/React|\.animate\(|createTimeline|requestAnimationFrame/u);
  });
});
