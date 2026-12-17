// Nest 12 and a few of its dependencies are published as ESM only. On Node < 24.9 Jest cannot
// require() them, so they are transpiled to CommonJS by ts-jest like our own sources.
const ESM_ONLY = [
  '@nestjs',
  'file-type',
  'strtok3',
  'token-types',
  '@tokenizer',
  'uint8array-extras',
  '@borewit',
];
const sep = '[\\\\/]';

/** @type {import('ts-jest').TsJestTransformerOptions} */
const tsJest = { tsconfig: 'tsconfig.spec.json', diagnostics: false };

const shared = {
  moduleFileExtensions: ['ts', 'js', 'json'],
  testEnvironment: 'node',
  transform: { '^.+\\.[tj]s$': ['<rootDir>/test/esm-to-cjs.transformer.js', tsJest] },
  transformIgnorePatterns: [
    `node_modules${sep}(?!\\.pnpm${sep}|${ESM_ONLY.join(`${sep}|`)}${sep})`,
  ],
  setupFiles: ['<rootDir>/test/setup-env.ts'],
};

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    { ...shared, displayName: 'unit', testMatch: ['<rootDir>/src/**/*.spec.ts'] },
    { ...shared, displayName: 'e2e', testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'] },
  ],
  testTimeout: 60_000,
};
