import { humanDate30 } from '../../ui/numbers/human-date';
import type { RenderSlide } from '../../../../shared/slides/model';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import type { ContinueAt, RecentPlaylist } from '../../../../shared/calendar/today';

/*
 * What Today shows (alpha.28 UI pass, P8), worked out from what the window already holds (the playlists, the
 * library's count, the show's state) and Today's one read (shared/calendar/today.ts). View state only: nothing here is saved
 * or sent.
 */

/** Recent playlists shown at most: one row of cards in the middle at 1024 wide. */
export const RECENT_SHOWN = 4;

/** "Good morning" before noon, "Good afternoon" until five, then "Good evening" (this computer's clock). */
export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour >= 4 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
/** "Saturday 12 December 2026". */
export function dateLine(now: Date): string {
  return `${DAYS[now.getDay()] ?? ''} ${String(now.getDate())} ${MONTHS[now.getMonth()] ?? ''} ${String(now.getFullYear())}`;
}

/** Relative local days and explicit weekday dates, display only. */
export function dayWords(at: string, now: Date): string {
  return humanDate30(at, now).label;
}

/** A first step: done (✓), and whether it is the one to do now (the only primary). */
export interface FirstStep {
  done: boolean;
  now: boolean;
}

/**
 * The three first steps (the welcome audit's S1): step 1 is done once the library has something, step 2 once a
 * playlist exists; step 3 (the screens) is never marked done, as they set themselves. Only the first step not done
 * leads, so a returning operator is never told to import every day.
 */
export function firstSteps(have: { presentations: number; playlists: number }): FirstStep[] {
  const done = [have.presentations > 0, have.playlists > 0, false];
  const first = done.indexOf(false);
  return done.map((d, i) => ({ done: d, now: i === first }));
}

/** Where to continue, when that playlist is still there (never a folder). */
export interface ContinueCard {
  node: PlaylistNode;
  itemId: string | null;
  slideIndex: number | null;
  at: string;
}

export function continueCard(saved: ContinueAt | null, tree: readonly PlaylistNode[]): ContinueCard | null {
  if (!saved) return null;
  const node = tree.find((n) => n.id === saved.playlistId && !n.isFolder);
  return node ? { node, itemId: saved.itemId, slideIndex: saved.slideIndex, at: saved.at } : null;
}

/** The recent playlists still there, never the one to continue, RECENT_SHOWN at most, newest first. */
export function recentCards(
  recent: readonly RecentPlaylist[],
  tree: readonly PlaylistNode[],
  skip: string | null,
): { node: PlaylistNode; at: string }[] {
  const byId = new Map(tree.filter((n) => !n.isFolder).map((n) => [n.id, n]));
  return recent
    .flatMap((r) => {
      const node = r.id === skip ? undefined : byId.get(r.id);
      return node ? [{ node, at: r.at }] : [];
    })
    .slice(0, RECENT_SHOWN);
}

/**
 * Whether Today greets the operator as the window opens: only with somewhere to continue, never over a show that came
 * back on the screens after a stop, and never when a playlist is already open (Simple Mode's, or a test's).
 */
export function todayAtStart(facts: {
  continueAt: ContinueAt | null;
  tree: readonly PlaylistNode[];
  somethingLive: boolean;
  playlistOpen: boolean;
}): boolean {
  if (facts.somethingLive || facts.playlistOpen) return false;
  return continueCard(facts.continueAt, facts.tree) !== null;
}

/** The picture on a Today card, as the playlist's own cards draw it: a presentation's first slide, or a still. */
export type TodayPicture =
  { kind: 'slide'; presentationId: string } | { kind: 'media'; mediaId: string; media: 'image' | 'video' };

/**
 * The picture a Today card shows (the art direction's "thumbnails are the app's own"): the row to continue at, or else
 * the playlist's first row with a picture. Null (the card's icon) for a playlist of headers, sounds, placeholders or
 * things no longer there.
 */
export function cardPicture(items: readonly PlaylistItemInfo[], itemId: string | null): TodayPicture | null {
  const row = itemId === null ? undefined : items.find((i) => i.id === itemId);
  const own = row ? pictureOf(row) : null;
  if (own) return own;
  for (const item of items) {
    const picture = pictureOf(item);
    if (picture) return picture;
  }
  return null;
}

/**
 * The one colour a slide of words alone stands on, as a kirtan's does (black where it has none: a screen's own). Drawn
 * whole on that colour, none of its words is cut. Null for a slide with a picture, a blend or a shape: that one fills.
 */
export function plainGround31(
  slide: Pick<RenderSlide, 'background' | 'backdrop' | 'elements'>,
): string | null {
  if (slide.backdrop || slide.elements.some((element) => element.kind !== 'text')) return null;
  return slide.background ?? '#000000';
}

/**
 * What comes after a card's own picture, `count` at most, for the pictures fanned out behind it (CardFan.tsx): the
 * next rows', and, where the card's picture is a presentation's, that presentation, whose next slides stand in for
 * rows that are not there.
 */
export function nextPictures31(
  items: readonly PlaylistItemInfo[],
  itemId: string | null,
  count: number,
): { rows: TodayPicture[]; deck: string | null } {
  const pictured = items.flatMap((item) => {
    const picture = pictureOf(item);
    return picture ? [{ id: item.id, picture }] : [];
  });
  const at = Math.max(
    0,
    pictured.findIndex((row) => row.id === itemId),
  );
  const own = pictured[at]?.picture;
  return {
    rows: pictured.slice(at + 1, at + 1 + count).map((row) => row.picture),
    deck: own?.kind === 'slide' ? own.presentationId : null,
  };
}

function pictureOf(item: PlaylistItemInfo): TodayPicture | null {
  if (item.kind === 'presentation')
    return item.presentationName === null ? null : { kind: 'slide', presentationId: item.presentationId };
  if (item.kind === 'media' && item.media !== 'audio' && !item.missing)
    return { kind: 'media', mediaId: item.mediaId, media: item.media };
  return null;
}
