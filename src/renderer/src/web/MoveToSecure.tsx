import { cx } from '../ui/drawing/cx';

/*
 * alpha.28: Remote and Stage phones pair at Drashti's secure address (https://, its port after the plain one). A phone
 * paired before keeps working at the plain address for now (the move period), and says so here: never on this
 * computer's own address (127.0.0.1, localhost), where nothing goes over the network.
 */

export const MOVE_TO_SECURE = 'Move this phone to the secure address';
export const MOVE_TO_SECURE_HOW =
  'In Drashti, open Phones, pair this phone again, and follow First time on this phone.';

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/u;

/** Whether this page was opened at the plain address from another device (the move period's phones). */
export function onPlainAddress(
  where: { protocol: string; hostname: string } | null = typeof location === 'undefined' ? null : location,
): boolean {
  if (!where) return false;
  return where.protocol === 'http:' && !LOOPBACK.test(where.hostname.toLowerCase());
}

/** The move period's note: a line and how, with the trust guide (/secure) a tap away. */
export function MoveToSecure({ className, shown = true }: { className?: string; shown?: boolean }) {
  if (!onPlainAddress()) return null;
  return (
    <p
      role="note"
      data-testid="move-to-secure"
      data-shown={shown ? 'true' : 'false'}
      className={cx(
        'rounded-md border border-warning/60 bg-warning-bg px-3 py-2 text-base text-warning-fg transition-opacity [transition-duration:var(--dur-exit)] motion-reduce:transition-none',
        !shown && 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100',
        className,
      )}
    >
      <b>{MOVE_TO_SECURE}.</b> {MOVE_TO_SECURE_HOW}{' '}
      <a href="/secure" className="underline">
        How
      </a>
    </p>
  );
}
