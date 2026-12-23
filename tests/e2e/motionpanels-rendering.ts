/** Wait for actual animation completion, including exit copies in their own shadow roots. */
export async function structuralAnimationsFinished(): Promise<void> {
  const light = (animation: Animation) =>
    Boolean((animation.effect as KeyframeEffect | null)?.target?.closest('[data-touch-layer]'));
  const pending = () => {
    const animations = document.getAnimations();
    for (const host of document.querySelectorAll('[data-leaving-host]'))
      animations.push(...(host.shadowRoot?.getAnimations() ?? []));
    return animations.filter(
      (animation) =>
        animation.playState !== 'finished' &&
        animation.playState !== 'idle' &&
        // The light over the bar, held where it is while something is live (light-pace31.ts): as `settled` in a11y.ts.
        !(animation.playState === 'paused' && light(animation)) &&
        animation.effect?.getComputedTiming().endTime !== Infinity,
    );
  };
  for (;;) {
    // Cancellation is also completion (hover, Off, reduced motion). Never finish or fast-forward an animation.
    // That light may still pass as this begins and be held while it is waited for (Black-out is the show too): its
    // `finished` would then not settle for five minutes, so it alone is looked at again each frame.
    await Promise.allSettled(
      pending()
        .filter((animation) => !light(animation))
        .map((animation) => animation.finished),
    );
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    // Completion callbacks may commit another animation or remove an inert exit/drag decoration this frame.
    if (
      pending().length === 0 &&
      document.querySelector('[data-structure-feedback], [data-leaving-host]') === null
    )
      return;
  }
}

interface StructuralPaintPage {
  evaluate(work: () => Promise<void>): Promise<void>;
  screenshot(options: { animations: 'allow'; caret: 'initial' }): Promise<unknown>;
}

/** A test-only pixel pattern changes after the last structural commit, outside every interactive/output element. */
export function prepareStructuralFrameMarker() {
  let marker = document.querySelector<HTMLElement>('[data-motionpanels-frame-marker]');
  if (!marker) {
    marker = document.createElement('div');
    marker.setAttribute('data-motionpanels-frame-marker', '');
    marker.setAttribute('aria-hidden', 'true');
    marker.inert = true;
    Object.assign(marker.style, {
      position: 'fixed',
      left: '32px',
      top: '32px',
      width: '12px',
      height: '12px',
      zIndex: '2147483647',
      pointerEvents: 'none',
      contain: 'strict',
      willChange: 'transform',
    });
    for (let index = 0; index < 16; index++) {
      const pixel = document.createElement('span');
      Object.assign(pixel.style, {
        position: 'absolute',
        left: String((index % 4) * 3) + 'px',
        top: String(Math.floor(index / 4) * 3) + 'px',
        width: '3px',
        height: '3px',
      });
      marker.append(pixel);
    }
    document.body.append(marker);
  }
  const light = marker.dataset['light'] !== 'true';
  marker.dataset['light'] = String(light);
  Array.from(marker.children).forEach((pixel, index) => {
    const white = ((Math.floor(index / 4) + (index % 4)) % 2 === 0) === light;
    (pixel as HTMLElement).style.backgroundColor = white ? '#fff' : '#000';
  });
  return {
    light,
    width: innerWidth,
    height: innerHeight,
    points: Array.from(
      { length: 16 },
      (_, index) => [33.5 + (index % 4) * 3, 33.5 + Math.floor(index / 4) * 3] as const,
    ),
  };
}

/** Black and white survive colour-profile conversion; an old pattern or transparent/mixed pixel is not ready. */
export function structuralFrameMatches(pixels: readonly (readonly number[])[], light: boolean): boolean {
  return (
    pixels.length === 16 &&
    pixels.every((pixel, index) => {
      const white = ((Math.floor(index / 4) + (index % 4)) % 2 === 0) === light;
      return (
        pixel.length === 4 &&
        pixel.every(Number.isFinite) &&
        (pixel[3] ?? 0) >= 240 &&
        pixel.slice(0, 3).every((channel) => (white ? channel >= 240 : channel <= 15))
      );
    })
  );
}

/** A capture returns false if its completed readback still contains the preceding frame. */
export async function waitForStructuralPaint(
  page: StructuralPaintPage,
  capture = () => page.screenshot({ animations: 'allow', caret: 'initial' }),
): Promise<void> {
  for (;;) {
    await page.evaluate(structuralAnimationsFinished);
    // Keep the trace active until the caller observes its current marker, even if a stale copy completed first.
    if ((await capture()) !== false) return;
  }
}
