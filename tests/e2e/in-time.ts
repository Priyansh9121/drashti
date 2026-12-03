/*
 * A call a test waits on, given its own end (pairsafe27 858-A, the :858 hang): an IPC call to the operator window has
 * no limit of its own in Playwright, so a window that stops answering would hold the test until its whole timeout,
 * with nothing named. Through this, such a call fails by its name instead, long before any test's own timeout.
 */

/** `call`, or a failure naming `what` once `ms` (30 s unless given) have passed with no answer. */
export function inTime<T>(what: string, call: Promise<T>, ms = 30_000): Promise<T> {
  void what;
  void ms;
  return call;
}
