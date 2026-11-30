'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TASK = ROOT;
const APP = '${NOTES_ROOT}/wt/print-a25';
const AUDIT = '${DRASHTI_ROOT}/weekend-setup/audit/SETUP-CHECKLIST.md';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: APP, stdio: ['ignore', 'pipe', 'ignore'] });
const textOf = (...args) => git(...args).toString('utf8').trim();

function ownPath(relative) {
  const full = path.resolve(ROOT, relative);
  if (!full.startsWith(ROOT + path.sep)) throw new Error('Printout path escaped its external root');
  return full;
}

function write(relative, bytes) {
  const full = ownPath(relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const realParent = fs.realpathSync(path.dirname(full));
  const realRoot = fs.realpathSync(ROOT);
  if (realParent !== realRoot && !realParent.startsWith(realRoot + path.sep)) throw new Error('Printout directory escaped through a symlink');
  if (fs.existsSync(full) && fs.lstatSync(full).isSymbolicLink()) throw new Error('Printout target is a symlink');
  fs.writeFileSync(full, bytes);
  return full;
}

function pngSize(bytes) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(signature)) throw new Error('Reviewed image is not a PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function reviewedImage(asset) {
  if (!asset.approved || !/^[a-z0-9-]+\.png$/.test(asset.path)) throw new Error('Image approval is invalid');
  if (!/^reviews\/[a-z0-9_-]+-results\.json$/.test(asset.review_file)) throw new Error('Unexpected image review source');
  const reviewPath = path.join(TASK, asset.review_file);
  const reviewBytes = fs.readFileSync(reviewPath);
  const review = JSON.parse(reviewBytes);
  const rows = review.files ?? review.results ?? review.images;
  const row = rows?.find((item) => item.path === asset.path);
  if (!row || row.pass !== true || row.sha256 !== asset.sha256
      || typeof row.viewed_at_utc !== 'string' || !Number.isFinite(Date.parse(row.viewed_at_utc))) {
    throw new Error('Image lacks a matching passing individual review');
  }
  return { review_file: asset.review_file, review_sha256: sha(reviewBytes),
    viewed_at_utc: row.viewed_at_utc, capture_head: row.capture_head ?? review.capture_head ?? asset.capture_head };
}

function validateFacts(expectedHead) {
  const facts = JSON.parse(fs.readFileSync(ownPath('release-facts.json'), 'utf8'));
  if (!/^[a-f0-9]{40}$/.test(expectedHead ?? '') || facts.release !== '1.0.0-alpha.25'
      || facts.source_head !== expectedHead || facts.freeze_reviewed !== true
      || !Number.isSafeInteger(facts.engine_state) || facts.engine_state < 1
      || !Number.isSafeInteger(facts.latest_migration) || facts.latest_migration < 1) {
    throw new Error('REFUSED: alpha.25 release-facts.json needs the reviewed frozen head and verified schema numbers');
  }
  for (const relative of ['sources/quick.md', 'scripts/plan.md', 'sources/found.md']) {
    if (/<<|<PENDING/.test(fs.readFileSync(ownPath(relative), 'utf8'))) {
      throw new Error(`REFUSED: unresolved alpha.25 facts in ${relative}`);
    }
  }
  return facts;
}

