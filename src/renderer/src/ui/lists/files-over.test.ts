import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DropCover } from './DropCover';
import { sheetKind, sheetsOf, sideOf } from './files-over';

it('says what a file is by its kind alone', () => {
  expect(
    ['application/pdf', 'image/jpeg', 'video/mp4', 'audio/mpeg', 'application/vnd.ms-powerpoint', ''].map(
      sheetKind,
    ),
  ).toEqual(['PDF', 'Picture', 'Video', 'Song', 'Slides', 'File']);
  expect(sheetKind('application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe(
    'Slides',
  );
});

it('shows each kind once before any twice, and three papers at the most', () => {
  expect(sheetsOf([])).toEqual([]);
  expect(sheetsOf(['image/png'])).toEqual(['Picture']);
  expect(sheetsOf(['image/png', 'image/png'])).toEqual(['Picture', 'Picture']);
  expect(sheetsOf(['image/png', 'image/png', 'image/png', 'audio/mpeg'])).toEqual([
    'Picture',
    'Song',
    'Picture',
  ]);
  expect(sheetsOf(['', 'video/mp4', 'audio/mpeg', 'application/pdf'])).toEqual(['File', 'Video', 'Song']);
});

it('finds the side the files came in at, and where along it', () => {
  const box = { left: 100, top: 50, width: 200, height: 400 };
  expect(sideOf(box, 102, 150)).toEqual({ side: 'left', along: 0.25 });
  expect(sideOf(box, 299, 450)).toEqual({ side: 'bottom', along: 0.995 });
  expect(sideOf(box, 298, 250)).toEqual({ side: 'right', along: 0.5 });
  expect(sideOf(box, 150, 51)).toEqual({ side: 'top', along: 0.25 });
  // From outside it, as an edge's first move may be told.
  expect(sideOf(box, 90, 700)).toEqual({ side: 'left', along: 1 });
});

it('the cover is found by the name its area gives it', () => {
  const over = { side: 'left', along: 0.5, sheets: ['PDF'], count: 1, still: true, taken: false } as const;
  const cover = createElement(DropCover, {
    over: { ...over, sheets: [...over.sheets] },
    'data-testid': 'placeholder-cover',
    children: 'Let go',
  });
  expect(renderToStaticMarkup(cover)).toContain('data-testid="placeholder-cover"');
});
