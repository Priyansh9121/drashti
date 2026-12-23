import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Textarea, TextInput } from './Field';

/*
 * Hebrew and Arabic go from the right wherever a person writes them or reads what another person wrote (alpha.31): with
 * the window's own direction, "שלום לכולם!" had its "!" at the wrong end in the chat and as it was typed.
 */
const source = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

describe('words go the way they are written', () => {
  it('on one line, in every list', () => {
    expect(source('styles/app.css')).toMatch(
      /\.truncate,[^{}]*\[data-testid='live-text'\] \{\s*unicode-bidi: plaintext;\s*text-align: -webkit-match-parent;/u,
    );
  });

  it('as they are typed, in one line and in many', () => {
    expect(renderToStaticMarkup(<TextInput defaultValue="שלום" />)).toContain('dir="auto"');
    expect(renderToStaticMarkup(<Textarea defaultValue="שלום" />)).toContain('dir="auto"');
    // A field that is always one way still says so itself.
    expect(renderToStaticMarkup(<TextInput dir="ltr" />)).toContain('dir="ltr"');
  });

  it('in the chat: the operator’s list and its pop, the phone’s list, its banner and the box to type in', () => {
    const near = (path: string, mark: string) => {
      const text = source(path);
      const at = text.indexOf(mark);
      expect(at, `${path}: ${mark}`).toBeGreaterThan(0);
      return text.slice(Math.max(0, at - 160), at + 160);
    };
    for (const [path, mark] of [
      ['chat/ChatList.tsx', 'data-testid="chat-text"'],
      ['chat/ChatPop.tsx', 'data-testid="chat-pop-text"'],
      ['web/chat/ChatView.tsx', 'data-testid="chat-text"'],
      ['web/chat/ChatView.tsx', 'maxLength={CHAT_TEXT_MAX}'],
      ['web/chat/ChatView.tsx', 'block truncate text-base text-muted'],
    ] as const)
      expect(near(path, mark), `${path}: ${mark}`).toContain('dir="auto"');
  });

  it('over a timer and at its end, on a slide’s timer, and in the phone’s notes', () => {
    const timer = source('render/AudienceTimer.tsx');
    // The words over it, the message at its end, and the span an animation lays both on.
    expect(timer.match(/\.\.\.OWN_DIRECTION,/gu)).toHaveLength(3);
    expect(timer).toMatch(
      /<span style=\{\{ \.\.\.OWN_DIRECTION, position: 'relative', display: 'inline-block'/u,
    );
    expect(source('render/TimerElementView.tsx')).toContain('data-timer-message="" dir="auto"');
    expect(source('web/remote/RemoteApp.tsx').match(/dir="auto"/gu)).toHaveLength(2);
  });
});
