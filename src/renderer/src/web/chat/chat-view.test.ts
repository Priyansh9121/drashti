import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../../../shared/chat';
import { ChatBannerView, ChatList, ChatNameForm, DeleteOwn, KEPT_WORDS, MIC_HINT } from './ChatView';

const ME = 'phone-me';
const AT = Date.UTC(2026, 10, 25, 8, 5);
const message = (id: string, from: { id: string; name: string }, text: string, at = AT): ChatMessage => ({
  id,
  at: new Date(at).toISOString(),
  from,
  text,
});
const clock = { locale: 'en-GB', timeZone: 'UTC' };
const list = (messages: ChatMessage[]) =>
  renderToStaticMarkup(createElement(ChatList, { messages, me: ME, clock }));

describe('the chat list, WhatsApp-style', () => {
  const other = { id: 'phone-other', name: 'Placeholder Volunteer' };
  const mine = { id: ME, name: 'Placeholder Me' };
  const html = list([
    message('1', other, 'Placeholder first message'),
    message('2', mine, 'Placeholder my answer 🙏', AT + 60_000),
    message('3', { id: 'operator', name: 'Placeholder Operator' }, 'Placeholder newest'),
  ]);

  it('shows the sender’s name above each message from someone else, and none above this phone’s own', () => {
    expect(html.match(/data-testid="chat-from"/gu)).toHaveLength(2);
    expect(html).toContain('Placeholder Volunteer');
    expect(html).toContain('Placeholder Operator');
    expect(html).not.toContain('Placeholder Me</');
  });

  it('puts this phone’s own messages on the right, others’ on the left', () => {
    const sides = [...html.matchAll(/data-testid="chat-message" data-own="(true|false)"/gu)].map((m) => m[1]);
    expect(sides).toEqual(['false', 'true', 'false']);
  });

  it('shows each message’s time in Drashti’s way of writing it, text and emoji, newest at the bottom', () => {
    expect(html).toContain('08:05');
    expect(html).toContain('08:06');
    expect(html).toContain('🙏');
    expect(html.indexOf('Placeholder first message')).toBeLessThan(html.indexOf('Placeholder newest'));
  });

  it('says plainly when there are no messages yet', () => {
    expect(list([])).toContain('No messages yet today.');
  });
});

describe('the operator’s messages, marked by who sent them, never by the name (a22-review-chat P-S3)', () => {
  const html = list([
    message('1', { id: 'operator', name: 'Operator' }, 'Placeholder from the computer'),
    message('2', { id: 'phone-x', name: 'Operator.' }, 'Placeholder from a phone with a look-alike name'),
  ]);
  it('gives the operator’s message a mark no name can give, and a look-alike name none', () => {
    const operator = /data-testid="chat-message" data-own="false" data-operator="true"/u;
    expect(html).toMatch(operator);
    expect(html.match(/data-operator="true"/gu)).toHaveLength(1);
    expect(html.match(/data-testid="chat-operator-mark"/gu)).toHaveLength(1);
    expect(html.indexOf('chat-operator-mark')).toBeLessThan(html.indexOf('Placeholder from the computer'));
  });
  it('marks it in the banner too', () => {
    const banner = renderToStaticMarkup(
      createElement(ChatBannerView, {
        message: message('1', { id: 'operator', name: 'Operator' }, 'Placeholder'),
        onOpen: () => undefined,
        onDismiss: () => undefined,
      }),
    );
    expect(banner).toContain('data-testid="chat-operator-mark"');
  });
});

