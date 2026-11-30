'use strict';
// html.cjs <out dir> <plan.md> <quick.md> <alpha25 print-result.json> [setup.md]: the plan's, the quick sheet's (and setup-day's) HTML exactly as
// gen.cjs makes it for the print (the same CSS and Markdown parser), WITHOUT freeze.cjs: nothing is read from app/ or
// the kit, and nothing is written but <out dir>/{plan,quick,setup}.html. For tools/measure (h-kit, Session 59).
const fs = require('fs');
const path = require('path');
const gen = require(path.join(__dirname, '..', 'scripts', 'gen.cjs'));
// A final measured alpha.25 map is explicit input; no alpha.24 trial ranges are inherited.
const [out, plan, quick, mapFile, setup] = process.argv.slice(2);
if (!out || !plan || !quick || !mapFile) {
  throw new Error('usage: node html.cjs <out dir> <plan.md> <quick.md> <alpha25 print-result.json> [setup.md]');
}
const result = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
const facts = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'release-facts.json'), 'utf8'));
if (result.release !== '1.0.0-alpha.25' || result.mode !== 'assembled'
    || !/^[a-f0-9]{40}$/.test(result.source_head ?? '') || result.source_head !== facts.source_head
    || facts.freeze_reviewed !== true || !Number.isSafeInteger(result.total) || result.total < 1) {
  throw new Error('REFUSED: supply the actual assembled alpha.25 page map at the reviewed frozen head');
}
const pages = result.pages;
for (const key of ['plan', 'setup', 'ops1', 'ops2', 'keys', 'quick', 'found']) {
  if (!Array.isArray(result.map?.[key]) || result.map[key].length !== 2
      || !result.map[key].every(v => Number.isSafeInteger(v) && v > 0 && v <= result.total)) {
    throw new Error(`REFUSED: invalid alpha.25 range for ${key}`);
  }
  const [a, b] = result.map[key];
  if (b < a || pages?.[key] !== (a === b ? `page ${a}` : `pages ${a} to ${b}`)) {
    throw new Error(`REFUSED: alpha.25 page words differ from map for ${key}`);
  }
}
for (const file of [plan, quick, setup].filter(Boolean)) {
  if (/<<|<PENDING/.test(fs.readFileSync(file, 'utf8'))) {
    throw new Error('REFUSED: unresolved alpha.25 source facts');
  }
}
gen.configure({ sources: { plan, quick, setup }, images: [] });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'plan.html'), gen.page([gen.parts.plan(pages)]));
fs.writeFileSync(path.join(out, 'quick.html'), gen.page([gen.parts.quick()]));
if (setup) fs.writeFileSync(path.join(out, 'setup.html'), gen.page([gen.parts.setup()]));
console.log('html written to ' + out);
