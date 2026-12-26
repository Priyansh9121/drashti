import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ownNames } from './own-names';

const html = (sentence: string) => renderToStaticMarkup(ownNames(sentence));

describe('a person’s own names in Drashti’s sentences', () => {
  it('stand apart in “…”, each of them, without the marks', () => {
    expect(html('Delete “מילים Placeholder 2026!”?')).toBe('Delete “<bdi>מילים Placeholder 2026!</bdi>”?');
    expect(html('Move “A” after “ב”')).toBe('Move “<bdi>A</bdi>” after “<bdi>ב</bdi>”');
  });

  it('stand apart after a title’s colon, to its end', () => {
    expect(html('Trim: كلمات film: two.webm')).toBe('Trim: <bdi>كلمات film: two.webm</bdi>');
  });

  it('stand apart after a Samvat year: a calendar’s month and tithi', () => {
    expect(html('Samvat 1001, מילים words')).toBe('Samvat 1001, <bdi>מילים words</bdi>');
    expect(html('સંવત ૧૦૦૧, كلمات')).toBe('સંવત ૧૦૦૧, <bdi>كلمات</bdi>');
  });

  it('stand apart where a chat comes from, and each folder of a path', () => {
    expect(html('Chat from משה: a:')).toBe('Chat from <bdi>משה: a</bdi>:');
    expect(html('/Users/משה/a b.webm')).toBe('/<bdi>Users</bdi>/<bdi>משה</bdi>/<bdi>a b.webm</bdi>');
    expect(html('C:\\Films\\x.mp4')).toBe('C:\\<bdi>Films</bdi>\\<bdi>x.mp4</bdi>');
  });

  it('leave a sentence without a name, and what is no sentence, as they are', () => {
    expect(ownNames('Report a Problem')).toBe('Report a Problem');
    expect(html('The slides of “א”: not shown')).toBe('The slides of “<bdi>א</bdi>”: not shown');
    const node = <b>Placeholder</b>;
    expect(ownNames(node)).toBe(node);
  });
});
