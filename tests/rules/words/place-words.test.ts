import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Where the alpha.29 redesign put things, in the words people read: the status bar went (what it said is on status
 * cards, the screens' count is in the top bar), and the tool buttons left the LIVE column. A tool's panel, the status
 * cards and the Wallpaper button stand in different places in different arrangements, so no sentence gives them one.
 */

const app = join(__dirname, '..', '..', '..');

function files(dir: string, ending: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, ending);
    return ending.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

function found(paths: string[], old: RegExp[], skip?: (line: string) => boolean): string[] {
  return paths.flatMap((path) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .flatMap((line, i) =>
        !skip?.(line) && old.some((r) => r.test(line))
          ? [`${relative(app, path)}:${String(i + 1)}  ${line.trim().slice(0, 140)}`]
          : [],
      ),
  );
}

const comment = (line: string): boolean => /^\s*(\/\/|\*|\/\*|\{\/\*)/u.test(line);

/** The guides for the people who run and set up Drashti (the developers' documents tell how it used to be). */
const guides = [
  ...[
    'operator-guide.md',
    'admin-guide.md',
    'presenter-guide.md',
    'setup-day.md',
    'parallel-run.md',
    'windows-checks.md',
  ].map((f) => join(app, 'docs', f)),
  ...files(join(app, 'docs', 'manual'), /\.md$/u),
];

describe('words that say where a control is', () => {
  it('the window’s own words name no status bar, tool button under LIVE or bottom-left folders', () => {
    const paths = [
      ...files(join(app, 'src', 'renderer', 'src', 'backups'), /\.tsx?$/u),
      ...files(join(app, 'src', 'renderer', 'src', 'playlists'), /\.tsx?$/u),
    ];
    expect(
      found(
        paths,
        [/status bar says/iu, /in Video inputs under LIVE/u, /bottom left of the window/iu],
        comment,
      ),
    ).toEqual([]);
  });

  it('no guide sends anyone to the line that was along the bottom', () => {
    expect(found(guides, [/a line at the bottom of the window/iu, /screens line at the bottom/iu])).toEqual(
      [],
    );
  });

  it('no guide puts the status cards under LIVE: some arrangements have them beside it or under the slides', () => {
    expect(found(guides, [/\bcards? under \**LIVE/iu, /\bcards? at the foot of the LIVE column/iu])).toEqual(
      [],
    );
  });

  it('no guide looks for a tool’s button under LIVE or in the right column', () => {
    expect(
      found(guides, [
        /tool under LIVE/iu,
        /tool buttons? under \**LIVE/iu,
        /button for each tool under \**LIVE/iu,
        /Press \*\*[^*]+\*\* under LIVE/u,
        /\*\*[^*]+\*\* under LIVE, \*\*/u,
        /\*\*Video inputs\*\* \(under LIVE\)/u,
        /button in the right column/iu,
        /\*\* section \(right column\)/iu,
        /\*\*Audio\*\* \(right column/u,
        /\*\*Audio\.\*\* In the right column/u,
      ]),
    ).toEqual([]);
  });

  it('no guide has the Wallpaper button along the bottom, or sends Pro Mode to wallpapers laid out under the playlists', () => {
    expect(
      found(guides, [
        /\*\*Wallpaper\*\* along the bottom/u,
        /[Uu]nder the playlists, in \*\*Wallpapers\*\*/u,
        /In \*\*Wallpapers\*\*, under the playlists/u,
        /\(\*\*Wallpapers\*\*, under the playlists\)/u,
      ]),
    ).toEqual([]);
  });
});
