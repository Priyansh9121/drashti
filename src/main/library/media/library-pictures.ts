import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ImportItemReport, ImportResult } from '../../../shared/library/import';
import { errorLine, fileProblem } from '../../plain-errors';

/** A picture in the library, or why it is not there, in words for the person who asked. */
export type KeptPicture = { ok: true; mediaId: string } | { ok: false; message: string };

/**
 * One picture taken into the library by an import, as Add files… does it: one chosen for a slide or a lower third, or
 * one Drashti made (a QR code, a PDF page's part, a painted background, a quote).
 */
export class LibraryPictures {
  constructor(
    private readonly deps: {
      /** `signal` lets go of an import that still waits its turn. */
      start: (file: string, signal?: AbortSignal) => Promise<ImportResult>;
      report: (runId: string) => { items: readonly ImportItemReport[] } | null;
      isVideo: (mediaId: string) => boolean;
      /** What to wait for before a write, while an import or another program holds the library (LibraryTurns). */
      turn: () => Promise<void> | null;
      /** One just imported leaves the library again, unless something uses it. */
      takeBack: (mediaId: string) => void;
      log: (message: string) => void;
    },
  ) {}

  /** One chosen. */
  take(file: string): Promise<KeptPicture> {
    return this.bring(file, 'Drashti couldn’t add that file. Choose another.');
  }

  /** `otherwise`: what is said when the import has no reason of its own. */
  private async bring(file: string, otherwise: string, signal?: AbortSignal): Promise<KeptPicture> {
    const done = await this.deps.start(file, signal);
    if (!done.ok) return done;
    const item = this.deps.report(done.run.id)?.items[0];
    // A video whose copy stopped part-way would be a dark box on the slide: its own words are said instead.
    const cut = item?.issues.find((problem) => problem.code === 'not-whole');
    if (item?.target?.kind === 'media' && !(cut && this.deps.isVideo(item.target.id))) {
      const mediaId = item.target.id;
      if (!signal?.aborted) return { ok: true, mediaId };
      // Its import was already at it when it was let go.
      if (item.outcome === 'imported') {
        await this.deps.turn();
        this.deps.takeBack(mediaId);
      }
      return { ok: false, message: otherwise };
    }
    const issue = cut ?? item?.issues.find((problem) => problem.severity === 'error');
    return { ok: false, message: issue?.message ?? otherwise };
  }

  /** One Drashti made, from a temporary file under the name it gets in Media. */
  async keep(
    picture: Uint8Array,
    fileName: string,
    prefix: string,
    signal?: AbortSignal,
  ): Promise<KeptPicture> {
    let dir: string | null = null;
    try {
      dir = await mkdtemp(join(tmpdir(), prefix));
      const file = join(dir, fileName);
      await writeFile(file, picture);
      return await this.bring(file, 'The picture was not kept: its import was stopped. Try again.', signal);
    } catch (error) {
      this.deps.log(`Library: a picture Drashti made could not be kept (${errorLine(error)})`);
      return { ok: false, message: `The picture could not be kept. ${fileProblem(error, 'own')}` };
    } finally {
      // Gone once the import has its copy (Windows may hold it a moment: the system empties its temporary folder).
      if (dir !== null) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
