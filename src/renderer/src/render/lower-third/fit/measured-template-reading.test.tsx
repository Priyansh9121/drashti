import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MeasuredTemplateReading29 } from './measured-template-reading';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
describe('native measured template reading surface', () => {
  it('keeps all three saved lines and the user logo above actual opaque reading grounds', () => {
    const design = TEMPLATE_DESIGNS_29[0];
    expect(design).toBeDefined();
    if (!design) return;
    const look = design.template.input.look;
    const markup = renderToStaticMarkup(
      <MeasuredTemplateReading29
        scene={design.scene}
        lines={['My name', 'મારી ભૂમિકા', 'Third saved line']}
        look={look}
        originalLook={look}
        canvas={{ width: 1280, height: 720 }}
        reference={{ width: design.scene.width, height: design.scene.height }}
        userLogo={<span data-user-logo="true" />}
      />,
    );
    expect(markup).toContain('My name');
    expect(markup).toContain('મારી ભૂમિકા');
    expect(markup).toContain('Third saved line');
    expect(markup.match(/data-lt29-role="words"/gu)).toHaveLength(3);
    expect(markup).toContain('data-lt29-role="ground"');
    expect(markup).toContain('data-user-logo="true"');
  });
});
