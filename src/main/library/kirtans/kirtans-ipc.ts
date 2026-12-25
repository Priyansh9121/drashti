import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../../shared/bridge/ipc';
import {
  cleanDetails,
  DEFAULT_CATEGORIES,
  kirtanDetailsSchema,
  type KirtanResult,
} from '../../../shared/library/kirtans';
import { idSchema } from '../../../shared/slides/model-schema';
import { z } from 'zod';
import type { SettingsRepo } from '../../db/base/settings';
import type { PresentationRepo } from '../../db/library/presentations';
import { handle } from '../../ipc/handle';
import type { Revisions } from '../slides/revisions';
import { withDetails } from './tracks';
import { nfcDeep } from '../../../shared/words/nfc';

/*
 * The kirtan requests: only the operator window may change a kirtan's
 * details. Each change is kept for Undo.
 */

export interface KirtansIpcDeps {
  presentations: PresentationRepo;
  revisions: Revisions;
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  /** A presentation's content changed: refresh caches, the live slide and the operator's list. */
  changed: (presentationIds: string[]) => void;
  /** Is there a media item with this id (a kirtan's recording)? */
  mediaExists: (mediaId: string) => boolean;
  settings: SettingsRepo;
}

const CATEGORIES = 'kirtanCategories';

const onlyOperator = { ok: false as const, message: 'Only the operator window can change kirtans.' };
const gone = { ok: false as const, message: 'That presentation is no longer in the library.' };

export function registerKirtansIpc({
  presentations,
  revisions,
  fromOperator,
  changed,
  mediaExists,
  settings,
}: KirtansIpcDeps): void {
  handle(IPC.kirtans.setDetails, (e, presentationId, details): KirtanResult => {
    if (!fromOperator(e)) return onlyOperator;
    const id = idSchema.safeParse(presentationId);
    const parsed = details === null ? null : kirtanDetailsSchema.safeParse(details);
    if (!id.success || (parsed !== null && !parsed.success))
      return { ok: false, message: 'Those kirtan details cannot be saved.' };
    const clean = parsed ? cleanDetails(nfcDeep(parsed.data)) : null;
    if (clean?.audioMediaId && !mediaExists(clean.audioMediaId))
      return { ok: false, message: 'That recording is no longer in the media library.' };
    const before = presentations.content(id.data);
    if (!before) return gone;
    presentations.setContent(withDetails(before, clean));
    const revisionId = revisions.keep([before]);
    changed([id.data]);
    return { ok: true, revisionId, changed: 0 };
  });

  /** Drashti's categories, then those added in an older Drashti, then any a kirtan has that is in neither (an import, say). */
  const categories = (): string[] => {
    const added = z.array(z.string()).safeParse(settings.get(CATEGORIES));
    const used = presentations.kirtanCategories();
    const all = [...DEFAULT_CATEGORIES, ...(added.success ? added.data : []), ...used];
    const seen = new Set<string>();
    return all.filter((c) => {
      const key = c.toLocaleLowerCase('en');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  handle(IPC.kirtans.categories, () => categories());
}
