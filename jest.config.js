module.exports = {
  preset: 'jest-expo',
  // Playwright specs live in e2e/ and run with `npm run e2e`, not Jest.
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],
  // Only used with --coverage: measure every source file, not just the ones a test imports.
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/**/__tests__/**', '!src/**/*.d.ts'],
};
