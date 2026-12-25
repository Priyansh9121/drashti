import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthoredLowerThirdScene29 } from './authored-lower-third-scene';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { templateSceneFrame29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
describe('authored lower third scene assembly', () => {
  it('renders authored structure and three editable native lines instead of a generic box', () => {
    const design = TEMPLATE_DESIGNS_29[0];
    expect(design).toBeDefined();
    if (!design) return;
    const frame = templateSceneFrame29(design, 'in', 600, {
      tier: 'standard',
      movement: 'bold',
      drawing: 'tiered',
    });
    expect(frame).not.toBeNull();
    if (!frame) return;
    const input = { ...design.template.input, lines: ['Saved name', 'મારી ભૂમિકા', 'Third saved line'] };
    const markup = renderToStaticMarkup(
      <AuthoredLowerThirdScene29
        design={design}
        input={input}
        canvas={{ width: 1920, height: 1080 }}
        frame={frame}
        userLogo={<span data-user-logo="true" />}
      />,
    );
    expect(markup).toContain(`data-lt-authored-scene="${design.id}"`);
    expect(markup).toContain('data-lt29-ornaments=""');
    expect(markup).toContain('scale(1.5, 1.5)');
    expect(markup).toContain('Saved name');
    expect(markup).toContain('મારી ભૂમિકા');
    expect(markup).toContain('Third saved line');
    expect(markup).toContain('data-user-logo="true"');
  });
});
