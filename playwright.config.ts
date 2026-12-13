import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 8081);

/**
 * End-to-end tests against the Expo web build.
 * The web build is exported once to dist-web/ and served as a static SPA,
 * so the tests exercise the same bundle a user would get on the web.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }], ['json', { outputFile: 'e2e-results.json' }]]
    : [['list'], ['json', { outputFile: 'e2e-results.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'es-CR',
    timezoneId: 'America/Costa_Rica',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: process.env.E2E_SKIP_BUILD
      ? `node e2e/support/serve.mjs dist-web ${PORT}`
      : `npx expo export --platform web --output-dir dist-web && node e2e/support/serve.mjs dist-web ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
