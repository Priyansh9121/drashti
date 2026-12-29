import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PictureBox, useListPicture } from './Near';

function Picture({ sync = false }: { sync?: boolean }) {
  const given = useListPicture();
  return <img alt="" {...given('placeholder.png', sync ? 'sync' : undefined)} />;
}

describe('a picture', () => {
  it('in no list is asked for at once, decoded as it was told to be', () => {
    expect(renderToStaticMarkup(<Picture />)).toContain('<img alt="" src="placeholder.png"/>');
    expect(renderToStaticMarkup(<Picture sync />)).toContain(
      '<img alt="" decoding="sync" src="placeholder.png"/>',
    );
  });

  it('in a list is not asked for before its box says it is near, and the words beside it are there', () => {
    const html = renderToStaticMarkup(
      <PictureBox className="placeholder">
        Placeholder words
        <Picture />
      </PictureBox>,
    );
    expect(html).toBe('<span class="placeholder">Placeholder words<img alt="" decoding="async"/></span>');
  });
});
