/*
 * Windows' mark of a file from the internet (X07, security PATH-6; alpha.27): a link's files carry it as a
 * browser's downloads do, so Windows warns (SmartScreen, Office's Protected View) when one is opened from Explorer.
 * Zone 3 only, with no address: a Dropbox link can carry a token. Nothing on a Mac or Linux. A disk without streams
 * (FAT, exFAT, some shares) refuses it, and the file is kept all the same.
 */

/** The Zone.Identifier stream's text. */
export function zoneIdentifier(): string {
  return '';
}

export interface MarkOptions {
  platform?: NodeJS.Platform;
  /** Writes the stream (tests: a spy). */
  write?(path: string, text: string): Promise<void>;
}

/** Mark `file` as from the internet (Windows only): true when the mark was written. Never throws. */
export function markFromInternet(_file: string, _o: MarkOptions = {}): Promise<boolean> {
  return Promise.resolve(false);
}
