import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

test('sheets', async () => {
  const { app } = await launchApp({}, undefined, {}, []);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const sheets = await win.evaluate(() =>
      [...document.styleSheets].map((sheet) => {
        const count: Record<string, number> = {};
        const sized: string[] = [];
        const go = (rules: CSSRuleList) => {
          for (const rule of rules) {
            const name = rule.constructor.name;
            count[name] = (count[name] ?? 0) + 1;
            if (rule instanceof CSSMediaRule && /width|height/u.test(rule.conditionText)) sized.push(rule.conditionText);
            if ('cssRules' in rule) go(rule.cssRules as CSSRuleList);
          }
        };
        go(sheet.cssRules);
        return { href: sheet.href?.split('/').at(-1) ?? 'style', count, sized: [...new Set(sized)].join(' ; ').slice(0, 300) };
      }),
    );
    for (const sheet of sheets) console.log(JSON.stringify(sheet));
    console.log(await win.evaluate(() => document.head.innerHTML.slice(0, 6000)));
    expect(sheets.length).toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});
