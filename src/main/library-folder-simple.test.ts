import { describe, expect, it } from 'vitest';
import { IPC } from '../shared/ipc';
import { bridgeMethodAllowed, ipcChannelAllowed } from '../shared/ipc-policy';
import { SIMPLE_MODE_BOUNDED, type SimpleScope } from './simple-mode';

const scope: SimpleScope = {
  playlistId: null,
  kindOf: (id) => id === 'folder' ? 'folder' : id === 'list' ? 'playlist' : id === 'template' ? 'template' : null,
  playlistOf: () => null,
  holdsMedia: () => false,
  holdsPresentation: () => false,
  listsMedia: () => false,
  listsPresentation: () => false,
};

describe('library folder additions in both modes', () => {
  it('bounds Simple additions to a folder and the import kinds it offers', () => {
    const within = SIMPLE_MODE_BOUNDED.get(IPC.playlists.addToFolder);
    expect(within).toBeTypeOf('function');
    const items = [{ kind: 'presentation', presentationId: 'words' }, { kind: 'media', mediaId: 'tone' }];
    expect(within?.(['folder', items], scope)).toBe(true);
    for (const id of ['list', 'template', 'missing', null]) expect(within?.([id, items], scope)).toBe(false);
    for (const items of [[], 'invalid', [{ kind: 'input', name: 'Input 1' }], [{ kind: 'shastra', passageId: 'x' }]])
      expect(within?.(['folder', items], scope)).toBe(false);
  });

  it('exposes the write to the operator window alone', () => {
    expect(bridgeMethodAllowed('operator', 'playlists.addToFolder')).toBe(true);
    expect(ipcChannelAllowed('operator', IPC.playlists.addToFolder)).toBe(true);
    for (const page of ['output', 'audio', 'stage', 'phone'] as const)
      expect(bridgeMethodAllowed(page as 'output', 'playlists.addToFolder')).toBe(false);
  });
});
