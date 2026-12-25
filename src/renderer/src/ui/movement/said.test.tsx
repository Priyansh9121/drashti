import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Button, IconButton } from '../buttons/Button';
import { buttonWords30 } from '../buttons/ConsoleButtonPaint';
import type * as ButtonPaint from '../buttons/ConsoleButtonPaint';
import { X } from '../drawing/icons';
import { Loading } from '../panels/States';

const work = vi.hoisted(() => ({ done: false }));
vi.mock('../buttons/ConsoleButtonPaint', async (original) => {
  const actual = await original<typeof ButtonPaint>();
  return {
    ...actual,
    useButtonPaint30: (...work30: Parameters<typeof actual.useButtonPaint30>) => ({
      ...actual.useButtonPaint30(...work30),
      done: work.done,
    }),
  };
});

it('a wait whose shapes stand there already is said and not drawn', () => {
  const html = renderToStaticMarkup(<Loading unseen immediate label="Opening the playlist…" />);
  expect(html).toContain('role="status"');
  expect(html).toContain('class="sr-only"');
  expect(html).toContain('Opening the playlist…');
  // No sign turns and no light crosses words nobody sees.
  expect(html).not.toMatch(/<svg|data-words31|data-waiting/u);
  // As every wait, it says nothing for its first half second.
  expect(renderToStaticMarkup(<Loading unseen label="Opening the playlist…" />)).toMatch(/invisible/u);
});

it('a button’s name says Done with its face, a worded one as an icon’s does', () => {
  const names = () =>
    renderToStaticMarkup(
      <>
        <Button workState="done">Save</Button>
        <IconButton icon={X} label="Export" workState="done" />
      </>,
    ).match(/aria-label="[^"]+"/gu);
  expect(names()).toEqual(['aria-label="Save"', 'aria-label="Export"']);
  work.done = true;
  expect(names()).toEqual(['aria-label="Save — Done"', 'aria-label="Export — Done"']);
});

it('words written round a name are one run in a button, with no gap at the marks (alpha.31)', () => {
  const name = 'Black Royale';
  const said = (words: ReactNode) => renderToStaticMarkup(<>{buttonWords30(words)}</>);
  expect(said(<>Make a copy of “{name}”…</>).match(/data-console-label30/gu)).toHaveLength(1);
  expect(said(['Make a copy of “', name, '”…'])).toContain('>Make a copy of “Black Royale”…<');
  expect(said(['Open at slide ', 2])).toContain('>Open at slide 2<');
  // What stands between two parts still parts them.
  expect(said(['Up', <X key="x" />, 'Down']).match(/data-console-label30/gu)).toHaveLength(2);
  expect(said('Save')).toContain('>Save<');
});
