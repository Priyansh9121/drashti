import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// A source guard only. Renderer unit projects stub CSS, so read the real stylesheet in Node's test boundary.
describe('the approved native arrangement presentations', () => {
  it('applies filmstrip and cue styling to N/O through the actual native grid/List view gates', () => {
    const css = readFileSync(
      new URL('../renderer/src/operator/arrangement-playlists.css', import.meta.url),
      'utf8',
    );
    expect(css).toContain(".arrangement-grid[data-arrangement='video-watch']");
    expect(css).toContain(".arrangement-grid[data-arrangement='stage-cues']");
    expect(css).toContain("[data-playlist-layout='grid']");
    expect(css).toContain("[data-playlist-layout='list']");
  });
});
