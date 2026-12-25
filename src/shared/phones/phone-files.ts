/** A playlist an earlier Drashti shared with its phones (Session 54), as "Shared from Drashti" listed it. */
export interface SharedPlaylist {
  id: string;
  name: string;
  itemCount: number;
  /** Made from a folder (a smart playlist, a Dropbox folder's): its headers are the folder's own folders. */
  fromFolder: boolean;
}
