import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { WordReveal31, words31 } from './WordReveal31';

it('parts words at spaces only: a Gujarati word stays whole', () => {
  expect(words31('જય સ્વામિનારાયણ')).toEqual(['જય', 'સ્વામિનારાયણ']);
  expect(words31('Good  afternoon.')).toEqual(['Good', 'afternoon.']);
});
it('is the plain text where nothing may play', () => {
  expect(renderToStaticMarkup(<WordReveal31 text="Good afternoon." />)).toBe('Good afternoon.');
});
