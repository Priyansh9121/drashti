import { describe, expect, it } from 'vitest';
import {
  createOperatorPaint,
  operatorPaintStyle,
  operatorShowPress,
  operatorTargetSafe,
  operatorTargetVisible,
} from './operator-paint';

function scene() {
  class Node {
    style: Record<string, string> = { position: '', isolation: '' };
    dataset: Record<string, string> = {};
    attributes = new Map<string, string>();
    children: Node[] = [];
    parentElement: Node | null = null;
    isConnected = true;
    hidden = false;
    inert = false;
    blocked = false;
    carriesShow = false;
    disabled = false;
    clip = false;
    textContent = 'Library · સભા';
    clientLeft = 0;
    clientTop = 0;
    clientWidth = 80;
    clientHeight = 28;
    rect = { left: 20, top: 20, right: 100, bottom: 48, width: 80, height: 28 };
    ownerDocument = doc;
    append(child: Node) {
      this.children.push(child);
      child.parentElement = this;
    }
    remove() {
      if (this.parentElement)
        this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
      this.isConnected = false;
    }
    getAttribute(name: string) {
      return this.attributes.get(name) ?? null;
    }
    setAttribute(name: string, value: string) {
      this.attributes.set(name, value);
    }
    getBoundingClientRect() {
      return this.rect;
    }
    closest(selector: string) {
      return selector.includes('hidden') ? null : this.blocked ? this : null;
    }
    querySelector() {
      return this.carriesShow ? this : null;
    }
    matches() {
      return this.disabled;
    }
  }
  const doc = {
    hidden: false,
    createElement: () => new Node(),
    defaultView: {
      innerWidth: 1024,
      innerHeight: 645,
      document: { hidden: false },
      getComputedStyle: (node: Node) => ({
        position: node.style['position'] === '' ? 'static' : node.style['position'],
        isolation: node.style['isolation'] === '' ? 'auto' : node.style['isolation'],
        borderRadius: '4px',
        borderColor: 'rgb(30, 30, 30)',
        backgroundColor: 'rgb(50, 50, 50)',
        color: 'rgb(255, 255, 255)',
        font: '12px/16px sans-serif',
        visibility: 'visible',
        display: 'block',
        opacity: '1',
        overflowX: node.clip ? 'hidden' : 'visible',
        overflowY: node.clip ? 'hidden' : 'visible',
      }),
    },
  };
  const host = new Node();
  const element = (node: Node) => node as unknown as HTMLElement;
  return { host, doc, Node, element };
}

