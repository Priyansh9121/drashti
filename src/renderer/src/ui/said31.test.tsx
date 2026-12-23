import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Button, IconButton } from './Button';
import type * as ButtonPaint from './ConsoleButtonPaint30';
import { X } from './icons';
import { Loading } from './States';

const work = vi.hoisted(() => ({ done: false }));
vi.mock('./ConsoleButtonPaint30', async (original) => {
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
  expect(html).not.toMatch(/<svg|data-words31|animate-spin/u);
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
