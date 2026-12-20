import { usePractice } from '../practice/practice-store';
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LivePreview } from './LivePreview';

const LiveHost = createContext<HTMLDivElement | null>(null);

/** One React owner and one DOM container for LIVE, independent of the operator mode. */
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
      {!practising && createPortal(<LivePreview />, host)}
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
