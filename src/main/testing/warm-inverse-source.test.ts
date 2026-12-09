import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import ts from 'typescript';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
// warm11 (alpha.27) adds three marked blocks: the early canvas's analytically clipped drawing, its one call in the paint,
// and an early selected-row border. Outside them (and the four-command paint) the old source is unchanged, as pinned.
const warm11 =
  /^[\t ]*(?:\/\/|\{\/\*) WARM11 BEGIN (\w+)(?: \*\/\})?\n[\s\S]*?^[\t ]*(?:\/\/|\{\/\*) WARM11 END \1(?: \*\/\})?\n/gmu;
it('preserves the entire old warm-up source outside the single four-command border paint', () => {
  const marked = readFileSync('src/renderer/src/ui/structure-warm-up.tsx', 'utf8');
  expect([...marked.matchAll(warm11)].map((block) => block[1])).toEqual(['analytic', 'paint', 'border']);
  const source = marked.replace(warm11, '');
  const pattern = /^[\t ]*\/\/ INVCOVER6 BEGIN paint\n([\s\S]*?)^[\t ]*\/\/ INVCOVER6 END paint\n/gmu;
  const blocks = [...source.matchAll(pattern)];
  expect(blocks).toHaveLength(1);
  expect(hash(source.replace(pattern, ''))).toBe(
    '5c3c030ec1dadaebae52a54f998f792d4897901e64b68c9c85561a264308e4d0',
  );
  const file = ts.createSourceFile('paint.ts', blocks[0]?.[1] ?? '', ts.ScriptTarget.Latest, true);
  expect(file.statements).toHaveLength(4);
  const calls: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) calls.push(n.expression.getText(file));
    ts.forEachChild(n, visit);
  };
  visit(file);
  expect(calls).toEqual(['pen.beginPath', 'pen.rect', 'pen.rect', 'pen.fill']);
});
it('only strengthens the two existing Mac warm-membership lists, preserving every original action and assertion', () => {
  const source = readFileSync('tests/e2e/motionpanels-warm-pipelines.spec.ts', 'utf8');
  const added =
    "'RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[InverseCover] + SolidColor SrcOver ',";
  const lines = source.split('\n');
  expect(lines.filter((line) => line.trim() === added)).toHaveLength(2);
  expect(hash(lines.filter((line) => line.trim() !== added).join('\n'))).toBe(
    '38120e3482939e9330f88469d6f28bebdcbc9cb7a4532565e96e849fa22e87fd',
  );
});
