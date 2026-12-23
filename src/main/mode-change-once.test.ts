import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** What keeps a change of Pro and Simple quick on an older computer, as the windows' source says it (alpha.31). */
const read = (path: string) => readFileSync(join(import.meta.dirname, '../renderer/src', path), 'utf8');

it('keeps the keys’ mark on the window through a change of mode: the window follows Alt, not the bar of each mode', () => {
  const app = read('operator/App.tsx');
  const whole = app.slice(app.indexOf('export function App()'), app.indexOf('function ProApp('));
  expect(whole).toContain('useLayoutEffect(() => connectKeyHints(window), []);');
  expect(read('help/HelpSwitch.tsx')).not.toContain('connectKeyHints');
});

it('gives a playlist’s row 48 px or more, on which how many are drawn at once is reckoned (ui/rows-drawn.ts)', () => {
  expect(read('playlists/SlideRow.tsx')).toContain('group flex min-h-12 w-full items-center');
});
