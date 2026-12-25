import { z } from 'zod';
import type { Lang } from '../slides/model';
import { idSchema } from '../slides/model-schema';

/*
 * A kirtan (PLAN.md 3): a presentation whose words come in language tracks
 * (see tracks.ts), with details to find it by. Making a presentation a
 * kirtan, or not one, only adds or removes these details: its words stay
 * where they are, on its slides.
 */

/** The categories every library starts with; an older Drashti's operator could add more. */
export const DEFAULT_CATEGORIES: readonly string[] = [
  'Arti',
  'Dhun',
  'Prarthana',
  'Stuti',
  'Thal',
  'Kirtan',
  'Ashtak',
  'Shlok',
  'Bal sabha',
  'Kishore sabha',
  'Yuvak sabha',
];

export interface KirtanDetails {
  category: string | null;
  /** The poet. */
  kavi: string | null;
  raag: string | null;
  /** Festivals and days it is sung for (any number). */
  occasions: string[];
  /** A recording of it in the media library (a sound or a video), or null. */
  audioMediaId: string | null;
}

/** A kirtan as the library shows it: its details, and the languages its slides have words in. */
export interface KirtanInfo extends KirtanDetails {
  tracks: Lang[];
}

const detail = z.string().max(120).nullable();

/** Kirtan details as they arrive over IPC; tidy them with cleanDetails. */
export const kirtanDetailsSchema: z.ZodType<KirtanDetails> = z.object({
  category: detail,
  kavi: detail,
  raag: detail,
  occasions: z.array(z.string().max(120)).max(50),
  audioMediaId: idSchema.nullable(),
});

/** Details trimmed, with empty ones left out and each occasion once. */
export function cleanDetails(d: KirtanDetails): KirtanDetails {
  const text = (s: string | null) => {
    const t = s?.trim() ?? '';
    return t === '' ? null : t;
  };
  return {
    category: text(d.category),
    kavi: text(d.kavi),
    raag: text(d.raag),
    occasions: [...new Set(d.occasions.map((o) => o.trim()).filter((o) => o !== ''))],
    audioMediaId: d.audioMediaId,
  };
}

/** Occasions as stored (a JSON list); bad data reads as none. */
export function occasionsFrom(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((o): o is string => typeof o === 'string') : [];
  } catch {
    return [];
  }
}

// ---- words by language ----------------------------------------------------------

/** A slide's words by language, as the singers' sheet prints them. */
export interface TrackSlide {
  slideId: string;
  /** Its number in the presentation (1 for the first slide, hidden ones not counted). */
  number: number;
  groupName: string;
  /** Each language's lines; a language left out has none on this slide (it is missing). */
  lines: Partial<Record<Lang, string[]>>;
  /** Words typed in a legacy font are on it: shown as they are, not in any track. */
  legacy: boolean;
}

/** A change to a kirtan: the revision Undo brings back (null when nothing changed), and how many slides changed. */
export type KirtanResult =
  { ok: true; revisionId: string | null; changed: number } | { ok: false; message: string };
