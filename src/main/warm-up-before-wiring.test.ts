import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/* The Node lifecycle fixture runs the production ports, rather than rendering the whole WarmUp. These guards pin
 * their real parent's refs/phase/callback wiring. The existing readback/image-order tests retain their original bars. */
const code = readFileSync(join(__dirname, '../renderer/src/render/WarmUp.tsx'), 'utf8');
const source = ts.createSourceFile('WarmUp.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function nodes<T extends ts.Node>(root: ts.Node, take: (node: ts.Node) => node is T): T[] {
  const found: T[] = [];
  const visit = (node: ts.Node): void => {
    if (take(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}
function declared(name: string): ts.FunctionDeclaration {
  const found = source.statements.find(
    (node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  if (!found) throw new Error(`Missing production function ${name}`);
  return found;
}
function calls(root: ts.Node, name: string): ts.CallExpression[] {
  return nodes(root, ts.isCallExpression).filter((node) => node.expression.getText(source) === name);
}
function properties(call: ts.CallExpression): string[] {
  const argument = call.arguments[0];
  if (!argument || !ts.isObjectLiteralExpression(argument))
    throw new Error('Expected the original object argument');
  return argument.properties.map((property) => property.getText(source).replace(/\s+/gu, ' '));
}

describe('the production WarmUp wires the tested lifecycle ports to its existing state and refs', () => {
  const parent = declared('WarmUp');

  it('passes the phase, portal parent, canvas key inputs, picture and same three refs in the original final sibling', () => {
    const ports = nodes(parent, ts.isJsxSelfClosingElement).filter(
      (node) => node.tagName.getText(source) === 'NativeWarmUpLayer',
    );
    expect(ports).toHaveLength(1);
    const port = ports[0];
    if (!port) throw new Error('Missing native portal callsite');
    expect(port.attributes.properties.map((attribute) => attribute.getText(source))).toEqual([
      'page={page}',
      'phase={step.phase}',
      'uiParent={uiParent}',
      'canvas={canvas}',
      'chipless={chipless}',
      'structurePicture={structurePicture}',
      'uiDrawing={uiDrawing}',
      'uiPainted={uiPainted}',
      'uiStructure={uiStructure}',
    ]);
    expect(code.indexOf('data-warm-final-cover=')).toBeLessThan(port.pos);
    expect(port.parent.kind).toBe(ts.SyntaxKind.JsxFragment);
  });

  it('registers before only in the before branch, with the actual warming/ref/ready and unchanged hold-frame source', () => {
    const registrations = calls(parent, 'startWarmUpBeforeFrames');
    expect(registrations).toHaveLength(1);
    const registration = registrations[0];
    if (!registration) throw new Error('Missing before-frame callsite');
    const passed = properties(registration);
    expect(passed.slice(0, 4)).toEqual([
      'drewFrame',
      'live: warming',
      'keep',
      // E188 part 1 (4afa41e1ec): LIVE's scenes turn part-way a few at a time first ('turning'); an output's all at
      // once, as before ('during'). Still one setStep with the engine's time, nothing else.
      "ready: () => { // The LIVE picture's scenes turn part-way a few at a time first (E188); an output's all at once, as before. const at = engineNow(); setStep((s) => ({ ...s, phase: page === 'live' ? 'turning' : 'during', at })); }",
    ]);
    expect(passed).toHaveLength(5);
    expect(passed[4]).toContain('...(hold ? { frame: (tick: FrameRequestCallback) =>');
    expect(passed[4]).toContain("new CustomEvent('drashti-test-warm-up-before-frame'");
    expect(passed[4]).toContain('detail: { tick, drew: drewFrame.current }');
    expect(passed[4]).toContain('if (canvasHost.current?.dispatchEvent(request) === false) return 0;');
    expect(passed[4]).toContain('return requestAnimationFrame(tick);');
    let branch: ts.Node = registration;
    while (!ts.isIfStatement(branch) && !ts.isFunctionDeclaration(branch)) branch = branch.parent;
    expect(ts.isIfStatement(branch) ? branch.expression.getText(source) : '').toBe("step.phase === 'before'");
    const helperCall = calls(declared('startWarmUpBeforeFrames'), 'drawBeforeFrames');
    expect(helperCall).toHaveLength(1);
    expect(helperCall[0] && properties(helperCall[0])).toEqual([
      'count: BEFORE_FRAMES',
      'each: () => { drewFrame.current = true; }',
      '...frames',
    ]);
  });

  it('returns the actual cap/visibility cleanup from the same effect and retains both frame and cap budgets', () => {
    const watched = calls(parent, 'watchWarmUpEnd');
    expect(watched).toHaveLength(1);
    const watch = watched[0];
    if (!watch) throw new Error('Missing end watch callsite');
    expect(properties(watch)).toEqual(['finish', 'mark', 'began', 'finished', 'ended']);
    expect(ts.isReturnStatement(watch.parent)).toBe(true);
    const effect = watch.parent.parent.parent.parent;
    expect(ts.isCallExpression(effect) ? effect.expression.getText(source) : '').toBe('useEffect');
    expect(ts.isCallExpression(effect) ? effect.arguments[1]?.getText(source) : '').toBe('[finish, mark]');
    const constants = nodes(source, ts.isVariableDeclaration);
    for (const [name, value] of [
      ['BEFORE_FRAMES', '2'],
      ['CAP_MS', '8000'],
    ]) {
      expect(constants.find((node) => node.name.getText(source) === name)?.initializer?.getText(source)).toBe(
        value,
      );
    }
    const timer = calls(declared('watchWarmUpEnd'), 'setTimeout');
    expect(timer).toHaveLength(1);
    expect(timer[0]?.arguments[1]?.getText(source)).toBe('CAP_MS');
  });
});
