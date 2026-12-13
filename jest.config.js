module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^lucide-react-native/icons/.*$': '<rootDir>/src/test-utils/iconStub.js',
  },
  // Unit and screen tests sit next to the file they test as *.test.ts(x).
  // Playwright specs live in e2e/ as *.spec.ts and run with `npm run test:e2e`, not Jest.
  testMatch: ['**/*.test.{ts,tsx}'],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/e2e/'],
  // Only used with --coverage: measure every source file, not just the ones a test imports.
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/test-utils/**', '!src/**/*.d.ts'],
};
