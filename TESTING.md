# Testing

TRACE has two test suites:

| Suite | Tool | Where | File name | Run with |
| --- | --- | --- | --- | --- |
| Unit, component and screen tests | Jest (`jest-expo`) + Testing Library | Next to the file under test | `Thing.test.ts` / `Thing.test.tsx` | `npm test` |
| End-to-end tests | Playwright | `e2e/` | `flow.spec.ts` | `npm run test:e2e` |

`.test` always means Jest and `.spec` always means Playwright, so each tool only picks up its own files.

## Scripts

| Command | Description |
| --- | --- |
| `npm test` | Run every Jest test once |
| `npm run test:watch` | Re-run Jest tests as files change |
| `npm run test:coverage` | Jest with a coverage report in `coverage/` |
| `npm run test:e2e:install` | Download Chromium for Playwright (once per machine) |
| `npm run test:e2e` | Export the web build to `dist-web/` and run the e2e tests |
| `npm run test:e2e:report` | Open the HTML report of the last e2e run |
| `npm run test:all` | Jest, then Playwright |
| `npm run typecheck` | Type check (`tsc --noEmit`) |

`E2E_SKIP_BUILD=1 npm run test:e2e` reuses the `dist-web/` that is already there.

## Layout

```
App.test.tsx                 whole-app flows under Jest, with real navigation
jest.setup.js                mocks every Jest test gets (AsyncStorage, Reanimated, gesture handler...)
src/
  domain/budget/balance.ts
  domain/budget/balance.test.ts      a test sits next to the file it tests
  screens/settings/SettingsScreen.test.tsx
  test-utils/                shared Jest helpers, import from 'src/test-utils'
    factories.ts             makeEnvelope, makeTransaction, makeTemplate
    storage.ts               KEYS, seedStorage, readStored
    render.tsx               renderScreen, AppProviders, createNavigation
    iconStub.js              stands in for lucide icons
e2e/
  envelopes.spec.ts          one file per user flow
  support/
    fixtures.ts              seedApp, readStorage, openMenuItem, KEYS
    serve.mjs                static server for the exported web build
    summary.mjs              writes the e2e summary in GitHub Actions
```

## Writing a Jest test

- Put it next to the file it tests, with the same name plus `.test.ts(x)`. No `__tests__` folders.
- AsyncStorage is already mocked in `jest.setup.js`. Start from a known state with `seedStorage({...})` and read what the app saved with `readStored(KEYS.x)`.
- Build data with `makeEnvelope`, `makeTransaction` and `makeTemplate`, overriding only the fields the test is about.
- Render screens with `renderScreen(Screen, params)`: it wraps them in the real providers and gives back a mocked `navigation`.
- Mock in the test file only what is specific to that test (for example `expo-file-system/legacy` with spies). A mock that every test needs goes in `jest.setup.js`.

## Writing an e2e test

- One `*.spec.ts` per user flow in `e2e/`, importing `test`, `expect` and the helpers from `./support/fixtures`.
- Seed data with `seedApp(page, {...})` before `page.goto('/')`. It writes `localStorage` (AsyncStorage on web) so every test starts from a known state.
- Select by role and accessible name in Spanish. If a text in `src/i18n/es.ts` changes, the test may need the new label.
- `App.test.tsx` walks the same flows under Jest, so a broken flow or renamed label shows up in `npm test` even without a browser.

## CI

- `CI` workflow (`.github/workflows/ci.yml`): type check and Jest with coverage on every push and pull request.
- `E2E` workflow (`.github/workflows/e2e.yml`): Playwright, run by hand from the Actions tab or on a push to the `e2e/playwright` branch.
