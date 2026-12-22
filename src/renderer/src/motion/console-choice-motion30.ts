import { trackConsoleAnimation30 } from './console-transition30';
import { CONSOLE_MOTION30, CONSOLE_OUT30, CONSOLE_GLIDE30 } from './console-motion30';
export interface ChoiceRect30 {
  left: number;
  top: number;
  width: number;
  height?: number;
}
export function choicePlan30(
  kind: 'toggle' | 'pill' | 'menu' | 'search',
  eligible: boolean,
): KeyframeAnimationOptions | null {
  return eligible
    ? {
        duration: CONSOLE_MOTION30.move,
        easing: kind === 'search' || kind === 'menu' ? CONSOLE_OUT30 : CONSOLE_GLIDE30,
        fill: 'none',
      }
    : null;
}
export function toggleFrames30(delta: number, startX = 1, startY = 1): Keyframe[] {
  return [
    { offset: 0, easing: CONSOLE_OUT30, transform: `translateX(${delta}px) scale(${startX}, ${startY})` },
    { offset: 0.4, easing: CONSOLE_OUT30, transform: `translateX(${delta * 0.6}px) scale(${4 / 3}, 0.875)` },
    { offset: 1, transform: 'translateX(0px) scale(1, 1)' },
  ];
}
export function pillFrames30(from: ChoiceRect30, to: ChoiceRect30): Keyframe[] {
  return [
    {
      transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})`,
    },
    { transform: 'translate(0px, 0px) scaleX(1)' },
  ];
}
/**
 * The Pro / Simple knob (alpha.31): across its groove, never out of it (the two modes' top bars are not one height),
 * longer and a little flatter in the middle of the way.
 */
export function knobFrames31(from: ChoiceRect30, to: ChoiceRect30): Keyframe[] {
  const way = (from.left - to.left) / 2;
  const width = Math.max(from.width, to.width) * 1.12;
  const middle = (from.width - to.width) / 4 + way + to.width / 2;
  const [start = {}, end = {}] = pillFrames30({ ...from, top: to.top }, to);
  return [
    { ...start, offset: 0 },
    {
      offset: 0.5,
      transform: `translate(${middle - width / 2}px, 0px) scaleX(${width / to.width}) scaleY(0.92)`,
    },
    { ...end, offset: 1 },
  ];
}
export const menuFrames30 = (open: boolean): Keyframe[] =>
  open
    ? [
        { transform: 'scale(.94)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ]
    : [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(.94)', opacity: 0 },
      ];
export const menuOrigin30 = (
  trigger: { left: number; top: number; width: number; height: number },
  menu: { left: number; top: number },
) => `${trigger.left + trigger.width / 2 - menu.left}px ${trigger.top + trigger.height / 2 - menu.top}px`;
export const searchFrames30 = (open: boolean, share = 0.176): Keyframe[] =>
  open
    ? [
        { transform: `scaleX(${share})`, opacity: 0 },
        { transform: 'scaleX(1)', opacity: 1 },
      ]
    : [
        { transform: 'scaleX(1)', opacity: 1 },
        { transform: `scaleX(${share})`, opacity: 0 },
      ];
const exiting = new WeakMap<Document, Animation>();
/** An inert background-only exit, never another menu or a second set of focusable controls. */
export function leaveChoiceMenu30(node: HTMLElement, origin: string) {
  const doc = node.ownerDocument,
    win = doc.defaultView;
  if (
    !win ||
    doc.documentElement.dataset['consoleMotion30'] !== 'on' ||
    doc.documentElement.dataset['consolePointer30'] !== 'yes'
  )
    return;
  exiting.get(doc)?.cancel();
  const surface = node.querySelector<HTMLElement>('[data-console-choice-surface30]');
  const box = node.getBoundingClientRect(),
    style = win.getComputedStyle(surface && surface.style.display !== 'none' ? surface : node),
    paint = doc.createElement('span');
  paint.setAttribute('aria-hidden', 'true');
  paint.inert = true;
  paint.dataset['consoleChoiceExit'] = '';
  Object.assign(paint.style, {
    position: 'fixed',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    background: style.backgroundColor,
    border: style.border,
    borderRadius: style.borderRadius,
    boxShadow: style.boxShadow,
    transformOrigin: origin,
    pointerEvents: 'none',
    zIndex: '50',
  });
  doc.body.append(paint);
  const frames = menuFrames30(false);
  frames[0] = { transform: style.transform, opacity: style.opacity };
  const animation = paint.animate(
    frames.map((frame) => ({ transform: frame['transform'] })),
    { duration: CONSOLE_MOTION30.menuExit, easing: CONSOLE_OUT30 },
  );
  const fade = paint.animate(
    frames.map((frame) => ({ opacity: frame['opacity'] })),
    { duration: CONSOLE_MOTION30.move / 2, easing: CONSOLE_OUT30, fill: 'forwards' },
  );
  trackConsoleAnimation30(animation);
  trackConsoleAnimation30(fade);
  exiting.set(doc, animation);
  const cancel = () => {
    if (
      doc.hidden ||
      doc.documentElement.dataset['consoleMotion30'] !== 'on' ||
      doc.documentElement.dataset['consolePointer30'] !== 'yes'
    )
      animation.cancel();
  };
  const observer = new MutationObserver(cancel);
  observer.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-console-motion30', 'data-console-pointer30'],
  });
  doc.addEventListener('visibilitychange', cancel);
  const remove = () => {
    observer.disconnect();
    doc.removeEventListener('visibilitychange', cancel);
    fade.cancel();
    paint.remove();
    if (exiting.get(doc) === animation) exiting.delete(doc);
  };
  animation.onfinish = remove;
  animation.oncancel = remove;
}

export const toggleSquashFrames30 = (startX = 1, startY = 1): Keyframe[] =>
  toggleFrames30(0, startX, startY).map((frame) => ({
    ...frame,
    transform: String(frame['transform']).replace(/^translateX\([^)]*\) /u, ''),
  }));
