import { useLayoutEffect, useRef, useState } from 'react';
import { cutText } from '../../../../shared/words/text';
/** A measured name leaves no unused ellipsis box before the comma; saved/accessible words stay whole. */
export function fitNextName30(label: string, room: number, measure: (text: string) => number): string {
  const name = label.trimEnd();
  if (room <= 0) return '';
  if (measure(name) <= room) return name;
  if (measure('…') > room) return '';
  let lo = 0,
    hi = name.length,
    best = '…';
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2),
      candidate = cutText(name, mid).trimEnd() + '…';
    if (measure(candidate) <= room) {
      best = candidate;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}
export function NextCaptionName30({ label, ordinal }: { label: string; ordinal: string }) {
  const root = useRef<HTMLSpanElement>(null),
    [shown, setShown] = useState(label.trimEnd());
  useLayoutEffect(() => {
    const node = root.current,
      doc = node?.ownerDocument,
      view = doc?.defaultView;
    if (!node || !doc || !view) return;
    const pen = doc.createElement('canvas').getContext('2d');
    if (!pen) return;
    let alive = true;
    const fit = () => {
      if (!alive) return;
      const style = view.getComputedStyle(node);
      pen.font = style.font || `${style.fontSize} ${style.fontFamily}`;
      const number = node.querySelector<HTMLElement>('[data-next-ordinal30]');
      setShown(
        fitNextName30(
          label,
          node.clientWidth - (number?.getBoundingClientRect().width ?? 0) - 0.5,
          (text) => pen.measureText(text).width,
        ),
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    doc.fonts.addEventListener('loadingdone', fit);
    void doc.fonts.ready.then(fit);
    return () => {
      alive = false;
      observer.disconnect();
      doc.fonts.removeEventListener('loadingdone', fit);
    };
  }, [label, ordinal]);
  return (
    <span ref={root} className="flex min-w-0">
      <span className="min-w-0 truncate" data-next-name30="">
        {shown}
      </span>
      <span className="shrink-0" data-next-ordinal30="">
        {ordinal}
      </span>
    </span>
  );
}
