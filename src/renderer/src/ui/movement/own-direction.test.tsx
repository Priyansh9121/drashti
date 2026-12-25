import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Textarea, TextInput } from '../panels/Field';

/*
 * Hebrew and Arabic go from the right wherever a person writes them or reads what another person wrote (alpha.31): with
 * the window's own direction, "שלום לכולם!" had its "!" at the wrong end in the chat and as it was typed. The lists and
 * the timers are read in tests/rules/look/colours-and-movement/own-direction.test.ts.
 */

describe('words go the way they are written', () => {
  it('as they are typed, in one line and in many', () => {
    expect(renderToStaticMarkup(<TextInput defaultValue="שלום" />)).toContain('dir="auto"');
    expect(renderToStaticMarkup(<Textarea defaultValue="שלום" />)).toContain('dir="auto"');
    // A field that is always one way still says so itself.
    expect(renderToStaticMarkup(<TextInput dir="ltr" />)).toContain('dir="ltr"');
  });
});