describe('every word in the chat is shown as words, never run as HTML', () => {
  const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  const html = list([message('1', { id: 'x', name: `<b onclick="alert(3)">Placeholder</b>` }, hostile)]);

  it('escapes a message’s words and a sender’s name', () => {
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b ');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(html).toContain('&lt;b onclick=&quot;alert(3)&quot;&gt;Placeholder&lt;/b&gt;');
  });

  it('escapes them in the banner too', () => {
    const banner = renderToStaticMarkup(
      createElement(ChatBannerView, {
        message: message('1', { id: 'x', name: '<i>Placeholder</i>' }, hostile),
        onOpen: () => undefined,
        onDismiss: () => undefined,
      }),
    );
    expect(banner).not.toContain('<img');
    expect(banner).not.toContain('<i>');
    expect(banner).toContain('&lt;i&gt;Placeholder&lt;/i&gt;');
  });

  it('the chat’s code never writes HTML, asks for the microphone or uses the browser’s speech service', () => {
    const files = import.meta.glob<string>(['./*.ts', './*.tsx', '!./*.test.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(files)).toContain('./ChatView.tsx');
    for (const [file, code] of Object.entries(files)) {
      for (const banned of [
        'dangerouslySetInnerHTML',
        'innerHTML',
        'outerHTML',
        'insertAdjacentHTML',
        'getUserMedia',
        'SpeechRecognition',
        'speechSynthesis',
      ])
        expect(code, `${file} uses ${banned}`).not.toContain(banned);
    }
  });
});

describe('asking the name once, and the microphone hint', () => {
  it('asks for the name with a text box of 16 px or more (a phone zooms in on a smaller one)', () => {
    const html = renderToStaticMarkup(
      createElement(ChatNameForm, { onName: () => Promise.resolve(null), problem: null, initial: '' }),
    );
    expect(html).toContain('data-testid="chat-name"');
    expect(html).toContain('Your name in the chat');
    expect(html).toMatch(/data-testid="chat-name"[^>]*class="[^"]*text-lg/u);
  });

  it('tells the person to use the keyboard’s own microphone to speak', () => {
    expect(MIC_HINT).toBe('Tap 🎤 on your keyboard to speak');
  });
});

describe('the chat log on the computer, said plainly on the phone (alpha.27, security review sec10 S1)', () => {
  it('says before a person first writes that every message, deleted ones too, is kept on the Drashti computer', () => {
    expect(KEPT_WORDS.intro).toContain('Phones show today’s messages only');
    expect(KEPT_WORDS.intro).toContain(
      'every message, deleted ones too, is kept in a chat log on the Drashti computer',
    );
    expect(KEPT_WORDS.intro).not.toMatch(/today only\./u);
  });

  it('gives each of this phone’s own messages a Delete, named by its time; never another’s', () => {
    const html = list([
      message('1', { id: 'phone-other', name: 'Placeholder Volunteer' }, 'Placeholder theirs'),
      message('2', { id: ME, name: 'Placeholder Me' }, 'Placeholder mine', AT + 60_000),
    ]);
    expect(html.match(/data-testid="chat-delete"/gu)).toHaveLength(1);
    expect(html).toContain('aria-label="Delete your message of 8:06"');
  });

  it('Delete, and the question’s Delete and Keep, are the phone pages’ size: 16 px words, a 44 px tap (phone-fit)', () => {
    const buttons = (html: string) => [
      ...html.matchAll(/<button[^>]*data-testid="(chat-delete[a-z-]*)"[^>]*>/gu),
    ];
    const shut = buttons(list([message('1', { id: ME, name: 'Placeholder Me' }, 'Placeholder mine')]));
    const open = buttons(
      renderToStaticMarkup(
        createElement(DeleteOwn, { busy: false, when: '8:05', onDelete: () => undefined, asked: true }),
      ),
    );
    expect([...shut, ...open].map((m) => m[1])).toEqual(['chat-delete', 'chat-delete-yes', 'chat-delete-no']);
    for (const [button] of [...shut, ...open]) {
      // text-base is 16 px; min-h-11 is 44 px (lg's padding and words make each wider than that).
      expect(button).toMatch(/\btext-base\b/u);
      expect(button).toMatch(/\bmin-h-11\b/u);
      expect(button).not.toMatch(/\btext-(xs|sm)\b/u);
    }
  });

  it('asks before deleting, and says the message stays in the computer’s chat log', () => {
    const html = renderToStaticMarkup(
      createElement(DeleteOwn, { busy: false, when: '08:05', onDelete: () => undefined, asked: true }),
    );
    expect(html).toContain(KEPT_WORDS.deleteAsk);
    expect(html).toContain('It goes from every screen, but stays in the chat log on the Drashti computer.');
    expect(html).toContain('Keep');
  });
});
