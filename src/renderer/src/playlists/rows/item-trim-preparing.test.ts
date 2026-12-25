import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { ItemBody } from '../panel/OpenPlaylist';
import { TrimPreparing } from './PreparingMark';

// Read the real row body's element tree. Conversion state is irrelevant to which media kinds mount
// the pending Trim indicator; its child itself keeps the existing bridge/store and status behavior.
vi.mock('../../library/videos/convert-store', () => ({
  useConvert: (select: (state: { jobs: [] }) => unknown) => select({ jobs: [] }),
  jobFor: () => undefined,
}));

function findTrim(node: ReactNode): ReactElement<{ itemId: string }> | null {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode; itemId: string }>(child)) continue;
    if (child.type === TrimPreparing) return child;
    const found = findTrim(child.props.children);
    if (found) return found;
  }
  return null;
}

const media = (kind: 'audio' | 'video' | 'image'): PlaylistItemInfo => ({
  id: `placeholder-${kind}-row`,
  kind: 'media',
  label: `Placeholder ${kind}`,
  mediaId: `placeholder-${kind}`,
  media: kind,
  missing: false,
  unplayable: null,
  timers: [],
});

describe('Trim preparation on the actual playlist row', () => {
  it.each(['audio', 'video'] as const)('mounts the pending Trim indicator for the %s row itself', (kind) => {
    const item = media(kind);
    expect(findTrim(ItemBody({ item, live: false }))?.props.itemId).toBe(item.id);
  });

  it('does not mount Trim preparation on a picture or a header', () => {
    expect(findTrim(ItemBody({ item: media('image'), live: false }))).toBeNull();
    const header: PlaylistItemInfo = {
      id: 'placeholder-header',
      kind: 'header',
      label: 'Placeholder section',
      color: null,
    };
    expect(findTrim(ItemBody({ item: header, live: false }))).toBeNull();
  });
});
