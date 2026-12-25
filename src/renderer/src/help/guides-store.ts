import { create } from 'zustand';
import { type GuideId, type GuideRead, indexGuide, type IndexedGuide } from '../../../shared/help/guides';
import { parseMarkdown, passagesOf } from '../../../shared/words/markdown';
import type { OperatorMode } from '../../../shared/controls/mode';
import { useMode } from '../operator/top-bar/mode-store';

/*
 * The Guides window (Sessions 31–36): Help › Guides…, in either mode. Open or not, the guide shown, the
 * passage to bring into view and mark (from a search or an answer), and what is searched.
 */

interface GuidesState {
  open: boolean;
  guide: GuideId;
  /** The passage to show and mark, or null. */
  passage: number | null;
  query: string;
  /** The guides that `mode` may read, once asked for. */
  list: { mode: OperatorMode | null; guides: { id: GuideId; tab: string }[] } | null;
  /** Each guide's words, once read: they open with them at once from then on. */
  texts: Partial<Record<GuideId, GuideRead>>;
}

export const useGuides = create<GuidesState>(() => ({
  open: false,
  guide: 'operator',
  passage: null,
  query: '',
  list: null,
  texts: {},
}));

/** The guides this mode may read, and the words of those not read yet (what came with this Drashti never changes). */
export async function readGuides(): Promise<void> {
  const { mode } = useMode.getState();
  const guides = await window.drashti.guides.list();
  const { texts } = useGuides.getState();
  const read = await Promise.all(
    guides
      .filter((g) => !texts[g.id]?.ok)
      .map(async (g) => [g.id, await window.drashti.guides.read(g.id)] as const),
  );
  useGuides.setState((s) => ({ list: { mode, guides }, texts: { ...s.texts, ...Object.fromEntries(read) } }));
}

const indexes: Partial<Record<GuideId, IndexedGuide>> = {};
/** A guide's words for the search, gone through once. */
export const guideIndex = (id: GuideId, text: string): IndexedGuide =>
  (indexes[id] ??= indexGuide(id, passagesOf(parseMarkdown(text))));

/** Open the guides, as they were, or at a guide's passage. */
export function showGuides(at?: { guide: GuideId; passage: number | null }): void {
  useGuides.setState((s) =>
    at ? { open: true, guide: at.guide, passage: at.passage, query: '' } : { ...s, open: true },
  );
}

export function closeGuides(): void {
  useGuides.setState({ open: false });
}
