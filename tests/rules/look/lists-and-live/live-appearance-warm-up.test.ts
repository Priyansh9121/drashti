import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

describe('the first-live pipeline warm-up', () => {
  it('mounts once, only for the operator LIVE page, inside the existing covered drawing', () => {
    const code = readFileSync(
      join(__dirname, '../../../../src/renderer/src/render/warm-up/WarmUp.tsx'),
      'utf8',
    );
    const source = ts.createSourceFile('WarmUp.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const calls: ts.JsxSelfClosingElement[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'LiveAppearanceWarmUp')
        calls.push(node);
      ts.forEachChild(node, visit);
    };
    visit(source);
    expect(calls).toHaveLength(1);
    const call = calls[0];
    if (!call) throw new Error('Missing live-appearance warm-up');
    const ancestors: ts.Node[] = [];
    let node: ts.Node = call;
    while (!ts.isSourceFile(node)) {
      node = node.parent;
      ancestors.push(node);
    }
    expect(
      ancestors.some(
        (node) =>
          ts.isBinaryExpression(node) &&
          node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
          node.left.getText(source) === "page === 'live'" &&
          node.right === call,
      ),
    ).toBe(true);
    expect(
      ancestors.some(
        (node) =>
          ts.isJsxElement(node) &&
          node.openingElement.attributes.properties.some(
            (attribute) =>
              ts.isJsxAttribute(attribute) && attribute.name.getText(source) === 'data-warm-drawing',
          ),
      ),
    ).toBe(true);
  });
});
