import { CONSOLE_MOTION30, CONSOLE_OUT30, CONSOLE_SPRING30 } from './console-motion30';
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
        easing: kind === 'search' ? CONSOLE_OUT30 : CONSOLE_SPRING30,
        fill: 'none',
      }
    : null;
}
export function toggleFrames30(delta: number, startX = 1, startY = 1): Keyframe[] {
  return [
    { offset: 0, transform: `translateX(${delta}px) scale(${startX}, ${startY})` },
    { offset: 0.4, transform: `translateX(${delta * 0.6}px) scale(${4 / 3}, 0.875)` },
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
export const menuFrames30 = (open: boolean): Keyframe[] =>
  open
    ? [
        { transform: 'scale(.86)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ]
    : [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(.86)', opacity: 0 },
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
const exiting = new WeakMap<Document, HTMLElement>();
/** An inert background-only exit, never another menu or a second set of focusable controls. */
export function leaveChoiceMenu30(node: HTMLElement, origin: string) {
  const doc = node.ownerDocument,
    win = doc.defaultView;
  if (!win || doc.documentElement.dataset['consoleMotion30'] !== 'on') return;
  exiting.get(doc)?.remove();
  const box = node.getBoundingClientRect(),
    style = win.getComputedStyle(node),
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
  exiting.set(doc, paint);
  const animation = paint.animate(menuFrames30(false), {
    duration: CONSOLE_MOTION30.swap,
    easing: CONSOLE_OUT30,
  });
  const remove = () => {
    paint.remove();
    if (exiting.get(doc) === paint) exiting.delete(doc);
  };
  animation.onfinish = remove;
  animation.oncancel = remove;
}

export const toggleSquashFrames30 = (startX = 1, startY = 1): Keyframe[] =>
  toggleFrames30(0, startX, startY).map((frame) => ({
    ...frame,
    transform: String(frame.transform).replace(/^translateX\([^)]*\) /u, ''),
  }));
