import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NativeVectorOrnament29 } from './native-vector-ornament-29';
describe('native ornaments behind protected words', () => {
  it('draws exact seekable curves with no media or text node', () => {
    const markup = renderToStaticMarkup(<NativeVectorOrnament29 kind="wave" />);
    expect(markup).toContain('data-lt-native-vector="wave"');
    expect(markup).toContain('z-index:0');
    expect(markup).toContain('preserveAspectRatio="none"');
    expect(markup).toContain('pathLength="1"');
    expect(markup).not.toMatch(/<(?:text|image|foreignObject|canvas)\b/);
  });
  it('renders no node or resource when Reduced is active', () => {
    expect(renderToStaticMarkup(<NativeVectorOrnament29 kind="thread" reduced />)).toBe('');
  });
});
