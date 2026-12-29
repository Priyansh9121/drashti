/*
 * What the log says of playlists made, deleted and put back (alpha.33; the owner, 30 Dec 2026: "i had a rogue
 * playlist", and no line said what had made it): which, by the first part of its id, and by whom or what. Never a name.
 */

/** How many a line names; the rest are counted. */
const NAMED = 30;

/** Playlists (or folders), as the log names them: "3f2a91bc, 77c0d1e2 and 4 more". */
export function playlistIds(ids: readonly string[]): string {
  const named = ids.slice(0, NAMED).map((id) => id.slice(0, 8));
  return `${named.join(', ')}${ids.length > NAMED ? ` and ${String(ids.length - NAMED)} more` : ''}`;
}

/** "Playlists: made by the operator (a new playlist): 3f2a91bc" */
export const playlistLine = (what: string, ids: readonly string[]): string =>
  `Playlists: ${what}: ${playlistIds(ids)}`;

/** What the library holds as Drashti starts, so a later log shows whether one that was deleted is there again. */
export function playlistsAtStart(tree: readonly { id: string; isFolder: boolean }[]): string {
  if (tree.length === 0) return 'Playlists at the start: none';
  const lists = tree.filter((n) => !n.isFolder);
  return `Playlists at the start: ${String(lists.length)} and ${String(tree.length - lists.length)} folder(s): ${playlistIds(tree.map((n) => n.id))}`;
}
