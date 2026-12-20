/** Trusted authored div/span/SVG markup, parsed without DOM globals. Text entities decode once, after tokenization. */
export type AuthoredMarkup30 =
  string | { tag: string; attributes: Record<string, string>; children: AuthoredMarkup30[] };
export function decodeAuthoredText30(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/giu, (whole, name: string) => {
    const named: Record<string, string> = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
      nbsp: '\u00a0',
    };
    if (!name.startsWith('#')) return named[name.toLowerCase()] ?? whole;
    const n = name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
  });
}
export function parseAuthoredMarkup30(markup: string): AuthoredMarkup30[] {
  const root: { children: AuthoredMarkup30[] } = { children: [] };
  const stack: { tag?: string; children: AuthoredMarkup30[] }[] = [root];
  let cursor = 0;
  while (cursor < markup.length) {
    if (markup[cursor] !== '<') {
      const end = markup.indexOf('<', cursor);
      const next = end < 0 ? markup.length : end;
      stack[stack.length - 1]?.children.push(decodeAuthoredText30(markup.slice(cursor, next)));
      cursor = next;
      continue;
    }
    if (markup.startsWith('<!--', cursor)) {
      const end = markup.indexOf('-->', cursor + 4);
      cursor = end < 0 ? markup.length : end + 3;
      continue;
    }
    let end = cursor + 1,
      quote = '';
    for (; end < markup.length; end++) {
      const ch = markup[end];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '>') break;
    }
    if (end >= markup.length) {
      stack[stack.length - 1]?.children.push(decodeAuthoredText30(markup.slice(cursor)));
      break;
    }
    const token = markup.slice(cursor, end + 1);
    cursor = end + 1;
    const match = /^<\s*(\/?)\s*([a-z][\w:-]*)/iu.exec(token);
    if (!match) continue;
    const tag = (match[2] ?? '').toLowerCase();
    if (match[1]) {
      for (let i = stack.length - 1; i > 0; i--)
        if (stack[i]?.tag === tag) {
          stack.length = i;
          break;
        }
      continue;
    }
    const attributes: Record<string, string> = Object.create(null) as Record<string, string>;
    const attrs = token.slice(match[0].length, -1);
    const pattern = /([a-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/giu;
    for (const attr of attrs.matchAll(pattern))
      attributes[attr[1] ?? ''] = decodeAuthoredText30(attr[2] ?? attr[3] ?? attr[4] ?? '');
    const node = { tag, attributes, children: [] as AuthoredMarkup30[] };
    stack[stack.length - 1]?.children.push(node);
    if (!/\/\s*>$/u.test(token) && !['img', 'br', 'hr', 'input', 'meta', 'link'].includes(tag))
      stack.push(node);
  }
  return root.children;
}
