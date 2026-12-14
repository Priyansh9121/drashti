import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isLowerThirdAnimation } from '../../src/shared/lower-third-animations';
import { LOWER_THIRD_TEMPLATES } from '../../src/shared/lower-third-templates';
import { lowerThirdInputSchema, lowerThirdSchema } from '../../src/shared/lower-thirds';
import baseline from './ui29-lt-legacy-baseline.json';
import oracle from './ui29-lt-retier-oracle.json';

/** Saved values, not a frozen tier/animation engine: the latest owner explicitly authorizes retier and enhancement. */
describe('all108 genuine alpha28 saved template values remain usable', () => {
  it('ships placeholder-only default lines without changing any saved user words', () => {
    const placeholders = new Set([
      '',
      'Placeholder name',
      'Placeholder role',
      'Placeholder title',
      'Placeholder place',
      'Placeholder announcement',
      'નમૂના નામ',
      'નમૂના ભૂમિકા',
      'नमूना नाम',
      'नमूना भूमिका',
    ]);
    for (const template of LOWER_THIRD_TEMPLATES)
      for (const line of template.input.lines)
        expect(placeholders.has(line), `${template.id}: ${line}`).toBe(true);
  });
  it('pins the original108 unique saved inputs and Bottom’s exact source-classified retier receipt', () => {
    expect(baseline.baseline).toBe('d516cc4d0a39c50de81651aee58fbd55379af1d5');
    expect(baseline.rows).toHaveLength(108);
    expect(new Set(baseline.rows.map((r) => r.id)).size).toBe(108);
    expect(oracle.owner).toBe('bottom');
    expect(oracle.baseline).toBe(baseline.baseline);
    expect(oracle.rows.map((r) => r.id)).toEqual(baseline.rows.map((r) => r.id));
    expect(oracle.rows.filter((r) => r.newTier === 'standard').map((r) => r.id)).toEqual(['glass']);
    expect(oracle.rows.filter((r) => r.newTier === 'pro')).toHaveLength(101);
    expect(oracle.rows.filter((r) => r.newTier === 'max')).toHaveLength(6);
  });
  it.each(baseline.sources)('verifies the actual original blob: $file', ({ file, sha256 }) => {
    const original = execFileSync('git', ['show', `${baseline.baseline}:${file}`]);
    expect(createHash('sha256').update(original).digest('hex')).toBe(sha256);
  });
  it.each(baseline.rows)('$id still parses and retains its entire saved look/words/location', (row) => {
    const saved = lowerThirdInputSchema.parse(JSON.parse(JSON.stringify(row.savedInput)) as unknown);
    expect(saved).toEqual(row.savedInput);
    expect(isLowerThirdAnimation(saved.animation)).toBe(true);
    if (saved.outAnimation) expect(isLowerThirdAnimation(saved.outAnimation)).toBe(true);
    const current = LOWER_THIRD_TEMPLATES.find((t) => t.id === row.id);
    expect(current, 'no legacy template may disappear').toBeDefined();
    expect(current?.input.lines).toEqual(saved.lines);
    expect(current?.input.look).toEqual(saved.look);
    expect(current?.input.where).toBe(saved.where);
  });
  it.each(baseline.rows)(
    '$id retains user words, own logo, exit and duration in the real strict schemas',
    (row) => {
      const input = {
        ...row.savedInput,
        lines: ['User’s saved name', 'સાચવેલ નામ શ્રી સ્વામિનારાયણ', 'Saved role / line'],
        logo: { media: 'user-owned-picture-28', fit: 'contain' },
        seconds: 37,
        outAnimation: row.savedInput.animation,
      };
      const parsed = lowerThirdInputSchema.parse(JSON.parse(JSON.stringify(input)) as unknown);
      expect(parsed).toEqual(input);
      expect(lowerThirdSchema.parse({ id: `legacy-${row.id}`, ...parsed })).toEqual({
        id: `legacy-${row.id}`,
        ...input,
      });
    },
  );
});
