import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  jsPlugins: [{ name: 'monolith', specifier: './tools/architecture/oxlint-plugin.mjs' }],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '**/dist/**', '**/reports/**', '**/.stryker-tmp/**', '**/node_modules/**'],
  overrides: [
    { files: ['.dependency-cruiser.cjs'], rules: { 'typescript/no-require-imports': 'off' } },
    {
      // A test must be able to fail. Node's HTTP tests are checked by tools/context/scenarios.mjs.
      files: ['packages/*/tests/**/*.test.ts', 'apps/*/tests/**/*.test.ts'],
      rules: {
        'vitest/expect-expect': ['error', { assertFunctionNames: ['expect*', 'assert*', 'assert.*'] }],
        'vitest/valid-expect': 'error',
        'vitest/no-conditional-expect': 'error',
        'vitest/no-standalone-expect': 'error',
        'vitest/no-disabled-tests': 'error',
        'vitest/no-commented-out-tests': 'error',
        'vitest/no-identical-title': 'error',
        'vitest/warn-todo': 'error',
        'vitest/no-restricted-matchers': ['error', {
          toBeDefined: 'Assert the exact value.',
          toBeTruthy: 'Assert the exact value.',
          toBeFalsy: 'Assert the exact value.',
          toMatchSnapshot: 'Write the expected value by hand.',
          toMatchInlineSnapshot: 'Write the expected value by hand.',
        }],
      },
    },
  ],
  rules: {
    'monolith/no-double-cast': 'error',
    'monolith/no-number-or-zero': 'error',
    'monolith/no-swallowed-rejections': 'error',
    'typescript/no-unnecessary-condition': 'error',
    'typescript/no-floating-promises': 'error',
    'typescript/no-non-null-assertion': 'error',
    'typescript/no-explicit-any': 'error',
    'no-empty': 'error',
  },
});
