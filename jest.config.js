module.exports = {
  preset: 'jest-expo',
  // Playwright specs live in e2e/ and run with `npm run e2e`, not Jest.
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],
};
