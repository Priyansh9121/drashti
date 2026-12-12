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
  // Re-pinned 11 Dec 2026 (was 5c3c030e…): the lamp left the empty places (the owner, of the diya above "Nothing chosen
  // yet" and in the empty places: "Both of those"), so the warm-up's empty surface and dashed empty playlist draw their
  // icons, and its wisp's style pulses went with the wisp. Nothing else in the source changed.
  expect(hash(source.replace(pattern, ''))).toBe(
    'd45a60a5cea555a4e5ffcc292a0e6a9acd29b67f4b357e58ccd70194997290be',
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
  // Re-pinned 11 Dec 2026 (was 50d686ab…, the P13 re-aim c394e369b's; 38120e34… before it): the empty state's
  // arrival is copied as the window draws it with no lamp, nor its wisp (the owner: "Both of those"); without startup
  // warming it creates no nested-opacity kind (it did with the wisp); and the warm-up's copy is checked for one
  // translucent surface over its icon, the wisp's nested one gone with it. The two warm lists above unchanged.
  // Re-pinned 12 Dec 2026 (was e812b839…, alpha.28 UI pass P3): the isolated row's two class strings (:506, :536) are
  // rowClass's as it draws now, d-row and the chosen fill bg-(--state-fill,var(--color-panel-3)) for bg-panel-3; no
  // action or assertion changed, and the two warm lists above unchanged.
  expect(hash(lines.filter((line) => line.trim() !== added).join('\n'))).toBe(
    '7f31978f2a5ff07aaa7ca8935033edcf2b6a314cc3c3236ac7248020187b9dae',
  );
});
