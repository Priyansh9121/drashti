/*
 * The presentations a library change names, gathered until Drashti tells the phones (QA24-PHONE-C,
 * a23-review-phonelows LOW-C) and the operator's window (F1, alpha.27). The library's 'presentations' hint carries them,
 * so a phone reads again only those of its playlist's rows (and its slides shown), never every PowerPoint and PDF row
 * for a kirtan's words edited; the window, only those of its open presentation and playlist. A change that cannot name
 * its presentations (media, a book, an import's end after media others show changed) means any may have changed: the
 * hint names none, and a phone and the window read every one again, as before. Pure, so it is tested apart
 * (library-changes.test.ts).
 */

/** At most this many named in one hint; more, and it names none (a phone reads its rows again, as for any). */
export const CHANGED_NAMED_MAX = 200;

export class ChangedPresentations {
  /** null: a change gathered that could not name them, so any may have changed. */
  private named: Set<string> | null = new Set();

  /** A change: the presentations it changed, or nothing when it cannot name them. */
  add(ids?: readonly string[]): void {
    if (ids === undefined || this.named === null) {
      this.named = null;
      return;
    }
    for (const id of ids) this.named.add(id);
    if (this.named.size > CHANGED_NAMED_MAX) this.named = null;
  }

  /** What the hint says, gathered afresh after: the presentations named, or undefined when any may have changed. */
  take(): string[] | undefined {
    const named = this.named;
    this.named = new Set();
    return named === null ? undefined : [...named];
  }
}

/**
 * What an import's write names (F1, alpha.27): the presentation it wrote, or none (any may have changed) when media
 * other presentations show changed with it (a deleted file brought back, what a file is read as). So none of them is
 * left showing stale media.
 */
export function wroteNames(wrote: {
  presentationId: string;
  replaced: boolean;
  mediaChanged?: true;
}): string[] | undefined {
  return wrote.mediaChanged ? undefined : [wrote.presentationId];
}

/**
 * What an import's end names (F6, alpha.27). Each presentation an import writes is named by its own 'wrote'
 * (wroteNames). Everything else it writes is in no presentation's doc (a new file, a file's points, length and how it
 * is listed, the copies kept of a document, the run's report), but for media other presentations show changing after
 * its last 'wrote' (a deleted file brought back, what a file is read as): the worker says whether any did
 * (`shownChanged`). So its end names none of them (`[]`: the operator's window and the phones read their lists again,
 * but no presentation), unless one did, the worker did not say, the run did not finish (it may have stopped anywhere),
 * or it was Find missing media… (a relink fills in files and moves what used them, with no 'wrote'): then any may have
 * changed.
 */
export function finishNames(end: {
  job: 'import' | 'relink';
  finished: boolean;
  shownChanged: boolean | undefined;
}): string[] | undefined {
  return end.job === 'import' && end.finished && end.shownChanged === false ? [] : undefined;
}
