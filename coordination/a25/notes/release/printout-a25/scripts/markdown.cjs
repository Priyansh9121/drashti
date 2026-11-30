var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ../../../../.codex/worktrees/codex-editor17b/app/src/shared/markdown.ts
var markdown_exports = {};
__export(markdown_exports, {
  imagesOf: () => imagesOf,
  inlineText: () => inlineText,
  parseInline: () => parseInline,
  parseMarkdown: () => parseMarkdown,
  passagesOf: () => passagesOf
});
module.exports = __toCommonJS(markdown_exports);
function closingStrong(text, from) {
  for (let i = from; i < text.length; i++) {
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (text.startsWith("**", i)) return i;
  }
  return -1;
}
var IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)\)/u;
function parseInline(text) {
  const out = [];
  let words = "";
  const flush = () => {
    if (words !== "") out.push({ kind: "text", text: words });
    words = "";
  };
  for (let i = 0; i < text.length; ) {
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i) {
        flush();
        out.push({ kind: "code", text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (text.startsWith("![", i)) {
      const m = IMAGE.exec(text.slice(i));
      if (m) {
        flush();
        out.push({ kind: "image", alt: m[1] ?? "", src: m[2] ?? "" });
        i += m[0].length;
        continue;
      }
    }
    if (text.startsWith("**", i)) {
      const end = closingStrong(text, i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: "strong", children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    words += text.charAt(i);
    i++;
  }
  flush();
  return out;
}
function inlineText(inlines) {
  return inlines.map((n) => n.kind === "strong" ? inlineText(n.children) : n.kind === "image" ? n.alt : n.text).join("");
}
var indentOf = (text) => text.length - text.trimStart().length;
var blank = (text) => text.trim() === "";
var HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/u;
var RULE = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/u;
var TABLE_ROW = /^\s*\|/u;
var TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/u;
function listMarker(text) {
  const m = /^( *)([-*+]|(\d{1,9})[.)])( +)(.*)$/u.exec(text);
  if (!m) return null;
  const indent = (m[1] ?? "").length;
  const marker = (m[2] ?? "").length;
  const spaces = (m[4] ?? "").length;
  return {
    indent,
    ordered: m[3] !== void 0,
    number: m[3] !== void 0 ? Number(m[3]) : 1,
    content: indent + marker + (spaces > 4 ? 1 : spaces),
    rest: m[5] ?? ""
  };
}
function cells(text) {
  const t = text.trim().replace(/^\|/u, "").replace(/\|$/u, "");
  return t.split("|").map((c) => c.trim());
}
function startsBlock(lines, i) {
  const text = lines[i]?.text ?? "";
  if (HEADING.test(text) || RULE.test(text)) return true;
  if (TABLE_ROW.test(text) && TABLE_RULE.test(lines[i + 1]?.text ?? "")) return true;
  const m = listMarker(text);
  return m !== null && m.rest.trim() !== "" && (!m.ordered || m.number === 1);
}
function parseList(lines, from, first) {
  const items = [];
  let i = from;
  for (; ; ) {
    const m = listMarker(lines[i]?.text ?? "");
    if (m?.indent !== first.indent || m.ordered !== first.ordered) break;
    const body = [{ text: m.rest, line: lines[i]?.line ?? 0 }];
    let j = i + 1;
    while (j < lines.length) {
      const text = lines[j]?.text ?? "";
      if (blank(text)) {
        let k2 = j + 1;
        while (k2 < lines.length && blank(lines[k2]?.text ?? "")) k2++;
        if (k2 < lines.length && indentOf(lines[k2]?.text ?? "") >= m.content) {
          for (; j < k2; j++) body.push({ text: "", line: lines[j]?.line ?? 0 });
          continue;
        }
        break;
      }
      if (indentOf(text) >= m.content) {
        body.push({ text: text.slice(m.content), line: lines[j]?.line ?? 0 });
        j++;
        continue;
      }
      if (listMarker(text) || startsBlock(lines, j)) break;
      body.push({ text: text.trim(), line: lines[j]?.line ?? 0 });
      j++;
    }
    let task = null;
    const first0 = body[0];
    const box = first0 ? /^\[([ xX])\]\s+(.*)$/u.exec(first0.text) : null;
    if (first0 && box) {
      task = box[1] === " " ? "open" : "done";
      body[0] = { text: box[2] ?? "", line: first0.line };
    }
    items.push({ task, blocks: parseBlocks(body), pid: -1, line: lines[i]?.line ?? 0 });
    i = j;
    let k = i;
    while (k < lines.length && blank(lines[k]?.text ?? "")) k++;
    const next = listMarker(lines[k]?.text ?? "");
    if (next?.indent === first.indent && next.ordered === first.ordered) i = k;
    else break;
  }
  return {
    block: {
      kind: "list",
      ordered: first.ordered,
      start: first.number,
      items,
      line: lines[from]?.line ?? 0
    },
    next: i
  };
}
function parseBlocks(lines) {
  const out = [];
  let i = 0;
  for (let here = lines[i]; here; here = lines[i]) {
    const text = here.text;
    if (blank(text)) {
      i++;
      continue;
    }
    const h = HEADING.exec(text);
    if (h) {
      out.push({
        kind: "heading",
        level: (h[1] ?? "#").length,
        children: parseInline(h[2] ?? ""),
        pid: -1,
        line: here.line
      });
      i++;
      continue;
    }
    if (RULE.test(text)) {
      out.push({ kind: "rule", line: here.line });
      i++;
      continue;
    }
    if (TABLE_ROW.test(text) && TABLE_RULE.test(lines[i + 1]?.text ?? "")) {
      const head = cells(text).map(parseInline);
      const rows = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i]?.text ?? "")) {
        rows.push({
          cells: cells(lines[i]?.text ?? "").map(parseInline),
          pid: -1,
          line: lines[i]?.line ?? 0
        });
        i++;
      }
      out.push({ kind: "table", head, rows, line: here.line });
      continue;
    }
    const marker = listMarker(text);
    if (marker) {
      const { block, next } = parseList(lines, i, marker);
      out.push(block);
      i = next;
      continue;
    }
    const words = [];
    do {
      words.push((lines[i]?.text ?? "").trim());
      i++;
    } while (i < lines.length && !blank(lines[i]?.text ?? "") && !startsBlock(lines, i));
    out.push({ kind: "paragraph", children: parseInline(words.join(" ")), pid: -1, line: here.line });
  }
  return out;
}
function number(blocks, next, insideItem) {
  for (const b of blocks) {
    if (b.kind === "heading" || b.kind === "paragraph" && !insideItem) b.pid = next.n++;
    else if (b.kind === "list")
      for (const item of b.items) {
        item.pid = next.n++;
        number(item.blocks, next, true);
      }
    else if (b.kind === "table") for (const row of b.rows) row.pid = next.n++;
  }
}
function parseMarkdown(text) {
  const lines = text.replace(/\r\n?/gu, "\n").split("\n").map((t, i) => ({ text: t.replace(/\t/gu, "    "), line: i + 1 }));
  const blocks = parseBlocks(lines);
  number(blocks, { n: 0 }, false);
  return blocks;
}
var itemText = (item) => item.blocks.filter((b) => b.kind === "paragraph").map((b) => inlineText(b.children)).join(" ");
function passagesOf(blocks) {
  const out = [];
  let section = "";
  const walk = (list) => {
    for (const b of list) {
      if (b.kind === "heading") {
        if (b.level <= 2) section = inlineText(b.children);
        out.push({ id: b.pid, section, text: inlineText(b.children), heading: true });
      } else if (b.kind === "paragraph" && b.pid >= 0)
        out.push({ id: b.pid, section, text: inlineText(b.children), heading: false });
      else if (b.kind === "list")
        for (const item of b.items) {
          out.push({ id: item.pid, section, text: itemText(item), heading: false });
          walk(item.blocks.filter((c) => c.kind !== "paragraph"));
        }
      else if (b.kind === "table")
        for (const row of b.rows)
          out.push({ id: row.pid, section, text: row.cells.map(inlineText).join(" \xB7 "), heading: false });
    }
  };
  walk(blocks);
  return out;
}
function imagesOf(blocks) {
  const out = [];
  const inline = (list) => {
    for (const n of list) {
      if (n.kind === "image") out.push(n.src);
      else if (n.kind === "strong") inline(n.children);
    }
  };
  const walk = (list) => {
    for (const b of list) {
      if (b.kind === "heading" || b.kind === "paragraph") inline(b.children);
      else if (b.kind === "list") for (const item of b.items) walk(item.blocks);
      else if (b.kind === "table") {
        for (const c of b.head) inline(c);
        for (const row of b.rows) for (const c of row.cells) inline(c);
      }
    }
  };
  walk(blocks);
  return out;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  imagesOf,
  inlineText,
  parseInline,
  parseMarkdown,
  passagesOf
});
