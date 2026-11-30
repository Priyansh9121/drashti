'use strict';
// Light preparation/preflight only. Does not launch Electron or write HTML/PDF.
const assert = require('assert/strict');
const fs = require('fs');
const { parseMarkdown, inlineText } = require('./markdown.cjs');
const gen = require('./gen.cjs');
const freeze = require('./freeze.cjs');
const argument = process.argv.find((value) => value.startsWith('--source-head='));
const context = freeze.prepare(argument?.slice('--source-head='.length));
gen.configure(context);
let passed = 0;
const names = [];
const check = (name, run) => { run(); passed++; names.push(name); console.log(`ok ${name}`); };
const keys = gen.keysSection();
check('current editor key rows remain in one parsed table', () => {
  const blocks = parseMarkdown(keys);
  const marker = blocks.findIndex((b) => b.kind === 'paragraph' && inlineText(b.children).trim() === 'In the slide editor:');
  assert.ok(marker >= 0);
  const table = blocks[marker + 1];
  assert.equal(table?.kind, 'table');
  const names = table.rows.map((row) => inlineText(row.cells[0]));
  assert.ok(names.includes('Alt (while dragging)'));
  assert.ok(names.includes('Shift (while dragging a corner or the turn handle)'));
});
check('all seven print registry entries render explicitly', () => {
  const ranges = {plan:'pages 1 to 2',setup:'pages 3 to 4',ops1:'page 5',ops2:'page 7',keys:'page 9',quick:'pages 11 to 14',found:'page 15'};
  for (const key of ['plan','setup','keys','quick','found']) assert.ok(gen.parts[key](ranges).startsWith('<section'));
  assert.match(gen.parts.ops(1), /copy 1 of 2/);
  assert.match(gen.parts.ops(2), /copy 2 of 2/);
});
check('the quick sheet has no pictures', () => {
  const html = gen.parts.quick();
  assert.equal((html.match(/<img /g) ?? []).length, 0);
  assert.equal((html.match(/width="\d+" height="\d+"/g) ?? []).length, 0);
  assert.ok(context.images.every((image) => image.width > 0 && image.height > 0));
});
check('the alpha.25 quick sheet is one source sheet', () => {
  assert.equal((gen.parts.quick().match(/class="quick-sheet"/g) ?? []).length, 1);
});
check('remote and traversal image references are rejected', () => {
  for (const src of ['https://example.invalid/picture.png','file:///private/example.png','images/../example.png']) {
    assert.throws(() => gen.render(`![Placeholder](${src})`), /allowlist/);
  }
});
check('with no approved picture, any picture reference is refused', () => {
  assert.throws(() => gen.render('![Placeholder](images/operator-1280x720.png)'), /allowlist/);
});
check('an inline picture reference is refused too', () => {
  assert.throws(() => gen.render('Before ![Placeholder](images/operator-1280x720.png) after.'), /allowlist/);
});
check('final findings form has five blank writing rows', () => {
  const blocks = parseMarkdown(fs.readFileSync(context.sources.found, 'utf8'));
  const table = blocks.find((block) => block.kind === 'table');
  assert.equal(table?.rows.length, 5);
  assert.ok(table.rows.every((row) => row.cells.every((cell) => inlineText(cell).trim() === '')));
});
check('plan has current version and all seven page placeholders', () => {
  const text = fs.readFileSync(context.sources.plan, 'utf8');
  assert.ok(text.includes('1.0.0-alpha.25'));
  for (const old of ['alpha.13', 'alpha.14', 'alpha.15', 'alpha.16', 'alpha.17', 'alpha.18', 'alpha.19', 'alpha.20', 'alpha.21', 'alpha.22', 'alpha.23', 'alpha.24']) assert.ok(!text.includes(old), old);
  for (const key of ['plan','setup','ops1','ops2','keys','quick','found']) assert.ok(text.includes(`{{${key}}}`));
});
check('generated page has no script or remote image source', () => {
  const html = gen.page([gen.parts.quick()]);
  assert.ok(!html.includes('<script'));
  assert.ok(!/<img[^>]+src="https?:/.test(html));
  assert.ok(html.includes("connect-src 'none'"));
});
freeze.verify(context);
const result = {kind:'external_printout_preflight',preflight_passed:passed,failed:0,checks:names,
  source_head:context.provenance.source_head,images:context.images.length,native_or_pdf_run:false,
  completed_at_utc:new Date().toISOString()};
freeze.write('work/preflight-result.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
