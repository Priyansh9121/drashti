import { describe, expect, it } from 'vitest';

const files = import.meta.glob<string>(
  ['../App.tsx', '../layout/columns/ArrangementLive.tsx', '../../simple/SimpleApp.tsx'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);
const source = (name: string) => files[name];
describe('LIVE survives operator mode changes', () => {
  it('owns the renderer above the mode switch and gives each mode a placement slot', () => {
    expect(source('../App.tsx')).toContain('<PersistentLive>');
    expect(source('../layout/columns/ArrangementLive.tsx')).toContain('LivePreviewSlot as LivePreview');
    expect(source('../../simple/SimpleApp.tsx')).toContain('<LivePreviewSlot />');
  });
});
