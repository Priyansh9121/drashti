import { useEffect, useState } from 'react';

/**
 * This device's own time, read again every `everyMs`: for a countdown, "Updated just now" or the time on air in a window
 * or a page. Never for the show: what the screens draw goes by the engine's time (render/timer/useNow.ts).
 */
export function useDeviceNow(everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, everyMs);
    return () => {
      clearInterval(timer);
    };
  }, [everyMs]);
  return now;
}
