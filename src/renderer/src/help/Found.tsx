import type { ReactNode } from 'react';
import type { Passage } from '../../../shared/words/markdown';
import { cutText } from '../../../shared/words/text';
import { nearing31 } from '../ui/lists/in-sight';
import { Near31 } from '../ui/Near';

/** What a search found under one heading: where that is, in words, and its passages. */
export interface FoundPart {
  where: string;
  hits: readonly Passage[];
  onChoose: (passage: number) => void;
}

/** A passage's words, short enough for a result. */
export const snippet = (text: string) => (text.length > 220 ? `${cutText(text, 217).trimEnd()}…` : text);

const nearing = nearing31('[role="region"]', 800);
/** So many headings at a time: the first letter typed finds nearly all there is, a thousand passages of the manual. */
const AT_ONCE = 20;

/** What a search found in the manual or the guides: the first of it, and the rest as that comes near. */
export function Found({ parts, testId }: { parts: readonly FoundPart[]; testId: string }): ReactNode {
  return (
    <>
      {parts.slice(0, AT_ONCE).map(({ where, hits, onChoose }) => (
        <section key={where} aria-label={where}>
          <h3 className="mb-1 text-sm font-semibold text-muted">{where}</h3>
          <ul className="space-y-1">
            {hits.slice(0, 8).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  data-testid={testId}
                  onClick={() => {
                    onChoose(p.id);
                  }}
                  className="w-full rounded-md border border-line px-3 py-2 text-left text-sm hover:bg-panel-2"
                >
                  <span className="block text-xs text-muted">{where}</span>
                  {snippet(p.text)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {parts.length > AT_ONCE && (
        <Near31 nearing={nearing} className="block space-y-4">
          <Found parts={parts.slice(AT_ONCE)} testId={testId} />
        </Near31>
      )}
    </>
  );
}
