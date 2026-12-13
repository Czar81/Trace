module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^lucide-react-native/icons/.*$': '<rootDir>/src/test-utils/iconStub.js',
  },
  // Playwright specs live in e2e/ and run with `npm run e2e`, not Jest.
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],
  // Only used with --coverage: measure every source file, not just the ones a test imports.
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.test.{ts,tsx}',
    '!src/**/__tests__/**',
    '!src/test-utils/**',
    '!src/**/*.d.ts',
  ],
};
