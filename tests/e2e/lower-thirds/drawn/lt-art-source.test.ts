import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { motionPieces } from '../../../../src/shared/lower-thirds/templates/lower-third-styles';
import { lowerThirdInputSchema } from '../../../../src/shared/lower-thirds/lower-thirds';
import { ltSourceClosure } from './lt-art-source';
import symbols from '../ui29-lt-symbol-baseline.json';
import procedural from './ui29-lt-procedural-art-baseline.json';
import savedBaseline from './ui29-lt-legacy-baseline.json';

const root = process.cwd();
const entries = [
  'src/renderer/src/render/lower-third/LowerThirdView.tsx',
  'src/shared/lower-thirds/templates/lower-third-templates.ts',
  'src/shared/lower-thirds/lower-third.ts',
];
describe('known symbol-bearing art cannot remain reachable in a shipped lower third', () => {
  it('audits the actual drawing, shared geometry and baked-clip imports, not just filenames', () => {
    const closure = ltSourceClosure(root, entries);
    expect(closure.missing).toEqual([]);
    for (const file of [
      ...entries,
      'src/renderer/src/render/lower-third/max/max-light.ts',
      'src/shared/lower-thirds/designs/lower-third-motions-more.ts',
    ])
      expect(closure.files).toContain(file);
  });
  it('rejects the actual symbol-bearing bytes even if an asset is renamed', () => {
    const closure = ltSourceClosure(root, entries);
    const forbidden = new Map(symbols.assets.map((asset) => [asset.sha256, asset]));
    const found = closure.files.flatMap((file) => {
      const hash = createHash('sha256')
        .update(readFileSync(join(root, file)))
        .digest('hex');
      const original = forbidden.get(hash);
      return original
        ? [{ reachableFile: file, symbol: original.symbol, generator: original.generator, sha256: hash }]
        : [];
    });
    expect(
      found,
      'Rework the reachable scene/asset; preserve saved IDs, user words and own logo. Removing this gate or renaming the file is not a fix.',
    ).toEqual([]);
  });
  it.each(procedural.programs)(
    '$motion must replace its actual object-shaped procedural geometry',
    (program) => {
      const saved = savedBaseline.rows.find((row) => row.id === program.template);
      expect(saved).toBeDefined();
      if (!saved) throw new Error('Missing original source input');
      const input = lowerThirdInputSchema.parse(saved.savedInput);
      if (!input.look.motion) throw new Error('Missing original motion key');
      expect(input.look.motion).toBe(program.motion);
      const geometry = (pieces: readonly Record<string, unknown>[]) =>
        pieces.map((piece) =>
          Object.fromEntries(
            Object.entries(piece).filter(([key]) => !['background', 'color', 'opacity'].includes(key)),
          ),
        );
      const current = motionPieces(input.look.motion, input.look);
      expect(
        geometry(current),
        'Changing colour/opacity alone cannot remove the recorded petal/flower/lantern contour. Full semantic art review is also required.',
      ).not.toEqual(geometry(program.originalPieces));
    },
  );
});