describe('operator paint preserves the existing control geometry, words and source ownership', () => {
  it('draws LIVE as a transparent outline ring, retaining its original solid dot', () => {
    const s = scene();
    const before = { words: s.host.textContent, rect: s.host.rect };
    const ring = createOperatorPaint(s.element(s.host), 'ring');
    expect(ring.node.style.backgroundColor).toBe('transparent');
    expect(ring.node.style.border).toBe('1px solid rgb(50, 50, 50)');
    expect(ring.node.style.borderRadius).toBe('50%');
    expect(s.host.textContent).toBe(before.words);
    expect(s.host.rect).toEqual(before.rect);
    expect(ring.node.getAttribute('aria-hidden')).toBe('true');
    ring.remove();
    expect(s.host.children).toEqual([]);
  });

  it('shares the temporary host style until the final owned face releases it', () => {
    const s = scene();
    const a = createOperatorPaint(s.element(s.host), 'face');
    const b = createOperatorPaint(s.element(s.host), 'light');
    expect(s.host.style['position']).toBe('relative');
    a.remove();
    expect(s.host.style['position']).toBe('relative');
    b.remove();
    expect(s.host.style).toMatchObject({ position: '', isolation: '' });
  });

  it('does not overwrite a newer native positioning change when its decoration finishes', () => {
    const s = scene();
    const paint = createOperatorPaint(s.element(s.host), 'face');
    s.host.style['position'] = 'absolute';
    s.host.style['isolation'] = 'auto';
    paint.remove();
    expect(s.host.style).toMatchObject({ position: 'absolute', isolation: 'auto' });
  });

  it('clips digit paint in its own inert box while the canonical English/Gujarati label stays exact', () => {
    const s = scene();
    const paint = createOperatorPaint(s.element(s.host), 'digit');
    const frame = s.host.children[0];
    if (!frame) throw new Error('Expected the digit clip frame');
    expect(frame.style['overflow']).toBe('hidden');
    expect(frame.inert).toBe(true);
    expect(s.host.textContent).toBe('Library · સભા');
    expect(paint.node.style.fontVariantNumeric).toBe('tabular-nums');
    paint.remove();
    expect(s.host.children).toEqual([]);
  });

  it('vetoes show ancestors/targets/children and disabled/chosen controls', () => {
    const s = scene();
    s.host.blocked = true;
    expect(operatorTargetSafe(s.element(s.host))).toBe(false);
    s.host.blocked = false;
    s.host.carriesShow = true;
    expect(operatorTargetSafe(s.element(s.host))).toBe(false);
    // Surface continuity uses a separate empty sibling; its body/Now/Next never transforms.
    expect(operatorTargetSafe(s.element(s.host), true)).toBe(true);
    s.host.carriesShow = false;
    s.host.disabled = true;
    expect(operatorTargetSafe(s.element(s.host))).toBe(false);
  });

  it('rejects a row clipped by either axis of its real scroller, not just the viewport', () => {
    const s = scene();
    const clip = new s.Node();
    clip.clip = true;
    clip.clientWidth = 10;
    clip.clientHeight = 10;
    clip.rect = { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 };
    clip.append(s.host);
    expect(operatorTargetVisible(s.element(s.host))).toBe(false);
    clip.rect = { left: 20, top: 20, right: 100, bottom: 48, width: 80, height: 28 };
    clip.clientWidth = 80;
    clip.clientHeight = 28;
    expect(operatorTargetVisible(s.element(s.host))).toBe(true);
    s.doc.defaultView.document.hidden = true;
    expect(operatorTargetVisible(s.element(s.host))).toBe(false);
  });

  it('reads a box only for the target and its clipping ancestors, as it runs every frame (sc-panim)', () => {
    const s = scene();
    const clip = new s.Node();
    clip.clip = true;
    clip.rect = { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 };
    clip.clientWidth = 200;
    clip.clientHeight = 200;
    const plain = new s.Node();
    clip.append(plain);
    plain.append(s.host);
    const read = new Map<unknown, number>();
    for (const node of [clip, plain, s.host]) {
      const box = node.getBoundingClientRect.bind(node);
      node.getBoundingClientRect = () => {
        read.set(node, (read.get(node) ?? 0) + 1);
        return box();
      };
    }
    expect(operatorTargetVisible(s.element(s.host))).toBe(true);
    expect([read.get(s.host), read.get(plain), read.get(clip)]).toEqual([1, undefined, 1]);
    clip.rect = { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 };
    clip.clientWidth = 10;
    clip.clientHeight = 10;
    expect(operatorTargetVisible(s.element(s.host))).toBe(false);
  });

  it('makes a paint from its host style read ahead without reading the style again (sc-panim round 5, A226)', () => {
    const s = scene();
    const view = s.doc.defaultView;
    const read = view.getComputedStyle;
    const ahead = operatorPaintStyle(s.element(s.host));
    let reads = 0;
    view.getComputedStyle = (node) => {
      reads++;
      return read(node);
    };
    const face = createOperatorPaint(s.element(s.host), 'face', {
      ...ahead,
      backgroundColor: 'rgb(1, 2, 3)',
    });
    const light = createOperatorPaint(s.element(s.host), 'light', ahead);
    expect(reads).toBe(0);
    expect(face.node.style.backgroundColor).toBe('rgb(1, 2, 3)');
    expect(light.node.style.backgroundColor).toBe('rgb(30, 30, 30)');
    expect(s.host.style['position']).toBe('relative');
    face.remove();
    light.remove();
    expect(s.host.style).toMatchObject({ position: '', isolation: '' });
  });

  it('reads a host held relative by an earlier paint as its own static, as that paint may go first (A226)', () => {
    const s = scene();
    const earlier = createOperatorPaint(s.element(s.host), 'face');
    const ahead = operatorPaintStyle(s.element(s.host));
    expect(ahead.position).toBe('static');
    earlier.remove();
    expect(s.host.style['position']).toBe('');
    const next = createOperatorPaint(s.element(s.host), 'face', ahead);
    expect(s.host.style['position']).toBe('relative');
    next.remove();
    expect(s.host.style).toMatchObject({ position: '', isolation: '' });
  });

  it('draws no edge round a surface that shows none, whatever its border colour says (alpha.31)', () => {
    const s = scene();
    const view = s.doc.defaultView;
    const read = view.getComputedStyle;
    const edged = (borderTopWidth: string, surface: boolean) => {
      view.getComputedStyle = (node) => ({ ...read(node), borderTopWidth });
      const paint = createOperatorPaint(
        s.element(s.host),
        'face',
        operatorPaintStyle(s.element(s.host), surface),
      );
      paint.remove();
      return paint.node.style.border;
    };
    expect(edged('0px', true)).toBe('1px solid transparent');
    expect(edged('1px', true)).toBe('1px solid rgb(30, 30, 30)');
    // A button's own face is as it was.
    expect(edged('0px', false)).toBe('1px solid rgb(30, 30, 30)');
  });

  it('keeps a host’s own position when it is read ahead (A226)', () => {
    const s = scene();
    s.host.style['position'] = 'absolute';
    const ahead = operatorPaintStyle(s.element(s.host));
    expect(ahead.position).toBe('absolute');
    const paint = createOperatorPaint(s.element(s.host), 'face', ahead);
    expect(s.host.style['position']).toBe('absolute');
    paint.remove();
    expect(s.host.style['position']).toBe('absolute');
  });
});

