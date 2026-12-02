import type { PresentationDoc } from '../../../shared/library';
import { isPhoneDeck } from '../../../shared/phone-decks';
import type { PlaylistItemInfo, PlaylistNode } from '../../../shared/playlists';

/**
 * Host-owned current scope, never populated from a wire request. deckIds is the fresh Main-computed
 * intersection of the current open playlist and existing phone-deck eligibility, not all library decks.
 */
export interface RelayReadScope {
  mode: 'pro' | 'simple';
  playlistId: string | null;
  deckIds: ReadonlySet<string>;
  livePresentationId: string | null;
  liveSlideId: string | null;
}
export interface RelayPlaylistView {
  id: string;
  name: string;
  isFolder: false;
}
export interface RelayItemView {
  id: string;
  kind: 'presentation';
  label: string;
  presentationId: string;
  presentationName: string | null;
  phonePlays: true;
}
/** Metadata only. RenderSlide, source, cues and library metadata never cross this boundary. */
export interface RelayPresentationView {
  id: string;
  name: string;
  width: number;
  height: number;
  groups: {
    id: string;
    name: string;
    slides: { id: string; index: number; label: string; notes: string }[];
  }[];
}
export const RELAY_METADATA_LIMITS = { bytes: 1024 * 1024, rows: 2000, slides: 2000 } as const;
const encoder = new TextEncoder();
const knownMode = (mode: unknown): boolean => mode === 'pro' || mode === 'simple';
const proScope = (scope: RelayReadScope): boolean =>
  scope.mode === 'pro' && typeof scope.playlistId === 'string' && scope.playlistId.length > 0;

/** Conservative incremental accounting avoids constructing an oversized DTO before its final byte check. */
class Budget {
  private remaining: number = RELAY_METADATA_LIMITS.bytes - 1024;
  reserve(bytes: number): boolean {
    if (bytes > this.remaining) return false;
    this.remaining -= bytes;
    return true;
  }
  text(...values: readonly unknown[]): boolean {
    for (const value of values) {
      if (typeof value !== 'string' || value.length > this.remaining) return false;
      if (!this.reserve(encoder.encode(JSON.stringify(value)).length)) return false;
    }
    return true;
  }
}
const complete = <T>(value: T): T | null =>
  encoder.encode(JSON.stringify(value)).length <= RELAY_METADATA_LIMITS.bytes ? value : null;

/** These helpers project data; admission and current main/worker/session checks remain mandatory in the adapter. */
export const projectRelayPlaylists = (
  scope: RelayReadScope,
  tree: readonly PlaylistNode[],
): RelayPlaylistView[] | null => {
  try {
    if (!proScope(scope) || tree.length > RELAY_METADATA_LIMITS.rows) return null;
    const node = tree.find((item) => item.id === scope.playlistId);
    if (!node || node.isFolder || node.template || node.kind === 'repeat') return null;
    const budget = new Budget();
    if (!budget.text(node.id, node.name)) return null;
    return complete([{ id: node.id, name: node.name, isFolder: false }]);
  } catch {
    return null;
  }
};
export const projectRelayItems = (
  scope: RelayReadScope,
  playlistId: string,
  items: readonly PlaylistItemInfo[],
): RelayItemView[] | null => {
  try {
    if (!proScope(scope) || scope.playlistId !== playlistId || items.length > RELAY_METADATA_LIMITS.rows)
      return null;
    const result: RelayItemView[] = [];
    const budget = new Budget();
    for (const item of items) {
      if (item.kind !== 'presentation' || !scope.deckIds.has(item.presentationId)) continue;
      if (
        !budget.reserve(160) ||
        !budget.text(item.id, item.label, item.presentationId) ||
        (item.presentationName !== null && !budget.text(item.presentationName))
      )
        return null;
      result.push({
        id: item.id,
        kind: 'presentation',
        label: item.label,
        presentationId: item.presentationId,
        presentationName: item.presentationName,
        phonePlays: true,
      });
    }
    return complete(result);
  } catch {
    return null;
  }
};
const validDeck = (doc: PresentationDoc | null): doc is PresentationDoc => {
  if (!doc || doc.groups.length > RELAY_METADATA_LIMITS.rows) return false;
  let count = 0;
  for (const group of doc.groups) {
    count += group.slides.length;
    if (count > RELAY_METADATA_LIMITS.slides) return false;
  }
  return isPhoneDeck(doc);
};
export const projectRelayPresentation = (
  scope: RelayReadScope,
  doc: PresentationDoc | null,
): RelayPresentationView | null => {
  try {
    if (
      !proScope(scope) ||
      !validDeck(doc) ||
      !scope.deckIds.has(doc.id) ||
      !Number.isFinite(doc.width) ||
      !Number.isFinite(doc.height) ||
      doc.width <= 0 ||
      doc.height <= 0
    )
      return null;
    const budget = new Budget();
    if (!budget.text(doc.id, doc.name)) return null;
    const groups: RelayPresentationView['groups'] = [];
    for (const group of doc.groups) {
      if (!budget.reserve(64) || !budget.text(group.id, group.name)) return null;
      const slides: RelayPresentationView['groups'][number]['slides'] = [];
      for (const item of group.slides) {
        if (
          !Number.isSafeInteger(item.index) ||
          item.index < 0 ||
          !budget.reserve(96) ||
          !budget.text(item.id, item.label, item.notes)
        )
          return null;
        slides.push({ id: item.id, index: item.index, label: item.label, notes: item.notes });
      }
      groups.push({ id: group.id, name: group.name, slides });
    }
    return complete({ id: doc.id, name: doc.name, width: doc.width, height: doc.height, groups });
  } catch {
    return null;
  }
};
/**
 * Page eligibility only, granting no device/session authority or arbitrary media/file access. The adapter must
 * recheck current access, source/live page and scope generation after rendering and before releasing bytes.
 */
export const relayPictureAllowed = (
  scope: RelayReadScope,
  doc: PresentationDoc | null,
  slideId: string,
  purpose: unknown,
): boolean => {
  try {
    if (
      !knownMode(scope.mode) ||
      !validDeck(doc) ||
      !doc.groups.some((group) => group.slides.some((item) => item.id === slideId))
    )
      return false;
    if (purpose === 'live') return doc.id === scope.livePresentationId && slideId === scope.liveSlideId;
    if (purpose === 'playlist') return proScope(scope) && scope.deckIds.has(doc.id);
    return false;
  } catch {
    return false;
  }
};
