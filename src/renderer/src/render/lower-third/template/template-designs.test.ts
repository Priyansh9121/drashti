import { describe, expect, it } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-data';
import { loadedTemplateDesign29, loadTemplateDesigns29 } from './template-designs';

describe('the template designs for the screens, loaded on first need', () => {
  it('has none before loading, then each template by its style, and one load for every caller', async () => {
    const first = TEMPLATE_DESIGNS_29[0];
    if (!first) throw new Error('Expected a template design');
    expect(loadedTemplateDesign29(first.template.input.look.style)).toBeUndefined();
    const [a, b] = await Promise.all([loadTemplateDesigns29(), loadTemplateDesigns29()]);
    expect(a).toBe(b);
    for (const design of TEMPLATE_DESIGNS_29)
      expect(loadedTemplateDesign29(design.template.input.look.style), design.id).toBe(design);
    expect(loadedTemplateDesign29('box')).toBeUndefined();
    expect(loadedTemplateDesign29(undefined)).toBeUndefined();
  });
});
