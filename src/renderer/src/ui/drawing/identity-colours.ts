import type { CSSProperties } from 'react';
import {
  clearTokenName,
  colourVar,
  toolTokenName,
  type ClearColourId,
  type CombinationToolId,
} from '../../../../shared/appearance/combinations/combination-contract';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';

/** Component references only. The inherited combination supplies every colour. */
export function toolIdentityStyle(id: CombinationToolId): CSSProperties {
  return {
    '--identity-chip': colourVar(toolTokenName(id, 'chrome')),
    '--identity-glyph': colourVar(toolTokenName(id, 'on-chrome')),
    '--identity-live': colourVar(toolTokenName(id, 'live')),
  } as CSSProperties;
}

export function clearIdentityProps(id: ClearColourId) {
  return {
    'data-clear-identity': id,
    style: { '--identity-clear-edge': colourVar(clearTokenName(id)) } as CSSProperties,
  };
}

export type PlaylistIdentity = CombinationToolId | 'background';

/** The existing kind remains the secondary identifier; headers and empty slots have no tool. */
export function playlistIdentity(item: PlaylistItemInfo): PlaylistIdentity | null {
  switch (item.kind) {
    case 'media':
      return item.media === 'audio' ? 'audio' : item.media === 'video' ? 'video-inputs' : 'background';
    case 'input':
      return 'video-inputs';
    case 'shastra':
      return 'stage';
    case 'presentation':
      return 'messages';
    case 'header':
    case 'placeholder':
      return null;
  }
}

/** Pictures and Background share Video inputs' green identity, as the clear contract specifies. */
export const playlistIdentityColour = (id: PlaylistIdentity): string =>
  colourVar(toolTokenName(id === 'background' ? 'video-inputs' : id, 'list'));
