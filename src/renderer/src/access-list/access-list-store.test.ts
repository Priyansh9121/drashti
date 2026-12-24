import { describe, expect, it } from 'vitest';
import { couldNotOpen, openDialog, useAccessList } from './access-list-store';

describe('the Access List’s dialogs, a piece of their own', () => {
  it('one that could not be loaded says so, and leaves nothing half open', () => {
    openDialog({ kind: 'revoke', gmail: 'placeholder.user@example.com' });
    couldNotOpen();
    const { dialog, said } = useAccessList.getState();
    expect(dialog).toBeNull();
    expect(said).toEqual({ ok: false, text: 'This could not be opened. Try again.' });
  });
});
