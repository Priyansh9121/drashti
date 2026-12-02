import { create } from 'zustand';
import type { RenderSlide } from '../../../shared/model';

/** First slides of the playlist's presentations, for their cards: asked for once, forgotten when the library changes. */
export const useCardSlides = create<{ slides: Record<string, RenderSlide | null> }>(() => ({ slides: {} }));
let asked = new Set<string>();
let watching = false;
export function wantSlides(ids: readonly string[]): void {
  if (!watching) {
    watching = true;
    window.drashti.library.onChanged((what) => {
      if (what !== 'presentations') return;
      asked = new Set();
      useCardSlides.setState({ slides: {} });
    });
  }
  const missing = [...new Set(ids)].filter((id) => !asked.has(id));
  if (missing.length === 0) return;
  for (const id of missing) asked.add(id);
  void window.drashti.playlists.firstSlides(missing).then((found) => {
    useCardSlides.setState((s) => ({ slides: { ...s.slides, ...found } }));
  });
}
