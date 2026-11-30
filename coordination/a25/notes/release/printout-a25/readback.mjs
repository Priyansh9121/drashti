// readback.mjs <pdf>: the alpha.25 printout read back (Session 59's, moved on in Session 60; S57's tools/check-pdf.sh
// went with /private/tmp):
// its pages (A4), every footer "Drashti setup weekend · page N of M", each part's first words on a page of its own, and
// nothing private in its words: no @, gmail, link, token-like string, owner's name or place. Prints the page map.
import { readFileSync } from 'node:fs';
const pdfjs = await import('${APP_ROOT}/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const file = process.argv[2];
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), useSystemFonts: false, disableFontFace: true }).promise;
const n = doc.numPages;
const pages = [];
let bad = 0;
const fail = (why) => { bad++; console.log(`FAIL ${why}`); };
for (let i = 1; i <= n; i++) {
  const page = await doc.getPage(i);
  const [, , w, h] = page.view;
  if (Math.abs(w - 595.28) > 1.5 || Math.abs(h - 841.89) > 1.5) fail(`page ${i} is not A4 (${w} x ${h})`);
  const text = (await page.getTextContent()).items.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
  pages.push(text);
  if (!text.includes(`Drashti setup weekend · page ${i} of ${n}`)) fail(`page ${i}'s footer`);
}
const all = pages.join('\n');
for (const [what, re] of [
  ['an @', /@/], ['a Gmail address', /gmail\.com/i], ['a link', /https?:\/\/|www\./i], ['a token-like string', /\b[A-Za-z0-9_-]{32,}\b/],
  ['the owner’s name', /priyansh|ranpura|soni/i], ['IMG_', /IMG_/], ['Swamishri', /swamishri/i],
]) if (re.test(all)) fail(`the words hold ${what}`);
const firsts = [
  ['plan', 'Drashti: the setup weekend'], ['setup', 'Setup day'], ['ops copy 1', 'Part 3, copy 1 of 2'], ['ops copy 2', 'Part 3, copy 2 of 2'], ['keys', 'Keys at a glance'],
  ['quick', 'Alpha.25'], ['found', 'What we found'],
];
const map = [];
for (const [part, words] of firsts) {
  // After the plan's own pages (it names every part on page 1): where each part's own heading starts a page.
  const at = part === 'plan' ? 0 : pages.findIndex((t, i) => i >= 3 && t.startsWith(words));
  if (at < 0) fail(`no page starts the ${part} (${words})`); else map.push(`${part} p${at + 1}`);
}
// The quick sheet is one page (the sheet the operators carry): the page after it is blank or What we found.
const quickAt = pages.findIndex((t, i) => i >= 3 && t.startsWith('Alpha.25'));
if (quickAt >= 0) {
  const next = pages[quickAt + 1] ?? '';
  if (!next.startsWith('This page is left blank on purpose') && !next.startsWith('What we found'))
    fail(`the quick sheet runs onto page ${quickAt + 2}`);
}
const blank = pages.map((t, i) => [i + 1, t.replace(/Drashti setup weekend · page \d+ of \d+/, '').trim()]).filter(([, t]) => t === '' || t.startsWith('This page is left blank on purpose')).map(([i]) => i);
console.log(`pages ${n}; the map: ${map.join(', ')}; blank pages: ${blank.join(', ') || 'none'}`);
console.log(bad === 0 ? 'READ BACK: all checks passed' : `READ BACK: ${bad} failed`);
process.exit(bad === 0 ? 0 : 1);
