import { rmSync } from 'node:fs';
import type { SharedPlaylist } from '../../../shared/phones/phone-files';
import type { PlaylistItemInfo } from '../../../shared/playlists/playlists';
import type { PlaylistRepo } from '../../db/playlists/playlists';

/*
 * Files between Drashti and its phones (Session 54, D3 and D4), as far as they go now. No phone has sent a file or
 * read a shared playlist since alpha.23 (shared/phones/phone-rule.ts): the network's own process refuses both before it reads
 * a body (server.ts), and what took the files went in alpha.31. Left here:
 *
 * - What an earlier Drashti kept is put away as this one starts: a file half sent, or sent and never imported, and its
 *   switch, "Phones and tablets may add files", which no window has any more. What a phone added before is in the
 *   library as any file is, with the device's name, and its playlist "Added from Phones" is a playlist as any other.
 * - The playlists an earlier Drashti shared with its phones.
 */

/** The switch, in the library's settings. */
export const ADD_FILES_SETTING = 'network.addFiles';

export interface PhoneFilesDeps {
  settings: { get(name: string): unknown; set(name: string, value: unknown): void };
  playlists: PlaylistRepo;
  /** The uploads folder of the media folder, where an earlier Drashti's phones sent their files. */
  dir: string;
  log(message: string): void;
}

export class PhoneFiles {
  constructor(private readonly deps: PhoneFilesDeps) {
    try {
      if (deps.settings.get(ADD_FILES_SETTING) === true) deps.settings.set(ADD_FILES_SETTING, false);
      rmSync(deps.dir, { recursive: true, force: true });
    } catch (error) {
      deps.log(`Files from phones: the uploads folder could not be cleared (${(error as Error).name})`);
    }
  }

  shared(): SharedPlaylist[] {
    return this.deps.playlists.sharedPlaylists();
  }

  /** A shared playlist's items; null when it is not shared (or not there). */
  sharedItems(playlistId: string): PlaylistItemInfo[] | null {
    return this.deps.playlists.isShared(playlistId) ? this.deps.playlists.itemsOf(playlistId) : null;
  }
}
