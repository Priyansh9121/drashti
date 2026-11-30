'use strict';
// The setup-weekend printout's HTML: each source read with Drashti's own Markdown parser (markdown.cjs,
// bundled from app/src/shared/markdown.ts), its tree turned into HTML here, with the page CSS.
const fs = require('fs');
const { pathToFileURL } = require('url');
const { parseMarkdown, inlineText } = require('./markdown.cjs');

let SRC = null;
let images = new Map();

/** Only frozen local snapshots and previously reviewed PNGs enter the renderer. */
function configure(context) {
  SRC = context.sources;
  images = new Map(context.images.map((image) => [`images/${image.path}`, image]));
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- words ------------------------------------------------------------------------------------------

/** A run of text; a tick box character gets the larger symbol size the old printout gave it. */
const text = (s) => esc(s).replace(/☐/g, '<span class="tick">☐</span>');

function imageTag(node) {
  const asset = images.get(node.src);
  if (!asset) throw new Error('An image is outside the reviewed local allowlist');
  const url = pathToFileURL(asset.local_path).href;
  const phone = asset.width < asset.height ? ' phone' : '';
  return `<img class="guide-image${phone}" src="${esc(url)}" alt="${esc(node.alt)}" width="${asset.width}" height="${asset.height}">`;
}

function inl(nodes) {
  return nodes
    .map((n) => {
      if (n.kind === 'text') return text(n.text);
      if (n.kind === 'strong') return `<strong>${inl(n.children)}</strong>`;
      if (n.kind === 'code') return `<code>${esc(n.text)}</code>`;
      if (n.kind === 'image') return imageTag(n);
      throw new Error('Unsupported Markdown inline kind');
    })
    .join('');
}

// ---- blocks -----------------------------------------------------------------------------------------

/** Column widths (%) for the fill-in tables, by their header, as the old printout had them. */
function widthsFor(head, ncols) {
  const h = head.map(inlineText).join('|');
  if (h === 'What|Main|Node / second computer') return [40, 30, 30];
  if (h === '|' || h === 'Question|Answer') return [50, 50];
  if (h === 'What it does|Key you press|Who uses it|Which computer') return [31, 23, 23, 23];
  if (h.startsWith('#|')) return [5, ...Array(ncols - 1).fill(95 / (ncols - 1))];
  if (h === 'Key|What it does') return [30, 70];
  if (h === 'What happened|Which computer / role|What was on the screens|When|Next action') return [24, 18, 24, 10, 24];
  return null;
}

const hasImage = (nodes) => nodes.some((n) => n.kind === 'image' || (n.kind === 'strong' && hasImage(n.children)));

/** A table's alignments from its rule line in the source (the parser keeps none). */
function alignsFor(src, block, ncols) {
  const rule = (src[block.line] ?? '').trim().replace(/^\|/, '').replace(/\|$/, '');
  const out = rule.split('|').map((c) => {
    const t = c.trim();
    if (t.startsWith(':') && t.endsWith(':')) return 'center';
    if (t.endsWith(':')) return 'right';
    return '';
  });
  while (out.length < ncols) out.push('');
  return out;
}

function table(b, src) {
  const ncols = Math.max(b.head.length, ...b.rows.map((r) => r.cells.length));
  const headEmpty = b.head.every((c) => inlineText(c).trim() === '');
  const fill = b.rows.some((r) => r.cells.some((c) => inlineText(c).trim() === ''));
  const ticks = b.rows.some((r) => r.cells.some((c) => inlineText(c).trim() === '☐'));
  const pictures = b.rows.some((r) => r.cells.some(hasImage));
  const tableTextLength = b.rows.reduce((sum, row) => sum + row.cells.reduce((n, cell) => n + inlineText(cell).length, 0), 0);
  const long = !pictures && (b.rows.length > 10 || tableTextLength > 2000);
  const widths = widthsFor(b.head, ncols);
  const aligns = alignsFor(src, b, ncols);
  const cls = ['md', fill ? 'fill' : 'ref', ticks ? 'ticks' : '', ncols >= 6 ? 'wide' : '', pictures ? 'pictures' : '', long ? 'long' : ''].filter(Boolean).join(' ');
  let h = `<table class="${cls}"${widths ? ' style="table-layout:fixed"' : ''}>`;
  if (widths) h += '<colgroup>' + widths.map((w) => `<col style="width:${w}%">`).join('') + '</colgroup>';
  const al = (i) => (aligns[i] ? ` style="text-align:${aligns[i]}"` : '');
  if (!headEmpty) h += '<thead><tr>' + b.head.map((c, i) => `<th${al(i)}>${inl(c)}</th>`).join('') + '</tr></thead>';
  h += '<tbody>';
  for (const [index, r] of b.rows.entries()) {
    // Keep a small final group together so a long writing table does not end with one isolated row.
    if (long && index === b.rows.length - 3) h += '</tbody><tbody class="table-tail">';
    const cells = [...r.cells];
    while (cells.length < ncols) cells.push([]);
    const keepNext = long && index >= b.rows.length - 3 && index < b.rows.length - 1;
    h += `<tr${keepNext ? ' class="row-with-next"' : ''}>` + cells.map((c, i) => `<td${al(i)}>${inl(c)}</td>`).join('') + '</tr>';
  }
  return h + '</tbody></table>';
}

function list(b, src) {
  const tasks = b.items.some((it) => it.task);
  const tag = b.ordered ? 'ol' : 'ul';
  const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : '';
  let h = `<${tag}${start}${tasks ? ' class="tasks"' : ''}>`;
  for (const it of b.items) {
    const box = it.task ? `<span class="box">${it.task === 'done' ? '☑' : '☐'}</span>` : '';
    // A tight item: its first paragraph's words sit in the item itself, as a browser shows a tight list.
    const [first, ...rest] = it.blocks;
    const inner =
      first && first.kind === 'paragraph'
        ? inl(first.children) + blocks(rest, src)
        : blocks(it.blocks, src);
    h += `<li${it.task ? ' class="task"' : ''}>${box}${inner}</li>`;
  }
  return h + `</${tag}>`;
}

function blocks(bs, src, opts = {}) {
  let h = '';
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.kind === 'heading') {
      const level = Math.max(1, b.level - (opts.promote ?? 0));
      h += `<h${level}>${inl(b.children)}</h${level}>`;
    } else if (b.kind === 'paragraph') {
      if (b.children.length === 1 && b.children[0].kind === 'image') {
        h += `<figure>${imageTag(b.children[0])}<figcaption>${esc(b.children[0].alt)}</figcaption></figure>`;
        continue;
      }
      const words = inlineText(b.children).trim();
      if (words === 'Date:') {
        h += `<p class="date">${inl(b.children)} <span class="line" style="width:305px"></span></p>`;
        continue;
      }
      // Keep a table lead with its header/first row, without making a long table indivisible.
      const next = bs[i + 1];
      if (next && next.kind === 'table') {
        h += `<p class="keep-next">${inl(b.children)}</p>${table(next, src)}`;
        i++;
      } else if (next && next.kind === 'list') {
        // h2 -> lead -> list -> first item forms an avoid-break chain, not a whole-list wrapper.
        h += `<p class="keep-next">${inl(b.children)}</p>`;
      } else if (next && next.kind === 'rule' && isFillRule(src, next)) {
        let j = i + 1;
        let lines = '';
        while (bs[j] && bs[j].kind === 'rule' && isFillRule(src, bs[j])) {
          lines += '<div class="writeline"></div>';
          j++;
        }
        h += `<div class="keep"><p>${inl(b.children)}</p>${lines}</div>`;
        i = j - 1;
      } else h += `<p>${inl(b.children)}</p>`;
    } else if (b.kind === 'list') h += list(b, src);
    else if (b.kind === 'table') h += table(b, src);
    else if (b.kind === 'rule') h += isFillRule(src, b) ? '<div class="writeline"></div>' : '<hr>';
  }
  return h;
}

