import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { renameWhenLetGo } from './state-file';

/** Write a file whole, by a temporary file renamed into place, so a half-written one never takes its name. */
export async function writeWhole(file: string, bytes: Uint8Array | string): Promise<void> {
  const part = `${file}.${randomUUID()}.part`;
  try {
    await writeFile(part, bytes);
    await renameWhenLetGo(part, file);
  } catch (error) {
    await rm(part, { force: true }).catch(() => undefined);
    throw error;
  }
}
