import { approvedAppearance30 } from '../../shared/appearance/approved-appearance30';
import { approvedConsoleVars30, type ApprovedColour30 } from '../../shared/appearance/approved-look30';
import { over } from '../../shared/contrast';
import { declarationsOf, windowStyleRules, type StyleRule } from './window-style-rules';

/*
 * The glass of alpha.31 (styles/buttons31.css, --g31-…) as each approved colour draws it, for the tests that measure it:
 * the sheets' own values, with their var(), light-dark() and color-mix() worked out.
 */
type Vars = Record<string, string>;
export interface Paint31 {
  hex: string;
  a: number;
}

const RULES = windowStyleRules();
/** The rules of the window's sheets that say `mark`. */
export const saying31 = (mark: string): StyleRule[] => RULES.filter((r) => r.body.includes(mark));
/** The one rule of `file` that says `mark`, as its declarations. */
export function said31(file: string, mark: string): Vars {
  const found = saying31(mark).filter((r) => r.file === file);
  if (found.length !== 1) throw new Error(`${String(found.length)} rules of ${file} say ${mark}`);
  return Object.fromEntries(declarationsOf(found[0]?.body ?? '').map((d) => [d.property, d.value]));
}
const ROOM = said31('styles/buttons31.css', '--g31-bright:');
const CALM = said31('styles/calm31.css', '--console-knob:');
const CALM_IDS = saying31('--console-knob:')
  .filter((r) => r.file === 'styles/calm31.css')
  .flatMap((r) => [...r.selectors.join().matchAll(/\[data-appearance='(\w+)'\]/gu)].map((m) => m[1]));

/** A list split at its own commas. */
export function parts31(list: string): string[] {
  const out = [''];
  let depth = 0;
  for (const ch of list) {
    depth += ch === '(' ? 1 : ch === ')' ? -1 : 0;
    if (ch === ',' && depth === 0) out.push('');
    else out.push((out.pop() ?? '') + ch);
  }
  return out.map((p) => p.trim());
}
const within = (value: string): string[] =>
  parts31(value.slice(value.indexOf('(') + 1, value.lastIndexOf(')')));
const share = (part: string): [string, number | undefined] => {
  const [, colour = '', percent] = /^(.*?)(?:\s+([\d.]+)%)?$/u.exec(part) ?? [];
  return [colour, percent === undefined ? undefined : Number(percent) / 100];
};

export interface Glass31 {
  /** The window is a dark one. */
  dark: boolean;
  /** One of the black and white Ultra Pro Max, whose switches have a colour of their own. */
  calm: boolean;
  vars: Vars;
  /** A plain colour of the sheets', worked out. */
  paint: (value: string) => Paint31;
  /** As it is seen on `ground`. */
  on: (value: string, ground: string) => string;
}
/** What a colour makes of the sheets' values. */
export function glass31(entry: ApprovedColour30): Glass31 {
  const calm = CALM_IDS.includes(entry.id);
  const vars: Vars = {
    ...Object.fromEntries(
      Object.entries(approvedAppearance30(entry).colours).map(([k, v]) => [`--color-${k}`, String(v)]),
    ),
    ...approvedConsoleVars30(entry.t),
    ...ROOM,
    ...(calm ? CALM : {}),
  };
  const paint = (value: string): Paint31 => {
    if (/^#[0-9a-f]{6}$/iu.test(value)) return { hex: value.toLowerCase(), a: 1 };
    if (value.startsWith('var(')) {
      const [name = '', ...rest] = within(value);
      const known = vars[name];
      return paint(known === undefined || known === 'initial' ? rest.join(', ') : known);
    }
    if (value.startsWith('light-dark(')) return paint(within(value)[entry.dark ? 1 : 0] ?? '');
    if (value.startsWith('color-mix(in srgb')) {
      const [[a, one], [b, two]] = within(value).slice(1).map(share) as [
        [string, number | undefined],
        [string, number | undefined],
      ];
      const [x, y] = [paint(a), paint(b)];
      if (x.a !== 1 || y.a !== 1) throw new Error(`A see-through mix: ${value}`);
      return { hex: over(x.hex, one ?? 1 - (two ?? 0.5), y.hex), a: 1 };
    }
    const [r = 0, g = 0, b = 0, a = 1] = (
      /^rgb\(([^)]+)\)$/u.exec(value)?.[1]?.split(/[\s/]+/u) ?? [NaN]
    ).map((n) => (String(n).endsWith('%') ? parseFloat(String(n)) / 100 : Number(n)));
    if ([r, g, b, a].some(Number.isNaN)) throw new Error(`Not a colour: ${value}`);
    return { hex: `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`, a };
  };
  const on = (value: string, ground: string): string => {
    const { hex, a } = paint(value);
    return over(hex, a, ground);
  };
  return { dark: entry.dark, calm, vars, paint, on };
}
