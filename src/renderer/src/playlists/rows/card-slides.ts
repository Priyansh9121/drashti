import { create } from 'zustand';
import type { RenderSlide } from '../../../../shared/slides/model';
import { keepSame } from '../../library/undo/keep-same';

/*
 * The cards' pictures (Session 26b): each presentation's first slide, for the open playlist's cards. Each is asked for
 * once, and again when a library change names it, or names none (F5, alpha.27; since F1 an import's write names what it
 * wrote). The picture shown stays until its answer comes, and one that comes back the same stays the very same, so its
 * card draws nothing again. Only the open playlist's cards are kept.
 */
export const useCardSlides = create<{ slides: Record<string, RenderSlide | null> }>(() => ({ slides: {} }));
/** The cards shown: the open playlist's presentations. */
let wanted = new Set<string>();
/** Asked for and not answered yet: never asked twice at once (an answer after a change's write is the new one). */
const asking = new Set<string>();
let watching = false;

function take(found: Record<string, RenderSlide | null>): void {
  const { slides } = useCardSlides.getState();
  let next: Record<string, RenderSlide | null> | null = null;
  for (const [id, slide] of Object.entries(found)) {
    // A card no longer shown: its answer is not kept.
    if (!wanted.has(id)) continue;
    const had = slides[id];
    const kept = had && slide ? keepSame(had, slide) : slide;
    if (Object.hasOwn(slides, id) && kept === had) continue;
    next ??= { ...slides };
    next[id] = kept;
  }
  if (next) useCardSlides.setState({ slides: next });
}

function ask(ids: string[]): void {
  if (ids.length === 0) return;
  for (const id of ids) asking.add(id);
  const done = () => {
    for (const id of ids) asking.delete(id);
  };
  void window.drashti.playlists.firstSlides(ids).then((found) => {
    done();
    take(found);
  }, done);
}

/** The open playlist's cards: their pictures read, those of a playlist no longer open let go. */
export function wantSlides(ids: readonly string[]): void {
  if (!watching) {
    watching = true;
    window.drashti.library.onChanged((what, named) => {
      if (what !== 'presentations') return;
      ask([...wanted].filter((id) => !asking.has(id) && (named === undefined || named.includes(id))));
    });
  }
  wanted = new Set(ids);
  const { slides } = useCardSlides.getState();
  if (Object.keys(slides).some((id) => !wanted.has(id)))
    useCardSlides.setState({
      slides: Object.fromEntries(Object.entries(slides).filter(([id]) => wanted.has(id))),
    });
  ask([...wanted].filter((id) => !Object.hasOwn(slides, id) && !asking.has(id)));
}
