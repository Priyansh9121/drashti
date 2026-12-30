# Tests

- **Unit tests** stand beside the code they test (`src/**/*.test.ts`); those of the whole app are in `tests/rules/`, and
  eight more in `tests/e2e/`, listed in `vitest.config.ts`. Start them with `node scripts/vitest-electron.mjs run [file]`.
- **Window tests** are `tests/e2e/**/*.spec.ts`: Playwright against the built app, so build first
  (`electron-vite build`), then `playwright test [file]`. Outside CI they are quiet. More in `CONTRIBUTING.md`.
- **Checks started by hand** are too long, or need a Mac at rest. None of them runs by itself.

## Before each release

The whole window test runs on the version itself. Two of its files judge every frame of every screen and are left out at
GitHub, whose computers draw too slowly, so a run there says nothing of them: `tests/e2e/simple-mode/mode-switch.spec.ts`
(Pro and Simple switched with a wallpaper, a slide and a video up: no screen goes black, flickers or stutters) and
`tests/e2e/live-column/never-blank-oracle.spec.ts`. Run both on a Mac with nothing beside them, and green, before the
version goes out: `playwright test mode-switch.spec never-blank-oracle`.

## Checks started by hand

Each needs the built app. Start one when you changed what is in its first column.

| When you changed                                                                    | Start                                                                                                            |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| How a lower third is saved, drawn or found among the templates                      | `UI29_LT_SAVED=1 playwright test tests/e2e/lower-thirds/lt-saved-app.spec.ts`                                    |
| The operator window's layout, sizes of controls, or a font                          | `playwright test -c tests/settings/sc-basics.playwright.config.ts`                                               |
| How a slide change or a lower third moves (nothing of it may cover the words)       | `playwright test -c tests/settings/ornaments.playwright.config.ts`                                               |
| Speed, memory, or the app's size                                                    | `playwright test -c tests/settings/budgets.playwright.config.ts`                                                 |
| Anything that runs through a whole sabha, or a new version is about to be published | `playwright test -c tests/settings/strict.playwright.config.ts`, then `tests/settings/soak.playwright.config.ts` |
| The GPU rehearsal                                                                   | `playwright test -c tests/settings/rehearsal.playwright.config.ts`                                               |
