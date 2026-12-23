import type { OpeningWork } from '../../../shared/access';
import { Loading } from '../ui/States';

/** What is done to the library before Drashti opens (main/library/in-order.ts), as this page's address says it. */
const DOING: Record<OpeningWork, string> = {
  'in-order': 'Putting your library in order. This takes up to half a minute.',
  restore:
    'Putting your backup back. This takes up to half a minute; with many videos in it, a few minutes. Leave Drashti open.',
};
export const openingWords = (search: string): string | undefined =>
  Object.entries(DOING).find(([work]) => work === new URLSearchParams(search).get('doing'))?.[1];

export function Opening({ words }: { words: string }) {
  return (
    <main className="grid h-full place-items-center bg-ink px-6 text-fg" data-testid="opening">
      <Loading label={words} immediate />
    </main>
  );
}