/*
 * A press on a show control quiets operator motion for a moment (operator-bindings.ts pointerDown); one on a disabled
 * control presses nothing and quiets nothing, on its words or on its icon (sc-maxgpu's review, finding 3: a press on a
 * disabled control's icon now reaches its button, as source() walks an svg up to it).
 */
describe('a press on a show control', () => {
  const element = (is: string[], parent: { closest(selector: string): unknown } | null = null) => ({
    closest(selector: string): unknown {
      const parts = selector.split(',').map((part) => part.trim());
      return parts.some((part) => is.includes(part)) ? this : (parent?.closest(selector) ?? null);
    },
  });

  it('is a show press on its words or its icon, and none on a disabled one, words and icon alike', () => {
    const next = element(['button', '[data-show-control]']);
    const off = element(['button', '[data-show-control]', ':disabled']);
    const picture = element(['[data-a11y-picture]']);
    // An icon pressed is its button (source() walks an svg, a g, a use or a path up to it); words are a span in it.
    expect(operatorShowPress(next)).toBe('show');
    expect(operatorShowPress(element(['span'], next))).toBe('show');
    expect(operatorShowPress(picture)).toBe('show');
    expect(operatorShowPress(off)).toBe('disabled');
    expect(operatorShowPress(element(['span'], off))).toBe('disabled');
    expect(operatorShowPress(element(['div']))).toBeNull();
    // A colour's picture on its card in Appearance is not the show's: the bar sweeps once as it is chosen (alpha.31).
    const card = element(['button', '[role="radio"]']);
    expect(operatorShowPress(element(['[data-a11y-picture]'], card))).toBeNull();
    expect(operatorShowPress(element(['[data-show-control]'], card))).toBe('show');
  });
});
