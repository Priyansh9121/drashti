// Synthetic main-process work only: no windows, app launch, real library, network, or private data.
// Run through N/bin/heavy codex-a perf-main node scripts/perf-main-probe.mjs [--base=<sha>].
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serialize } from 'node:v8';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.ELECTRON_RUN_AS_NODE) {
  const run = spawnSync(require('electron'), [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  if (run.error) throw run.error;
  if (run.signal) console.error(`Probe stopped: ${run.signal}`);
  process.exit(run.status ?? 1);
}

const ts = require('typescript');
const base = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7);
// Compile only repository TypeScript on demand, outside the timed sections. A base reads committed bytes.
require.extensions['.ts'] = (module, file) => {
  const source = base
    ? execFileSync('git', ['show', `${base}:${relative(root, file)}`], { cwd: root, encoding: 'utf8' })
    : readFileSync(file, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2023,
      esModuleInterop: true,
    },
  });
  module._compile(compiled.outputText, file);
};

const { openDatabase } = require('../src/main/db/database.ts');
const { PresentationRepo, DbSlideSource } = require('../src/main/db/presentations.ts');
const { PlaylistRepo } = require('../src/main/db/playlists.ts');
const { SearchIndex } = require('../src/main/db/search.ts');
const { MediaRepo } = require('../src/main/db/media.ts');
const { fillLibrary, placeholderPresentation } = require('../src/main/db/testing/big-library.ts');
const { ShowEngine } = require('../src/main/engine/show-engine.ts');

function measure(name, run, count = 11) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const cpu = process.threadCpuUsage();
    const start = performance.now();
    run();
    const wall = performance.now() - start;
    const work = process.threadCpuUsage(cpu);
    samples.push({ wall, cpu: (work.user + work.system) / 1000 });
  }
  const values = (key) => samples.map((s) => s[key]).sort((a, b) => a - b);
  const wall = values('wall');
  const cpu = values('cpu');
  console.log(
    JSON.stringify({
      name,
      count,
      wallMedian: wall[Math.floor(count / 2)],
      wallMax: wall.at(-1),
      cpuMedian: cpu[Math.floor(count / 2)],
      samples,
    }),
  );
}

console.log(
  JSON.stringify({
    source: base ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    node: process.version,
    electron: process.versions.electron,
    platform: process.platform,
    arch: process.arch,
  }),
);
measure(
  'empty database open + migrations (memory; not usable-window startup)',
  () => openDatabase(':memory:').close(),
  5,
);
const db = openDatabase(':memory:');
try {
  const repo = new PresentationRepo(db);
  fillLibrary(db, 5000);
  measure('5000 presentation list + v8 serialization', () =>
    assert.equal(serialize(repo.list()).byteLength > 0, true),
  );
  console.log(JSON.stringify({ name: 'Library list payload', bytes: serialize(repo.list()).byteLength }));
  const search = new SearchIndex(db);
  measure('5000 presentation stale search rebuild (startup component)', () => search.rebuild(), 3);
  measure('5000 presentation title search + serialization', () => serialize(search.search('placeholder')));
  measure('5000 presentation text search + serialization', () => serialize(search.search('pankti 1234')));

  const seed = placeholderPresentation(repo.ensureLibrary('Probe'), 6001);
  seed.groups = [
    {
      name: 'Synthetic deck',
      slides: Array.from({ length: 1000 }, () => structuredClone(seed.groups[0].slides[0])),
    },
  ];
  const id = repo.insert(seed);
  const slides = new DbSlideSource(repo);
  measure('1000 slide presentation get + serialization', () => serialize(repo.get(id)));
  slides.order(id);
  measure('1000 slide warm play order', () => assert.equal(slides.order(id).slides.length, 1000));

  const lists = new PlaylistRepo(db);
  const playlistId = lists.createAtTop('Synthetic running order');
  const entries = repo
    .list()
    .slice(0, 1000)
    .map((p) => ({ kind: 'presentation', presentationId: p.id }));
  lists.addItems(playlistId, null, entries);
  measure('1000 playlist items + serialization', () => serialize(lists.itemsOf(playlistId)));
  measure('1000 playlist engine items', () => assert.equal(lists.playItems(playlistId).length, 1000));
  const media = new MediaRepo(db);
  measure('empty media list', () => media.list());

  let messages = 0;
  let bytes = 0;
  let readItems = 0;
  const engine = new ShowEngine(
    slides,
    {
      broadcast(message) {
        messages++;
        bytes += serialize(message).byteLength;
        for (let i = 0; i < 4; i++) serialize(message);
      },
    },
    Date.now,
    {
      items(key) {
        readItems++;
        return lists.playItems(key);
      },
      repeatAll: (key) => lists.playOptions(key).repeatAll,
      crossfadeMs: (key) => lists.playOptions(key).crossfadeMs ?? 0,
    },
    { schedule: () => () => undefined },
  );
  assert.equal(engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 }).ok, true);
  messages = 0;
  bytes = 0;
  measure('1000 slide Next + serialize to 4 synthetic targets', () =>
    assert.equal(engine.dispatch({ type: 'next' }).ok, true),
  );
  console.log(
    JSON.stringify({
      name: 'Next payloads',
      actions: 11,
      messages,
      bytes,
      readItems,
      snapshotBytes: serialize(engine.snapshot()).byteLength,
    }),
  );
  engine.dispose();
} finally {
  db.close();
}
