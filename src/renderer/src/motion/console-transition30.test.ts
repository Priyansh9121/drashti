import { expect, it, vi } from 'vitest';
import { retargetConsole30, stopConsoleAnimations30 } from './console-transition30';
function surface(output = false) {
  let observed = 'matrix(1, 0, 0, 1, 7, 0)';
  const calls: Keyframe[][] = [];
  const makeAnimation = () => ({
    cancel: vi.fn(() => {
      observed = 'none';
    }),
    addEventListener: vi.fn(),
  });
  const animations: ReturnType<typeof makeAnimation>[] = [];
  const node = {
    style: {},
    ownerDocument: {
      body: { matches: (selector: string) => (selector.includes('.output') ? output : !output) },
      defaultView: { getComputedStyle: () => ({ transform: observed, opacity: '.6' }) },
    },
    animate: (frames: Keyframe[]) => {
      calls.push(frames);
      const animation = makeAnimation();
      animations.push(animation);
      return animation;
    },
  };
  return {
    node: node as unknown as HTMLElement,
    calls,
    animations,
    observe: (value: string) => {
      observed = value;
    },
  };
}
it('retargets an interrupted face from its observed paint before cancellation and commits the final resting style', () => {
  const view = surface();
  retargetConsole30(view.node, { transform: 'translateX(18px)' }, { duration: 200 }, true);
  view.observe('matrix(1, 0, 0, 1, 11, 0)');
  retargetConsole30(view.node, { transform: 'translateX(0px)' }, { duration: 200 }, true);
  expect(view.calls[1]?.[0]?.['transform']).toBe('matrix(1, 0, 0, 1, 11, 0)');
  expect(view.animations[0]?.cancel).toHaveBeenCalledOnce();
  expect(view.node.style.transform).toBe('translateX(0px)');
  stopConsoleAnimations30();
});
it('uses no animation for Off, keyboard, Reduced eligibility or an output document', () => {
  for (const output of [true, false]) {
    const view = surface(output);
    retargetConsole30(view.node, { opacity: '1' }, { duration: 200 }, !output ? false : true);
    expect(view.calls).toHaveLength(0);
    expect(view.node.style.opacity).toBe(output ? undefined : '1');
  }
});
it('stops only registered private animations when keyboard input takes over', () => {
  const view = surface();
  retargetConsole30(view.node, { opacity: '1' }, { duration: 180 }, true);
  stopConsoleAnimations30();
  expect(view.animations[0]?.cancel).toHaveBeenCalledOnce();
});
