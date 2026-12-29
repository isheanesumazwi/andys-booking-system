import test from 'node:test';
import assert from 'node:assert/strict';
import { ESLint } from 'eslint';
import react from 'eslint-plugin-react';
import globals from 'globals';

// A name used without being defined or imported only fails when that code runs in the browser.
// In a React screen that blanks the whole page (this is what broke opening a job in the admin).
test('every name the site and server code uses is defined or imported', async () => {
  const eslint = new ESLint({
    cwd: new URL('..', import.meta.url).pathname,
    overrideConfigFile: true,
    overrideConfig: [{
      files: ['**/*.js', '**/*.jsx', '**/*.mjs'],
      plugins: { react },
      linterOptions: { reportUnusedDisableDirectives: 'off' },
      languageOptions: {
        ecmaVersion: 2024,
        sourceType: 'module',
        parserOptions: { ecmaFeatures: { jsx: true } },
        globals: { ...globals.browser, ...globals.node },
      },
      rules: { 'no-undef': 'error', 'react/jsx-no-undef': 'error', 'react/jsx-uses-vars': 'error' },
    }],
  });
  const results = await eslint.lintFiles(['src', 'server', 'api', 'netlify/functions', 'scripts']);
  const problems = results.flatMap((result) => result.messages
    .filter((message) => message.ruleId === 'no-undef' || message.ruleId === 'react/jsx-no-undef' || message.fatal)
    .map((message) => `${result.filePath.split('/').slice(-2).join('/')}:${message.line} ${message.message}`));
  assert.deepEqual(problems, []);
});
