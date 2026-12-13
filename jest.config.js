module.exports = {
  preset: 'jest-expo',
  // Only used with --coverage: measure every source file, not just the ones a test imports.
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/**/__tests__/**', '!src/**/*.d.ts'],
};
