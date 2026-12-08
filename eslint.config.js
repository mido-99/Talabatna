import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'node_modules/',
      'coverage/',
      'playwright-report/',
      'test-results/',
      '.vercel/',
      '.claude/',
      '.impeccable/',
      '.opencode/',
      '.wolf/',
      '.worktrees/',
      'scratch/',
    ],
  },
  tseslint.configs.recommended,
);
