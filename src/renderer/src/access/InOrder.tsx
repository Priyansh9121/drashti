import { Loading } from '../ui/States';

/** Before Drashti opens, a check's findings in the library are mended (main/library/in-order.ts): what is waited for. */
export function InOrder() {
  return (
    <main className="grid h-full place-items-center bg-ink px-6 text-fg" data-testid="in-order">
      <Loading label="Putting your library in order. This takes up to half a minute." immediate />
    </main>
  );
}
