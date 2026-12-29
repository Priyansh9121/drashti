/*
 * Reads a window asks for many at once (alpha.33): a playlist of 1,500 presentations asks for every one's slides as it
 * opens. The first of a turn is read at once, the others one a turn, and what else has come meanwhile is heard between
 * two: read as they came, they were all before a press of Next made after them.
 */
export function oneATurn(): <T>(read: () => T) => T | Promise<T> {
  const waiting: (() => void)[] = [];
  let read = false;
  const next = () => {
    const go = waiting.shift();
    read = go !== undefined;
    if (!go) return;
    setImmediate(next);
    go();
  };
  return (one) => {
    if (!read) {
      read = true;
      setImmediate(next);
      return one();
    }
    return new Promise((resolve, reject) => {
      waiting.push(() => {
        try {
          resolve(one());
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    });
  };
}
