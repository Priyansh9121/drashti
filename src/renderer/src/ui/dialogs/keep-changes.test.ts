import { describe, expect, it } from 'vitest';
import { settingsChanged } from './KeepChanges';

// How much the ask-before-closing question says would be lost (Session 25). Placeholder words only.
describe('what closing would lose', () => {
  it('counts each setting changed once, however deep, and a changed list as one', () => {
    const theme = { name: 'Placeholder', langs: { gu: { size: 72, color: '#ffffff' } }, cues: [1, 2] };
    expect(settingsChanged(theme, theme)).toBe(0);
    expect(settingsChanged(theme, { ...theme, name: 'Other' })).toBe(1);
    expect(settingsChanged(theme, { ...theme, langs: { gu: { size: 80, color: '#000000' } } })).toBe(2);
    expect(settingsChanged(theme, { ...theme, cues: [2, 1] })).toBe(1);
    expect(settingsChanged(null, theme)).toBe(1);
  });
});
