/**
 * alpha.31, for old computers: Chromium files a rule under one name in the last part of its selector (an id, a class, an
 * attribute, a tag) and holds an element only against the rules under its own names. A last part that is `:is(.a, .b)`
 * alone has no one name, so the rule is held against every element there is: 408 of them by alpha.31 (245 in alpha.30),
 * most of what a restyle costs. `.a, .b` is the same rule under two names: the same elements and the same specificity,
 * in its own place. The built stylesheets say it so; the sources stay as they read best.
 */

/** The place after what stands at `at`: a sign, an escaped one, a string, or a bracket with all that is in it. */
function past(text: string, at: number): number {
  const ch = text[at] ?? '';
  if (ch === '\\') return at + 2;
  const close = { '(': ')', '[': ']', '"': '"', "'": "'" }[ch];
  if (close === undefined) return at + 1;
  let to = at + 1;
  while (to < text.length && text[to] !== close)
    to = ch === close && text[to] !== '\\' ? to + 1 : past(text, to);
  return to + 1;
}

/** The places outside all brackets where a sign is one of these. */
function places(text: string, signs: RegExp): number[] {
  const out: number[] = [];
  for (let at = 0; at < text.length; at = past(text, at)) if (signs.test(text[at] ?? '')) out.push(at);
  return out;
}
const list = (text: string): string[] =>
  [...places(text, /,/u), text.length].map((to, i, all) =>
    text.slice(i === 0 ? 0 : (all[i - 1] ?? 0) + 1, to).trim(),
  );
/** What a part is made of: `a.b:is(c)::before` is `a`, `.b`, `:is(c)` and `::before`. */
const pieces = (part: string): string[] => {
  const from = places(part, /[.#[:]/u).filter((at) => at > 0 && part[at - 1] !== ':');
  return [0, ...from].map((at, i) => part.slice(at, from[i])).filter((one) => one !== '');
};

/** Ids, then classes and their like, then tags. */
function specificity(selector: string): number {
  const own = (piece: string): number => {
    const [, name = '', inner] = /^:([\w-]+)(?:\((.*)\))?$/su.exec(piece) ?? [];
    if (name === 'where' || piece === '*') return 0;
    if (inner !== undefined && /^(?:is|not|has)$/u.test(name)) return heaviest(list(inner))[0];
    if (piece.startsWith('#')) return 1e6;
    if (/^::|^:(?:before|after|first-line|first-letter)$|^[a-z]/iu.test(piece)) return 1;
    return 1e3;
  };
  const cuts = places(selector, /[\s>+~]/u);
  return [...cuts, selector.length]
    .flatMap((to, i) => pieces(selector.slice(i === 0 ? 0 : (cuts[i - 1] ?? 0) + 1, to)))
    .reduce((sum, piece) => sum + own(piece), 0);
}
const heaviest = (all: readonly string[]): [number, string] =>
  all.map((one): [number, string] => [specificity(one), one]).reduce((a, b) => (b[0] > a[0] ? b : a));

/** A piece that a rule is filed under. */
const NAMED =
  /^(?:[.#[a-z]|::(?:-webkit-|placeholder|file-selector)|:(?:focus|focus-visible|link|visited|any-link)$)/iu;
/** Names alone, which need no `:is()` round them. */
const PLAIN = /^(?:[a-z][\w-]*|(?:[.#](?:\\.|[\w-])+|\[(?:[^\]"\\]|"[^"\\]*")*\])+)$/iu;

/** The same selector as several, each of which has a name; as it is where it has one, or cannot. */
function filed(selector: string): string[] {
  const at = Math.max(0, ...places(selector, /[\s>+~]/u).map((i) => i + 1));
  const part = pieces(selector.slice(at));
  const i = part.findIndex((piece) => /^:(?:is|where)\(/u.test(piece));
  const [, kind = '', inner = ''] = /^:(is|where)\((.*)\)$/su.exec(part[i] ?? '') ?? [];
  if (kind === '' || part.some((piece) => NAMED.test(piece))) return [selector];
  const rest = part.filter((piece, k) => k !== i && piece !== '*').join('');
  const arms = list(inner);
  const [most, first] = heaviest(arms);
  if (arms.length === 1) {
    const own = filed(inner);
    return own.length === 1
      ? [selector]
      : own.map((one) => `${selector.slice(0, at)}:${kind}(${one})${rest}`);
  }
  return arms.flatMap((arm) => {
    const wide = kind === 'where' || specificity(arm) === most;
    const one = !wide
      ? `:where(${arm}):is(*,${first})`
      : kind === 'is' && PLAIN.test(arm)
        ? arm
        : `:${kind}(${arm})`;
    return filed(`${selector.slice(0, at)}${one}${rest}`);
  });
}

/** A built stylesheet with each such rule under its names, and how many rules that were. */
export function filedByName(css: string): { css: string; rewritten: number } {
  let rewritten = 0;
  let out = '';
  let from = 0;
  const open: string[] = [];
  for (let at = 0; at < css.length; at = past(css, at)) {
    const ch = css[at] ?? '';
    if (!/[{};]/u.test(ch)) continue;
    const words = css.slice(from, at);
    let now = words;
    if (ch === '{') {
      if (!words.trim().startsWith('@') && !/^\s*@[\w-]*keyframes/u.test(open.at(-1) ?? '')) {
        const all = list(words);
        const own = all.flatMap(filed);
        if (own.length > all.length) {
          rewritten += 1;
          now = own.join(',');
        }
      }
      open.push(words);
    } else if (ch === '}') open.pop();
    out += now + ch;
    from = at + 1;
  }
  return { css: out + css.slice(from), rewritten };
}
