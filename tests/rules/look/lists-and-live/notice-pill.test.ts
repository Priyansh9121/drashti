import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const read = (file: string) =>
  readFileSync(join(__dirname, '../../../../src/renderer/src/ui', file), 'utf8').replace(
    /\/\*[\s\S]*?\*\//gu,
    '',
  );
/** The selectors on a notice of every rule that says this of its animation. */
const saying = (file: string, animation: RegExp) =>
  [...read(file).matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .filter(([, , body = '']) => animation.test(body))
    .flatMap(([, selectors = '']) => selectors.split(/,(?![^(]*\))/u).map((one) => one.trim()))
    .filter((one) => one.includes("[data-motion='notice']"));
/** What of the notice it is about. */
const part = (selector: string) => /( > | )[^ ]+$/u.exec(selector)?.[0];
/** No selector here has an id: its classes and attributes, then its elements. */
const weight = (selector: string) =>
  [/\.[\w-]+|\[[^\]]+\]/gu, /(?<![\w.'[=-])(?:body|p|svg)\b/gu]
    .map((kind) => String([...selector.matchAll(kind)].length).padStart(2, '0'))
    .join('.');

it('a notice that opens from its pill plays none of its old arrival: each rule of that is outweighed', () => {
  // The icon has a class of its own, by which the old rule outweighed the one that held it still: it rose and faded in as
  // the pill opened, and the pill was drawn round where it began.
  const old = saying('movement/transient-motion.css', /animation:\s*surface-in/u);
  const held = saying('movement/answers31.css', /animation:\s*none/u).filter((one) =>
    one.includes('[data-pill31]'),
  );
  expect(old.map(part).sort()).toEqual([' .motionui-visual', ' > p', ' > svg']);
  for (const one of old) {
    const over = held.find((by) => part(by) === part(one));
    expect(over && weight(over) > weight(one), one).toBe(true);
  }
});

it('a notice is said to open from its pill before the pill is measured round its icon', () => {
  const hook = read('dialogs/notice-arrival.ts');
  const said = hook.indexOf("node.dataset['pill31'] = ''");
  expect(said).toBeGreaterThan(-1);
  expect(hook.indexOf('if (!arriveNotice31(node)) delete')).toBeGreaterThan(said);
});
