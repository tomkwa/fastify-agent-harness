import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  jsPlugins: [{ name: 'monolith', specifier: './tools/architecture/oxlint-plugin.mjs' }],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '**/dist/**', '**/reports/**', '**/.stryker-tmp/**', '**/node_modules/**'],
  overrides: [{ files: ['.dependency-cruiser.cjs'], rules: { 'typescript/no-require-imports': 'off' } }],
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
