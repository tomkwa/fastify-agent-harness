import { writeFileSync } from 'node:fs';

const [owner, ...extra] = process.argv.slice(2);
if (!/^@[a-z\d][a-z\d-]*(\/[a-z\d][a-z\d_-]*)?$/i.test(owner) || extra.length) {
  throw new Error('Provide an existing GitHub owner or team, e.g. pnpm run owners @org/team');
}
const paths = [
  '/.github/',
  '/tools/',
  '/.agents/',
  '/.claude/',
  '/.codex/',
  '/.cursor/',
  '/db/',
  '/compose.yaml',
  '/AGENTS.md',
  '/CONSTRAINTS.md',
  '/ARCHITECTURE.md',
  '/docs/features/',
  '/apps/api/src/routes.generated.ts',
  '/docs/addy/',
  '/CLAUDE.md',
  '/.gitignore',
  '/.nvmrc',
  '/pnpm-*',
  '**/package.json',
  '**/tsconfig*.json',
  '/.dependency-cruiser.cjs',
  '/oxlint.config.ts',
  '/lefthook.yml',
  '/knip.json',
  '/.jscpd.json',
  '/vitest.config.ts',
  '/stryker.config.json',
  '/packages/*/src/index.ts',
  '/packages/*/src/contracts/',
  '/packages/*/tests/',
  '/apps/*/tests/',
];
writeFileSync('.github/CODEOWNERS', paths.map((p) => p + ' ' + owner).join('\n') + '\n', { flag: 'wx' });
process.stdout.write(
  'Created .github/CODEOWNERS. Enable required code-owner reviews in repository settings.\n',
);
