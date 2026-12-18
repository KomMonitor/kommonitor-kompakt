// Jest config for @angular-builders/jest.
// The builder merges this with its internal jest-preset-angular defaults.
// Mirrors the Web Client's setup so both code bases run tests the same way.
module.exports = {
  setupFilesAfterEnv: ['<rootDir>/setup-jest.ts'],
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  // tsconfig.json uses `baseUrl: ./src` without `paths`, so imports like
  // 'datenschicht/...' must resolve relative to src/.
  moduleDirectories: ['node_modules', '<rootDir>/src'],
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  // Most node_modules are CommonJS; widen this only when a concrete ESM
  // transform error appears for a specific package. keycloak-js ships ESM only.
  transformIgnorePatterns: ['node_modules/(?!(?:.*\\.mjs$|keycloak-js))'],
};
