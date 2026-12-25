import { usePractice } from '../../practice/practice-store';
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LivePreview } from './LivePreview';
import { LiveZoomControls } from './LiveZoom';

const LiveHost = createContext<HTMLDivElement | null>(null);

/**
 * One React owner and one DOM container for LIVE, independent of the operator mode. The live zoom's buttons are at the
 * end of the LIVE word's line in both modes (alpha.31), right over the picture they zoom. That line is always there, so
 * a picture or a sound coming or going moves nothing, and they take no room: on Pro Mode's Up next line they cut what
 * comes next short ("Nothing n…"), and in Simple Mode, under the time bars, they kept a bar's room open with no bar in
 * it, 76 px, while the tools at the column's foot were cut.
 */
export function PersistentLive({ children }: { children: ReactNode }) {
  const practising = usePractice((state) => state.on);
  const [host] = useState(() => {
    const element = document.createElement('div');
    element.style.display = 'contents';
    return element;
  });
  return (
    <LiveHost.Provider value={host}>
      {children}
      {!practising && createPortal(<LivePreview oops={<LiveZoomControls className="ml-auto" />} />, host)}
    </LiveHost.Provider>
  );
}

/** Move the existing container during layout, before the browser paints the new mode. */
export function LivePreviewSlot() {
  const host = useContext(LiveHost);
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = slot.current;
    if (!host || !target) return;
    target.appendChild(host);
    return () => {
      if (host.parentNode === target) target.removeChild(host);
    };
  }, [host]);
  return host ? <div ref={slot} style={{ display: 'contents' }} /> : <LivePreview />;
}
