import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['.look', 'dist', 'dev-dist', 'node_modules', '.data-cache', '.npm-cache', '.tmp', 'test-results', 'playwright-report', 'src/data'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['src/ui/**/*.tsx'],
    plugins: { react, 'react-hooks': hooks },
    settings: { react: { version: '18.3' } },
    rules: {
      ...hooks.configs.recommended.rules,
      // Every visible string must go through t() so a translation can be added later.
      'react/jsx-no-literals': ['error', { noStrings: false, allowedStrings: ['·', '–', '—', '/', ':', '@', '%', '+', '-', '(', ')', '#', '&', '★', '✓', '|', '$', ',', '.', '→', '×', '▲', '▼', '"', '’'] }],
      'react/jsx-key': 'error',
    },
  },
  { files: ['scripts/**', 'tests/**'], rules: { 'no-console': 'off' } },
);
