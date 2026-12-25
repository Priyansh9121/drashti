import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * A canvas read back inside the LIVE warm-up's measured window waits for every GPU job queued before it (alpha.27
 * warmread, stagecam27's family 4). The structural warm-up's picture was read back there, in Picture's layout effect: on
 * CI's Mac (run 47037921660) the operator page then stood still for 2.3–6.3 s of every LIVE warm-up, and the first
 * launch's warm-up ran out at its cap. Its picture is now made where WarmUp's own placeholder pictures are made, at
 * WarmUp's first render, before the warm-up is marked. Read from the source, as live-appearance-warm-up.test.ts reads it.
 */

const renderer = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
/** The calls that read a canvas's pixels back to the page. */
const READS = new Set(['toDataURL', 'toBlob', 'getImageData', 'convertToBlob', 'readPixels']);
const MAKERS = new Set(['makePicture', 'makeStructurePicture']);

function parse(path: string): ts.SourceFile {
  const code = readFileSync(join(renderer, path), 'utf8');
  return ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

/** Each call of a function or method with one of these names, in source order. */
function callsOf(
  source: ts.SourceFile,
  names: ReadonlySet<string>,
): { name: string; call: ts.CallExpression }[] {
  const found: { name: string; call: ts.CallExpression }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : ts.isIdentifier(callee)
          ? callee.text
          : '';
      if (names.has(name)) found.push({ name, call: node });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The innermost function a node is in: a declared function by its name, an arrow or function by the call it is given to. */
function within(node: ts.Node, source: ts.SourceFile): string {
  for (let at = node.parent; !ts.isSourceFile(at); at = at.parent) {
    if (ts.isFunctionDeclaration(at)) return `function ${at.name?.text ?? '(anonymous)'}`;
    if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) {
      const use = at.parent;
      return ts.isCallExpression(use) && use.arguments[0] === at
        ? `${use.expression.getText(source)}(…)`
        : 'a function';
    }
  }
  return 'the module';
}

describe('the LIVE warm-up reads no canvas back inside its measured window (alpha.27 warmread)', () => {
  const warmUp = parse(join('render', 'warm-up', 'WarmUp.tsx'));
  const structure = parse(join('ui', 'panels', 'structure-warm-up.tsx'));

  it('reads canvases back only in its picture makers, never in an effect or a frame of its drawing', () => {
    expect(callsOf(warmUp, READS).map(({ call }) => within(call, warmUp))).toEqual(['function makePicture']);
    expect(callsOf(structure, READS).map(({ call }) => within(call, structure))).toEqual([
      'function makeStructurePicture',
    ]);
  });

  it('makes its pictures at WarmUp’s first render, before the warm-up is marked, and nowhere else', () => {
    expect(callsOf(structure, MAKERS)).toEqual([]);
    expect(callsOf(warmUp, MAKERS).map(({ name, call }) => `${name} in ${within(call, warmUp)}`)).toEqual([
      'makePicture in useMemo(…)',
      'makePicture in useMemo(…)',
      'makePicture in useMemo(…)',
      'makeStructurePicture in useMemo(…)',
    ]);
  });

  it('gives the structural warm-up the picture made then', () => {
    const made = callsOf(warmUp, new Set(['makeStructurePicture']))[0]?.call;
    let held: ts.Node | undefined = made;
    while (held && !ts.isVariableDeclaration(held)) held = held.parent;
    const name = held && ts.isVariableDeclaration(held) ? held.name.getText(warmUp) : '(not held)';
    const given: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(warmUp) === 'StructuralWarmUp')
        for (const attribute of node.attributes.properties)
          if (ts.isJsxAttribute(attribute) && attribute.name.getText(warmUp) === 'picture')
            given.push(attribute.initializer?.getText(warmUp) ?? '');
      ts.forEachChild(node, visit);
    };
    visit(warmUp);
    expect(given).toEqual([`{${name}}`]);
  });
});

// The early structural canvas must be independent of the decoded image cycle.
it('mounts the early canvas outside the slot-gated copies', () => {
  const source = readFileSync(join(renderer, 'ui/panels/structure-warm-up.tsx'), 'utf8');
  expect(source).toContain('<EarlyStructuralCanvas />');
  expect(source.indexOf('<EarlyStructuralCanvas />')).toBeLessThan(
    source.indexOf('<div data-warm-structure-copy='),
  );
  const warm = readFileSync(join(renderer, 'render/warm-up/WarmUp.tsx'), 'utf8');
  expect(warm.indexOf('paintStructuralWarmUp(uiStructure.current, turn)')).toBeLessThan(
    warm.indexOf('await Promise.all(drawn.map'),
  );
});
