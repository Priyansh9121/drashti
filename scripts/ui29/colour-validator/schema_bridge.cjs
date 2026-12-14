/* Consume piece 4's actual strict TypeScript parsers using existing local build dependencies. */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const root = path.resolve(__dirname, '../../..');
const sharedRequire = Module.createRequire('/Users/priyanshranpura/Desktop/Drashti/app/package.json');
try {
  const esbuild = sharedRequire('esbuild');
  const built = esbuild.buildSync({
    stdin: {
      contents:
        "export { parseDraftCombination, parseDraftCandidateCatalogue, parseDraftCatalogue } from './draft-combination-schema'; export { coreSurfaceBasis } from './core-surface-basis'; export { CORE_COMBINATIONS } from './combination-manifest';",
      resolveDir: path.join(root, 'src/shared/appearance'),
      loader: 'ts',
      sourcefile: 'ui29-shared-source.ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
    nodePaths: ['/Users/priyanshranpura/Desktop/Drashti/app/node_modules'],
  });
  const compiled = new Module(path.join(__dirname, 'strict-schema-in-memory.cjs'));
  compiled.paths = Module._nodeModulePaths(root);
  compiled._compile(built.outputFiles[0].text, compiled.id);
  const methods = {
    analysis: 'parseDraftCandidateCatalogue',
    promoted: 'parseDraftCatalogue',
    candidate: 'parseDraftCombination',
    'core-basis': 'coreSurfaceBasis',
    'core-bases': 'coreSurfaceBasis',
  };
  const method = methods[process.argv[2]];
  if (!method) throw new Error('Unknown schema stage.');
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const value =
    process.argv[2] === 'core-bases'
      ? compiled.exports.CORE_COMBINATIONS.map((core) => compiled.exports[method](input.arrangement, core.id))
      : process.argv[2] === 'core-basis'
        ? compiled.exports[method](input.arrangement, input.id)
        : compiled.exports[method](input);
  process.stdout.write(JSON.stringify({ ok: true, value }));
} catch (error) {
  process.stdout.write(
    JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
  process.exitCode = 1;
}
