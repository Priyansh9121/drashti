import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/* Why both words: ui/lists/drags-over.ts. */
const src = join(__dirname, '../../../../src/renderer/src');
/** Those that take files alone, and draw what is over them: ui/lists/files-over.ts hears for them. */
const FILES = ['operator/layout/LibrarySheet.tsx', 'sabha-flow/SabhaFlowPanel.tsx'];

it('every place that takes a drag hears it come to anything inside it, too', () => {
  const files = ['playlists', 'operator', 'music', 'wallpapers', 'editor', 'sabha-flow'].flatMap((folder) =>
    readdirSync(join(src, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
      .map((name) => `${folder}/${name.replaceAll('\\', '/')}`),
  );
  const places = files.map((file) => ({ file, text: readFileSync(join(src, file), 'utf8') }));
  // None with a handler of its own any more.
  expect(places.filter(({ text }) => /\bonDragOver(?:=\{|: )/u.test(text)).map(({ file }) => file)).toEqual(
    [],
  );
  expect(readFileSync(join(src, 'ui/lists/files-over.ts'), 'utf8')).toContain('...dragsOver(');
  expect(places.filter(({ text }) => text.includes('useFilesOver(')).map(({ file }) => file)).toEqual(FILES);
  expect(places.filter(({ text }) => text.includes('...dragsOver(')).map(({ file }) => file)).toEqual(
    expect.arrayContaining([
      'playlists/panel/OpenPlaylist.tsx',
      'playlists/panel/PlaylistPanel.tsx',
      'playlists/panel/PlaylistQueue.tsx',
      'operator/layout/Middle.tsx',
      'music/MusicPanel.tsx',
      'wallpapers/WallpapersPanel.tsx',
      'wallpapers/ArrangementWallpapers.tsx',
      'editor/canvas/Canvas.tsx',
      'editor/SlideList.tsx',
      'editor/MakeSlideDialog.tsx',
    ]),
  );
});

it('the windows themselves hear files come as they hear them over, with one and the same function, and let go of both', () => {
  for (const [file, places] of [
    ['operator/App.tsx', 2],
    ['simple/SimpleApp.tsx', 1],
  ] as const) {
    const text = readFileSync(join(src, file), 'utf8');
    for (const does of ['add', 'remove']) {
      const heard = (what: string) =>
        [...text.matchAll(new RegExp(`window\\.${does}EventListener\\('${what}', (\\w+)\\)`, 'gu'))].map(
          ([, name]) => name,
        );
      expect(heard('dragover'), `${file}, ${does}`).toHaveLength(places);
      expect(heard('dragenter'), `${file}, ${does}`).toEqual(heard('dragover'));
    }
  }
});
