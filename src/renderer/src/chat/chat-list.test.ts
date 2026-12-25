import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../../shared/words/contrast';
import { BUILT_IN } from '../../../shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/colours/approved-appearance';
import { OWN_SAMPLES } from '../../../shared/appearance/colours/own-samples.fixture';
import { inZone } from '../../../shared/appearance/colours/rules';
import { ZONES } from '../../../shared/appearance/colours/zones';
import { ChatList } from './ChatList';
import type { ChatRow } from './chat-view';

/*
 * The operator's chat list as it is drawn (QA23-CHAT-1): every word from a phone shown as words, never run as a page's
 * own (a message, a name or an emoji sequence that looks like HTML stays text), each message named for a screen
 * reader, and the operator's own on the right. Placeholder names and words only.
 */

const row = (over: Partial<ChatRow>): ChatRow => ({
  id: 'r1',
  mine: false,
  name: 'Placeholder A',
  sender: 'Placeholder A',
  time: '10:01',
  text: 'Placeholder words',
  ...over,
});

const render = (rows: ChatRow[]) => renderToStaticMarkup(createElement(ChatList, { rows }));

describe('the operator’s chat list', () => {
  it('shows a message and a name that look like HTML as words, never as the page’s own', () => {
    const html = render([
      row({
        name: '<img src=x onerror=alert(1)>',
        sender: '<img src=x onerror=alert(1)>',
        text: '<script>alert(1)</script><b>bold</b> &amp; 👍🏽',
      }),
    ]);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;&lt;b&gt;bold&lt;/b&gt; &amp;amp; 👍🏽');
  });

  it('is a log a screen reader follows, each message saying who sent it and when', () => {
    const html = render([row({}), row({ id: 'r2', mine: true, name: null, sender: 'You', text: 'Reply' })]);
    // The log is the list's box: the <ol> inside it keeps its list (and its items theirs) for a screen reader.
    expect(html).toMatch(/<div[^>]*role="log"[^>]*aria-label="Chat messages"[^>]*><ol/);
    expect(html).toContain('Placeholder A, 10:01:');
    expect(html).toContain('You, 10:01:');
  });

  it('puts the operator’s own on the right and others’ on the left, the name above others’ only', () => {
    const html = render([row({}), row({ id: 'r2', mine: true, name: null, sender: 'You', text: 'Reply' })]);
    expect(html).toMatch(/data-testid="chat-message"[^>]*data-mine="false"/);
    expect(html).toMatch(/data-testid="chat-message"[^>]*data-mine="true"/);
    expect(html.match(/data-testid="chat-sender"/g)).toHaveLength(1);
  });

  it('wraps long words rather than cutting them short', () => {
    const html = render([row({ text: 'x'.repeat(500) })]);
    expect(html).toContain('x'.repeat(500));
    expect(html).toContain('[overflow-wrap:anywhere]');
    expect(html).not.toContain('truncate');
  });
});

/*
 * A message's Delete (the bin beside its time) always there, faint, and fully shown under the pointer and with the
 * focus in its message (alpha.28, a28-ui-hidden item 3, option B). It was see-through until then: NVDA's and JAWS's
 * browse mode, which move no focus, read out a button nobody could see. Faint is a colour, never a fade: the quietest
 * words' colour (faint), which every appearance keeps at 4.5:1 on every surface (appearance/colours/rules.ts), above the 3:1 a
 * control needs (WCAG 1.4.11); in a contrast theme (forced colours) the system's own colour draws it whole.
 */
describe('a message’s Delete: always there, faint, fully shown under the pointer or with the focus', () => {
  const deleteClasses = () => {
    const html = renderToStaticMarkup(
      createElement(ChatList, { rows: [row({})], onDelete: () => undefined }),
    );
    const button = /<button\b[^>]*data-testid="chat-delete"[^>]*>/u.exec(html)?.[0];
    expect(button, 'the message’s Delete').toBeDefined();
    return (/\bclass="([^"]*)"/u.exec(button ?? '')?.[1] ?? '').split(/\s+/u);
  };

  it('is never see-through: no fade at rest or when shown, so a screen reader never reads out an unseen button', () => {
    expect(deleteClasses().filter((c) => /(^|:)(opacity|invisible|sr-only)/u.test(c))).toEqual([]);
  });

  it('rests in the faint colour, and comes up to muted under the pointer or with the focus in its message', () => {
    const classes = deleteClasses();
    expect(
      classes.filter((c) => /^text-(?!\[|xs|sm|base)/u.test(c)),
      'its one colour at rest',
    ).toEqual(['text-faint']);
    expect(classes).toEqual(
      expect.arrayContaining(['group-hover:text-muted', 'group-focus-within:text-muted']),
    );
    // Under the pointer itself, as before: the words' own colour on the pressed surface.
    expect(classes).toEqual(expect.arrayContaining(['hover:text-fg', 'hover:bg-panel-3']));
    // A contrast theme's own colours draw it: nothing keeps it out of forced colours.
    expect(classes.filter((c) => c.includes('forced-color-adjust'))).toEqual([]);
  });

  it('keeps 3:1 or more at rest on a message, in every appearance and every zone, light and dark', () => {
    const short: string[] = [];
    const every = [...BUILT_IN, ...OWN_SAMPLES, ...APPROVED_APPEARANCES_30];
    for (const a of every) {
      for (const drawn of [a, ...ZONES.map((z) => inZone(a, z))]) {
        // A message is panel-2; Follow the computer's Depth draws its cards on the zone's panel or panel-3.
        for (const surface of ['panel', 'panel-2', 'panel-3'] as const) {
          const ratio = contrastRatio(drawn.colours.faint, drawn.colours[surface]);
          if (ratio < 3) short.push(`${a.id} ${surface}: ${ratio.toFixed(2)}`);
        }
      }
    }
    expect(every.some((a) => a.base === 'light')).toBe(true);
    expect(short).toEqual([]);
  });
});
