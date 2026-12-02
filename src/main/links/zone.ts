import { writeFile } from 'node:fs/promises';

/*
 * Windows' mark of a file from the internet (X07, security PATH-6; alpha.27): a link's files carry it as a
 * browser's downloads do, so Windows warns (SmartScreen, Office's Protected View) when one is opened from Explorer.
 * Zone 3 only, with no address: a Dropbox link can carry a token. Nothing on a Mac or Linux. A disk without streams
 * (FAT, exFAT, some shares) refuses it, and the file is kept all the same.
 */

/** The Zone.Identifier stream's text. */
export function zoneIdentifier(): string {
  return '[ZoneTransfer]\r\nZoneId=3\r\n';
}

export interface MarkOptions {
  platform?: NodeJS.Platform;
  /** Writes the stream (tests: a spy). */
  write?(path: string, text: string): Promise<void>;
}

const writeText = (path: string, text: string) => writeFile(path, text);

/** Mark `file` as from the internet (Windows only): true when the mark was written. Never throws. */
export async function markFromInternet(file: string, o: MarkOptions = {}): Promise<boolean> {
  if ((o.platform ?? process.platform) !== 'win32') return false;
  try {
    await (o.write ?? writeText)(`${file}:Zone.Identifier`, zoneIdentifier());
    return true;
  } catch {
    return false;
  }
}