/** Read committed sources only; every write stays inside this external printout tree. */
function prepare(expectedHead) {
  const facts = validateFacts(expectedHead);
  if (textOf('rev-parse', 'HEAD') !== expectedHead) throw new Error('The worktree is not at the requested final source head');
  if (textOf('branch', '--show-current') !== 's59-print-a25') throw new Error('The printout source branch must be s59-print-a25');
  const readGit = (relative) => git('show', `${expectedHead}:${relative}`);
  const packageJson = JSON.parse(readGit('package.json'));
  if (packageJson.version !== '1.0.0-alpha.25') throw new Error('The source is not alpha.25');
  const engine = readGit('src/shared/engine/state.ts').toString('utf8');
  const migrate = readGit('src/main/db/migrate.ts').toString('utf8');
  const version = Number(/export const ENGINE_STATE_VERSION = (\d+);/.exec(engine)?.[1]);
  const migrations = [...migrate.matchAll(/\{ version: (\d+), name:/g)].map((m) => Number(m[1]));
  if (version !== facts.engine_state || Math.max(...migrations) !== facts.latest_migration) throw new Error('The source includes a different release schema');

  const parserMeta = JSON.parse(fs.readFileSync(path.join(__dirname, 'markdown-bundle.json'), 'utf8'));
  if (sha(readGit('src/shared/markdown.ts')) !== parserMeta.source_sha256
      || sha(fs.readFileSync(path.join(__dirname, 'markdown.cjs'))) !== parserMeta.bundle_sha256) {
    throw new Error('The bundled parser does not match the final source');
  }
  const sources = {};
  const sourceHashes = {};
  for (const [key, relative] of Object.entries({ setup: 'docs/setup-day.md', parallel: 'docs/parallel-run.md',
    operator: 'docs/operator-guide.md', presenter: 'docs/presenter-guide.md' })) {
    const bytes = readGit(relative);
    sources[key] = write(`sources/frozen/${key}.md`, bytes);
    sourceHashes[relative] = { sha256: sha(bytes), bytes: bytes.length };
  }
  const localSources = { plan: path.join(__dirname, 'plan.md'), quick: ownPath('sources/quick.md'), found: ownPath('sources/found.md') };
  const externalHashes = {};
  for (const [key, file] of Object.entries(localSources)) {
    const bytes = fs.readFileSync(file);
    sources[key] = write(`sources/frozen/${key}.md`, bytes);
    externalHashes[key] = { sha256: sha(bytes), bytes: bytes.length };
  }
  const auditBytes = fs.readFileSync(AUDIT);
  sources.ops = write('sources/frozen/blank-operator-audit.md', auditBytes);
  externalHashes.blank_operator_audit = { sha256: sha(auditBytes), bytes: auditBytes.length, copies: 2 };

  const approvals = JSON.parse(fs.readFileSync(ownPath('approved-images.json'), 'utf8'));
  const images = [];
  const seen = new Set();
  for (const asset of approvals.images) {
    if (seen.has(asset.path)) throw new Error('Duplicate reviewed image');
    seen.add(asset.path);
    const review = reviewedImage(asset);
    const bytes = readGit(`docs/screenshots/${asset.path}`);
    const size = pngSize(bytes);
    if (sha(bytes) !== asset.sha256 || size.width !== asset.width || size.height !== asset.height) throw new Error('Final committed image differs from its passing review');
    const local = write(`images/${asset.path}`, bytes);
    images.push({ path: asset.path, sha256: asset.sha256, ...size, ...review, local_path: local });
  }
  if (textOf('rev-parse', 'HEAD') !== expectedHead) throw new Error('Source head changed while preparing the printout');
  const scriptNames = ['gen.cjs', 'print.cjs', 'freeze.cjs', 'check.cjs', 'markdown.cjs', 'markdown-bundle.json'];
  const recipeHashes = Object.fromEntries(scriptNames.map((name) => [name, sha(fs.readFileSync(path.join(__dirname, name)))]));
  const provenance = { source_head: expectedHead, source_tree: textOf('rev-parse', `${expectedHead}^{tree}`),
    release: packageJson.version, engine_state: version, latest_migration: Math.max(...migrations),
    source_files: sourceHashes, external_sources: externalHashes,
    release_facts: facts, parser: parserMeta, recipe_files: recipeHashes, images: images.map(({ local_path, ...asset }) => asset),
    font_policy: 'Original system Helvetica/Helvetica Neue/Arial family; no remote or newly acquired fonts. Inspect final embedded fonts and glyphs.',
    local_font_assets: [], prepared_at_utc: new Date().toISOString() };
  const integrity = [...Object.values(sources), ...images.map((image) => image.local_path),
    ...scriptNames.map((name) => path.join(__dirname, name)), ownPath('approved-images.json'), ownPath('release-facts.json'), ownPath('run.sh'), ownPath('readback.mjs')]
    .map((file) => ({ file, sha256: sha(fs.readFileSync(file)) }));
  write('work/provenance.json', JSON.stringify(provenance, null, 2) + '\n');
  return { sources, images, fonts: [], provenance, integrity };
}

function verify(context) {
  for (const item of context.integrity) {
    if (sha(fs.readFileSync(item.file)) !== item.sha256) throw new Error('Frozen printout input changed during printing');
  }
  if (textOf('rev-parse', 'HEAD') !== context.provenance.source_head) throw new Error('Source head changed during printing');
}

module.exports = { ROOT, prepare, verify, write, sha, validateFacts };
