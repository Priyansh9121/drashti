/** The approved non-show switch reuses its existing aria-hidden knob; no icon or layer is added. */
export function ownToggleKnob(knob: HTMLSpanElement) {
  const transform = knob.style.transform;
  const origin = knob.style.transformOrigin;
  const previous = knob.getAttribute('data-operator-motion-paint');
  knob.dataset['operatorMotionPaint'] = 'knob';
  let released = false;
  return {
    node: knob,
    remove: () => {
      if (released) return;
      released = true;
      knob.style.transform = transform;
      knob.style.transformOrigin = origin;
      if (previous === null) knob.removeAttribute('data-operator-motion-paint');
      else knob.setAttribute('data-operator-motion-paint', previous);
    },
  };
}

/** Native CSS already committed the new state. Offset only the paint back to its observed prior position. */
export const toggleKnobFrames = (fromLeft: number, finalLeft: number): readonly string[] => [
  `translateX(${String(fromLeft - finalLeft)}px)`,
  'translateX(0px)',
];
