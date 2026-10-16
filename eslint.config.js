const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  expoConfig,
  prettier,
  { ignores: ['dist/*', '.expo/*', 'android/*', 'ios/*', 'coverage/*'] },
  { files: ['src/test-utils/**'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  { rules: { 'no-console': ['error', { allow: ['warn', 'error'] }] } },
]);
