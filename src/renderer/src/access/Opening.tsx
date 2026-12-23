import type { OpeningWork } from '../../../shared/access';
import { Loader } from '../ui/icons';

/** What is done to the library before Drashti opens (main/library/in-order.ts), as this page's address says it. */
const DOING: Record<OpeningWork, readonly [what: string, more: string]> = {
  'in-order': ['Putting your library in order.', 'This takes up to half a minute.'],
  restore: [
    'Putting your backup back.',
    'This takes up to half a minute; with many videos in it, a few minutes. Leave Drashti open.',
  ],
};
export const openingWords = (search: string) =>
  Object.entries(DOING).find(([work]) => work === new URLSearchParams(search).get('doing'))?.[1];

export function Opening({ words: [what, more] }: { words: readonly [what: string, more: string] }) {
  return (
    <main className="grid h-full place-items-center bg-ink px-6" data-testid="opening">
      <div role="status" className="space-y-2 text-center text-balance">
        <p className="flex items-center justify-center gap-2 font-display font-medium text-fg">
          <Loader size={16} aria-hidden="true" className="shrink-0 animate-spin text-muted" />
          {what}
        </p>
        <p className="text-sm text-muted">{more}</p>
      </div>
    </main>
  );
}
