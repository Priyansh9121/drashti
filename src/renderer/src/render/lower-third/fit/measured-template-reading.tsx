import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TemplateReadingPlaneProps29 } from '../template/template-reading-plane';
import { TemplateReadingPlane29 } from '../template/template-reading-plane';
import type { TemplateScene29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import { templateReadingLayout29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-reading';
import { nativeTemplateFitBox29 } from '../template/template-native-fit';
import { queueFit } from '../../letters/shrink-to-fit';
import { useFontArrivals } from '../../letters/font-arrivals';

export type MeasuredTemplateReadingProps29 = Omit<TemplateReadingPlaneProps29, 'layout'> & {
  scene: TemplateScene29;
  lines: readonly string[];
};
const allFaces = () => true;
/** Geometry/font commits measure native HTML; animation frames never refit or read layout. */
export function MeasuredTemplateReading29({ scene, lines, ...props }: MeasuredTemplateReadingProps29) {
  const root = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<ReadonlyMap<string, number>>(new Map());
  const fonts = useFontArrivals(allFaces);
  const baseline = useMemo(() => templateReadingLayout29(scene, lines), [scene, lines]);
  const lookKey = JSON.stringify(props.look);
  const hasLogo = Boolean(props.userLogo);
  const layout = useMemo(() => templateReadingLayout29(scene, lines, measured), [scene, lines, measured]);
  useLayoutEffect(() => {
    const host = root.current;
    const sy = props.canvas.height / props.reference.height;
    if (!host || !Number.isFinite(sy) || sy <= 0) return;
    const values = new Map<string, number>();
    let alive = true,
      scheduled = false;
    const cancel: (() => void)[] = [];
    const nodes = [...host.querySelectorAll<HTMLElement>('[data-lt29-role="words"]')];
    for (const element of nodes) {
      const id = element.dataset['lt29Target'];
      if (!id) continue;
      const word = baseline?.words.find((item) => item.source.id === id);
      if (!word) continue;
      const size = (props.look.size / props.originalLook.size) * sy;
      const box = nativeTemplateFitBox29(
        {
          id,
          sourceHeightScale: sy,
          sourceFontSize: word.source.fontSize * size,
          sourceLineHeight: word.source.lineHeight * size,
          heightLimit: Math.max(element.clientHeight, props.canvas.height / Math.max(1, nodes.length)),
          style: element.style,
          width: () => element.clientWidth,
          scrollWidth: () => element.scrollWidth,
          scrollHeight: () => element.scrollHeight,
          connected: () => alive && element.isConnected,
        },
        (wordId, height) => {
          values.set(wordId, height);
          if (scheduled) return;
          scheduled = true;
          queueMicrotask(() => {
            scheduled = false;
            if (!alive) return;
            setMeasured((before) =>
              before.size === values.size && [...values].every(([key, value]) => before.get(key) === value)
                ? before
                : new Map(values),
            );
          });
        },
      );
      if (box) cancel.push(queueFit(box));
    }
    return () => {
      alive = false;
      for (const stop of cancel) stop();
    };
    // Native content and actual canvas/font changes alone invalidate fitting, never source paint time.
  }, [
    baseline,
    hasLogo,
    lookKey,
    props.look.size,
    props.originalLook.size,
    props.canvas.width,
    props.canvas.height,
    props.reference.height,
    fonts,
  ]);
  return layout ? (
    <div
      ref={root}
      data-lt-native-reading=""
      data-lt-overset={layout.overset || undefined}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <TemplateReadingPlane29 {...props} layout={layout} />
    </div>
  ) : null;
}
