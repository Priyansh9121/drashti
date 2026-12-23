import { create } from 'zustand';
import type { RemoteKeys } from '../../../../shared/network-mirror';

/*
 * What the remote mirrored of the operator window (Session 54, D5), besides remote-store.ts's. Since alpha.23
 * (QA23-PHONE-1) a phone reads none of it: nothing starts the mirror, so the keys stay unread (Clears.tsx names no
 * key), and its loaders are gone (alpha.31).
 */

/** What the library showed; read only by code no page loads (library-kinds.ts, phone-files-store.ts). */
export type LibraryKind = 'presentations' | 'media' | 'shared';

interface MirrorView {
  libraryKind: LibraryKind;
  keys: RemoteKeys | null;
}

export const useMirror = create<MirrorView>(() => ({
  libraryKind: 'presentations',
  keys: null,
}));
