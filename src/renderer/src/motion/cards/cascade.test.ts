import { expect, it } from 'vitest';
import listSource from '../../operator/layout/PresentationList.tsx?raw';
import playlistSource from '../../playlists/panel/OpenPlaylist.tsx?raw';
import { BENTO31, bentoDelay31, CASCADE31, cascadeDelay31, cascadeRows31, paintParts31 } from './cascade';
import { longMenu31 } from '../console/console-choice-motion';

/** As much of an element as a row's parts are told by: what takes a press, and what is drawn in it. */
interface Stub {
  name: string;
  pressed: boolean;
  children: Stub[];
}
const part = (name: string, pressed: boolean, ...children: Stub[]) => {
  const node = {
    name,
    pressed,
    children,
    matches: () => pressed,
    querySelector: (): Stub | null =>
      children.find((c) => c.pressed || (c as typeof node).querySelector() !== null) ?? null,
  };
  return node;
};
const names = (row: Stub) => paintParts31(row as unknown as Element).map((p) => (p as unknown as Stub).name);

it('six rows come in 40 ms apart, 14 px, and the rest in sight with the sixth', () => {
  expect(CASCADE31).toMatchObject({ rows: 6, step: 40, rise: 14 });
  expect([0, 1, 5, 6, 40].map(cascadeDelay31)).toEqual([0, 40, 200, 200, 200]);
});
it('what is drawn in a row may move, and never what takes its press', () => {
  // A row of the Library: its ground, the button in it, and what the button says.
  expect(
    names(
      part('li', false, part('ground', false, part('row', true, part('icon', false), part('words', false)))),
    ),
  ).toEqual(['icon', 'words']);
  // Its own keys stay with it; what is drawn beside them comes in.
  expect(
    names(
      part('li', false, part('name', false), part('keys', false, part('up', true, part('arrow', false)))),
    ),
  ).toEqual(['name', 'arrow']);
  // One with nothing to press in it is drawn as a whole.
  expect(names(part('li', false, part('words', false)))).toEqual(['li']);
  expect(names(part('field', true))).toEqual([]);
});
it('plays nothing where no show has been read: only while it is known that nothing is live', () => {
  expect(cascadeRows31([{ row: part('li', false) as unknown as Element }])).toBe(false);
});
it('a menu of six rows or more comes in as a list does, and only while nothing is live', () => {
  expect([5, 6, 12].map((rows) => longMenu31(rows, true))).toEqual([false, true, true]);
  expect(longMenu31(12, false)).toBe(false);
});
it('each side of the Library and each playlist opens once, and a letter typed in the search opens nothing', () => {
  expect(listSource).toContain('useCascade31(rootRef, searching ? null : tab)');
  expect(playlistSource).toContain('useCascade31(listRef, `${openId}:${shownFolder}`)');
});
it('Today’s cards are laid 45 ms apart, six of them moving, and all of it is done in 550 ms', () => {
  expect([0, 1, 5, 6, 40].map(bentoDelay31)).toEqual([0, 45, 225, 225, 225]);
  expect(bentoDelay31(40) + BENTO31.ms).toBeLessThanOrEqual(550);
});