/** A line of underscores is a line to write on; a line of dashes is a rule between sections. */
const isFillRule = (src, b) => /^\s*_{3,}\s*$/.test(src[b.line - 1] ?? '');

function render(markdown, opts = {}) {
  const src = markdown.replace(/\r\n?/g, '\n').split('\n');
  return blocks(parseMarkdown(markdown), src, opts);
}

/** Four practical sheets; natural overflow is counted, never clipped or scaled down. */
function quickSheets(markdown) {
  const src = markdown.replace(/\r\n?/g, '\n').split('\n');
  const sections = [];
  let current = [];
  for (const block of parseMarkdown(markdown)) {
    if (block.kind === 'heading' && block.level === 1 && current.length > 0) {
      sections.push(current);
      current = [];
    }
    current.push(block);
  }
  if (current.length > 0) sections.push(current);
  return sections.map((section) => `<div class="quick-sheet">${blocks(section, src)}</div>`).join('');
}

// ---- the parts ---------------------------------------------------------------------------------------

const read = (f) => fs.readFileSync(f, 'utf8');

/** The "Keys at a glance" section of parallel-run.md: its heading to the next heading of its level. */
function keysSection() {
  const lines = read(SRC.parallel).replace(/\r\n?/g, '\n').split('\n');
  const from = lines.findIndex((l) => /^## Keys at a glance\s*$/.test(l));
  if (from < 0) throw new Error('no "## Keys at a glance" in parallel-run.md');
  let to = lines.length;
  for (let i = from + 1; i < lines.length; i++) if (/^##? /.test(lines[i])) { to = i; break; }
  return lines.slice(from, to).join('\n').replace(/\s+$/, '') + '\n';
}

function planMarkdown(pages) {
  return read(SRC.plan).replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in pages)) throw new Error('no page numbers for ' + k);
    return pages[k];
  });
}

