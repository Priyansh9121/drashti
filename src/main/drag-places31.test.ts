import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/* Why both words: ui/drags-over.ts. */
const src = join(__dirname, '../renderer/src');
/** Those that hear the drag as it comes with a handler of their own. */
const OWN = ['operator/LibrarySheet.tsx', 'sabha-flow/SabhaFlowPanel.tsx'];

it('every place that takes a drag hears it come to anything inside it, too', () => {
  const files = ['playlists', 'operator', 'music', 'wallpapers', 'editor', 'sabha-flow'].flatMap((folder) =>
    readdirSync(join(src, folder))
      .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
      .map((name) => `${folder}/${name}`),
  );
  const places = files.map((file) => ({ file, text: readFileSync(join(src, file), 'utf8') }));
  const bare = places.filter(({ text }) => /\bonDragOver(?:=\{|: )/u.test(text));
  expect(bare.map(({ file }) => file).sort()).toEqual(OWN);
  for (const { file, text } of bare)
    expect(text.match(/\bonDragEnter=\{/gu)?.length, file).toBe(text.match(/\bonDragOver=\{/gu)?.length);
  expect(places.filter(({ text }) => text.includes('...dragsOver(')).map(({ file }) => file)).toEqual(
    expect.arrayContaining([
      'playlists/OpenPlaylist.tsx',
      'playlists/PlaylistPanel.tsx',
      'playlists/PlaylistQueue.tsx',
      'operator/Middle.tsx',
      'music/MusicPanel.tsx',
      'wallpapers/WallpapersPanel.tsx',
      'wallpapers/ArrangementWallpapers.tsx',
      'editor/Canvas.tsx',
      'editor/SlideEditor.tsx',
      'editor/MakeSlideDialog.tsx',
    ]),
  );
});
