import { createElement, isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tooltip } from '../../ui/panels/Tooltip';
import { Truncate } from '../../ui/lists/Truncate';
import { LiveLineWords } from '../notices/StatusLine';

/*
 * The top bar's live line and its tooltip (sc-trproof's review of b332d42842, after the lead's option 1 for
 * top-bar-still:60). The line was the bare words with no sound up and a Tooltip round them with one, so it was drawn
 * anew as the audio started or stopped: aria-live read the whole line again and a resting pointer lost its tip. Its
 * tooltip said whether it showed by reading the store as it opened and on a resize only, so it outlasted the sound's
 * part coming back. Now the line is always the same part in one Tooltip, told by its owner when it shows, and the
 * line has no system title beside it while it does. React keeps a part drawn where the element in its place has the
 * same type and key, so the same element type here, with no key, is the line kept.
 */

interface TipProps {
  content: unknown;
  shows?: boolean;
  onlyWhen?: unknown;
  children: ReactElement<{ text: string; systemTip?: boolean; 'data-testid'?: string }>;
}

const words = (
  audio: string | null,
  soundHidden: boolean,
  text = audio === null ? 'Nothing live' : 'Live: Audio',
) => LiveLineWords({ text, onAir: audio !== null, audio, soundHidden }) as ReactElement<TipProps>;

const NONE = words(null, false);
const DRAWN = words('Placeholder audio', false);
const GIVEN_WAY = words('Placeholder audio', true);

it('lets the LIVE badge own the prefix once, including the folded-audio tooltip', () => {
  const line = LiveLineWords({
    text: 'Live: Placeholder place',
    onAir: true,
    audio: 'Placeholder audio',
    soundHidden: true,
    badgeShown: true,
  }) as ReactElement<TipProps>;
  expect(line.props.children.props.text).toBe('Placeholder place');
  expect(line.props.content).toBe('Placeholder place · Placeholder audio');
  expect(line.props.shows).toBe(true);
});

it('cut, it keeps which slide it is whole, and its whole words in its title', () => {
  const drawn = (text: string) => renderToStaticMarkup(words(null, false, text));
  const name = 'Placeholder evening 2';
  expect(drawn(`${name} · slide 2 of 12`)).toMatch(
    new RegExp(
      `title="${name} · slide 2 of 12"[^>]*><span[^>]*truncate[^>]*>${name}</span><span[^>]*shrink-0[^>]*> · slide 2 of 12</span>`,
      'u',
    ),
  );
  // What else is up, and what names no slide, is cut at its end as before.
  for (const text of ['Nothing live', 'Placeholder picture', `${name} · slide 2 of 12 (cleared) · Audio`])
    expect(drawn(text)).toContain(`>${text}</span>`);
});

describe('the live line is one part whatever the sound does', () => {
  it('is the same element, with no key, round the same line, with no sound, the sound drawn, and the sound given way', () => {
    for (const line of [NONE, DRAWN, GIVEN_WAY]) {
      expect(isValidElement(line)).toBe(true);
      expect(line.type).toBe(Tooltip);
      expect(line.key).toBeNull();
      expect(line.props.children.type).toBe(Truncate);
      expect(line.props.children.props['data-testid']).toBe('live-text');
    }
  });
});

describe('its tooltip shows exactly while the sound’s part has given way, as its owner draws it', () => {
  it('is told so by the state the line is drawn with, not read from the store as it opens', () => {
    expect([NONE.props.shows, DRAWN.props.shows, GIVEN_WAY.props.shows]).toEqual([false, false, true]);
    expect(GIVEN_WAY.props.onlyWhen).toBeUndefined();
  });

  it('says the sound’s name after the line’s words (“Audio” for a sound with none)', () => {
    expect(GIVEN_WAY.props.content).toBe('Live: Audio · Placeholder audio');
    expect(words('', true).props.content).toBe('Live: Audio · Audio');
  });
});

describe('no system title beside the line’s own tooltip', () => {
  it('has the line’s title only where its tooltip does not show', () => {
    expect([NONE, DRAWN, GIVEN_WAY].map((line) => line.props.children.props.systemTip)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('Truncate draws its title unless told not to', () => {
    const drawn = (systemTip?: boolean) =>
      renderToStaticMarkup(
        createElement(Truncate, { text: 'Live: Audio', ...(systemTip === undefined ? {} : { systemTip }) }),
      );
    expect(drawn()).toContain('title="Live: Audio"');
    expect(drawn(true)).toContain('title="Live: Audio"');
    expect(drawn(false)).not.toContain('title=');
    expect(drawn(false)).toContain('>Live: Audio</span>');
  });
});