const parts = {
  plan: (pages) => `<section class="part plan">${render(planMarkdown(pages))}</section>`,
  setup: () => `<section class="part setup">${render(read(SRC.setup))}</section>`,
  ops: (n) =>
    `<section class="part ops"><div class="banner"><strong>Part 3, copy ${n} of 2.</strong> This copy is for (which computer): <span class="line" style="width:276px"></span></div>${render(read(SRC.ops))}</section>`,
  keys: () => `<section class="part keys">${render(keysSection(), { promote: 1 })}</section>`,
  quick: () => `<section class="part quick">${quickSheets(read(SRC.quick))}</section>`,
  found: () => `<section class="part found">${render(read(SRC.found))}</section>`,
  blank: () => '<section class="blank"><p>This page is left blank on purpose.</p></section>',
};

const CSS = `
@page { size: A4; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; font-size: 14px; line-height: 1.4; color: #111; }
section { break-before: page; }
section:first-child { break-before: auto; }
h1 { font-size: 26.66px; line-height: 1.15; margin: 0 0 12px; font-weight: bold; }
h2 { font-size: 17.33px; line-height: 1.25; margin: 16px 0 8px; padding-bottom: 3.6px; border-bottom: 1px solid #c4c4c4; font-weight: bold; }
h3 { font-size: 15px; line-height: 1.3; margin: 14px 0 6px; }
h1, h2, h3 { break-after: avoid; }
p { margin: 7px 0; }
strong { font-weight: bold; }
code { font-family: Menlo, monospace; font-size: 11.73px; background: #efefef; border-radius: 3px; padding: 1px 2.6px; }
hr { border: 0; border-top: 1px solid #c4c4c4; margin: 12px 0; height: 0; }
.writeline { height: 19.6px; border-bottom: 1px solid #555; margin: 7px 0; }
.line { display: inline-block; height: 12px; border-bottom: 1px solid #555; vertical-align: baseline; }
ul, ol { margin: 8px 0; padding-left: 22.4px; break-before: avoid; break-inside: auto; }
li { margin: 4.4px 0; break-inside: avoid; }
ul > li:first-child, ol > li:first-child { break-before: avoid; }
li > ul, li > ol { margin: 3.4px 0 0; }
ul.tasks { padding-left: 0; list-style: none; }
li.task { padding-left: 25.2px; text-indent: -25.2px; list-style: none; }
li.task > .box { display: inline-block; width: 18px; margin-right: 7.2px; text-indent: 0; font-size: 20px; line-height: 19.6px; }
li.task > p, li.task > ul, li.task > ol, li.task > table, li.task > div, li.task > h1, li.task > h2, li.task > h3 { text-indent: 0; }
.tick { font-size: 1.35em; line-height: 0; }
.keep { break-inside: avoid; }
.keep-next { break-after: avoid; }
table.md { width: 100%; border-collapse: collapse; margin: 8px 0; break-inside: avoid; font-size: 12.66px; line-height: 1.3; }
table.md.long { break-inside: auto; }
table.md { break-before: avoid; }
table.md thead { display: table-header-group; break-after: avoid; }
table.md thead + tbody > tr:first-child { break-before: avoid; }
table.md .table-tail { break-inside: avoid; }
table.md tr.row-with-next { break-after: avoid; }
table.md th, table.md td { border: 1px solid #8a8a8a; padding: 3.5px 7px; text-align: left; vertical-align: top; }
table.md th { background: #ececec; font-weight: bold; }
table.md tr { break-inside: avoid; }
.setup table.fill td { height: 23px; }
.ops table.md { font-size: 13.33px; }
.ops table.md th, .ops table.md td { padding: 0.4em 7px; }
.ops table.fill td { height: 22.3px; }
.ops table.wide th { font-size: 12px; line-height: 1.2; }
.ops table.ticks td { font-size: 12.66px; line-height: 1.2; height: auto; }
.keys p, .keys li { font-size: 13.33px; }
.banner { background: #f5f5f5; border: 1px solid #8a8a8a; font-size: 13.33px; padding: 6.2px 10px; margin: 0 0 12px; }
.blank p { text-align: center; color: #555; font-size: 12.66px; padding-top: 446px; margin: 0; }
p.date { margin-top: 0; }
figure { margin: 10px 0; break-inside: avoid; }
.guide-image { display: block; max-width: 100%; height: auto; margin: 0 auto; }
figure .guide-image { max-height: 430px; width: auto; }
figcaption { font-size: 12.66px; line-height: 1.3; margin-top: 5px; color: #444; }
.quick-sheet + .quick-sheet { break-before: page; }
table.pictures { table-layout: fixed; break-inside: avoid; }
table.pictures th, table.pictures td { border: 0; text-align: center; padding: 3px 8px; background: none; }
table.pictures .phone { max-height: 520px; width: auto; }
.found table.fill td { height: 77px; }
.found table.fill th { font-size: 12px; }
`;

function page(sections) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; font-src file:; style-src 'unsafe-inline'; script-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><title>Drashti setup weekend — alpha.25</title><style>${CSS}</style></head><body>${sections.join('\n')}</body></html>`;
}

const FOOTER =
  '<div style="width:100%;text-align:center;font-family:\'Helvetica Neue\',Helvetica,Arial,sans-serif;font-size:10px;color:#666;padding-bottom:FOOTPADpx;">Drashti setup weekend · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>';

module.exports = { parts, page, FOOTER, configure, keysSection, render };
