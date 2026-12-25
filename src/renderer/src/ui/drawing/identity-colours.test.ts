import { describe, expect, it } from 'vitest';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import {
  clearIdentityProps,
  playlistIdentity,
  playlistIdentityColour,
  toolIdentityStyle,
} from './identity-colours';

describe('inherited component identity roles', () => {
  it('never chooses a palette or a fallback hue', () => {
    expect(toolIdentityStyle('audio')).toEqual({
      '--identity-chip': 'var(--tool-audio-chrome)',
      '--identity-glyph': 'var(--tool-audio-on-chrome)',
      '--identity-live': 'var(--tool-audio-live)',
    });
    expect(clearIdentityProps('lower-thirds')).toEqual({
      'data-clear-identity': 'lower-thirds',
      style: { '--identity-clear-edge': 'var(--clear-lower-thirds-edge)' },
    });
    expect(playlistIdentityColour('background')).toBe('var(--tool-video-inputs-list)');
    expect(playlistIdentityColour('audio')).toBe('var(--tool-audio-list)');
  });

  it('does not paint headers or empty placeholders as a tool', () => {
    const header: PlaylistItemInfo = { id: 'header', kind: 'header', label: 'Placeholder', color: null };
    const slot: PlaylistItemInfo = {
      id: 'slot',
      kind: 'placeholder',
      label: 'Placeholder',
      hint: null,
      category: null,
    };
    expect(playlistIdentity(header)).toBeNull();
    expect(playlistIdentity(slot)).toBeNull();
    expect(
      playlistIdentity({
        id: 'input',
        kind: 'input',
        label: 'Placeholder',
        name: 'Input 1',
        missing: false,
        timers: [],
      }),
    ).toBe('video-inputs');
  });
});
