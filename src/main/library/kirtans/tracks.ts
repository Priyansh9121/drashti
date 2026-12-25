import type { KirtanDetails, TrackSlide } from '../../../shared/library/kirtans';
import { occasionsFrom } from '../../../shared/library/kirtans';
import type { Lang, SlideElement } from '../../../shared/slides/model';
import { KIRTAN_LANGS } from '../../../shared/slides/model';
import { slideLines, trackOrder } from '../../../shared/words/tracks';
import type { ContentRows, ElementRow } from '../../db/library/content';
import { elementFromRow } from '../../db/library/presentations';

/*
 * A kirtan's words by language, for the singers' sheet (src/shared/words/tracks.ts
 * says why the slides' runs are the only copy), and its details.
 */

const byPosition = <T extends { position: number }>(list: readonly T[]) =>
  [...list].sort((a, b) => a.position - b.position);

function elementsBySlide(rows: ContentRows): Map<string, ElementRow[]> {
  const map = new Map<string, ElementRow[]>();
  for (const e of byPosition(rows.elements)) map.set(e.slide_id, [...(map.get(e.slide_id) ?? []), e]);
  return map;
}

/** The slides that play (hidden ones are left out), in order, with their group. */
function playedSlides(rows: ContentRows) {
  return byPosition(rows.groups).flatMap((g) =>
    byPosition(rows.slides.filter((s) => s.group_id === g.id && s.enabled === 1)).map((s) => ({ s, g })),
  );
}

/** Words hidden on their slide are on no screen: in no track either. */
const seen = (elements: readonly SlideElement[]) => elements.filter((el) => el.hidden !== true);

const readable = (list: readonly ElementRow[] | undefined): SlideElement[] =>
  (list ?? []).flatMap((row) => {
    const el = elementFromRow(row);
    return el ? [el] : [];
  });

/** Every slide that plays with its words by language, and the order the slides put the languages in. */
export function trackSlidesOf(rows: ContentRows): { slides: TrackSlide[]; order: Lang[] } {
  const elements = elementsBySlide(rows);
  const read = playedSlides(rows).map(({ s, g }, i) => {
    const words = slideLines(seen(readable(elements.get(s.id))));
    return {
      slide: {
        slideId: s.id,
        number: i + 1,
        groupName: g.name,
        lines: words.lines,
        legacy: words.legacy,
      },
      order: words.order,
    };
  });
  const order = trackOrder(read.map((r) => r.order));
  // The languages found, then the kirtan languages missing so far (Sanskrit only where a slide has it).
  return {
    slides: read.map((r) => r.slide),
    order: [...order, ...KIRTAN_LANGS.filter((l) => !order.includes(l))],
  };
}

/** The kirtan details as stored, for the library and the details dialog. */
export function detailsOf(rows: ContentRows): KirtanDetails | null {
  const k = rows.kirtan?.row;
  if (!k) return null;
  return {
    category: k.category,
    kavi: k.kavi,
    raag: k.raag,
    occasions: occasionsFrom(k.occasions),
    audioMediaId: k.audio_media_id,
  };
}

/** The rows with these kirtan details, or as not a kirtan (null). The words never change. */
export function withDetails(rows: ContentRows, details: KirtanDetails | null): ContentRows {
  return {
    ...rows,
    kirtan: details
      ? {
          row: {
            category: details.category,
            kavi: details.kavi,
            raag: details.raag,
            occasions: JSON.stringify(details.occasions),
            audio_media_id: details.audioMediaId,
          },
        }
      : null,
  };
}
