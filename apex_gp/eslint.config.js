import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/**', 'dist-crazygames/**', 'legacy/**', 'node_modules/**', 'test-results/**', 'playwright-report/**', 'telemetry/**', 'src/vendor/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'prefer-const': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // Architecture rule: simulation must not depend on rendering, DOM, UI or input.
    files: ['src/sim/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['three', 'three/*'], message: 'Simulation must not import three.js.' },
          { group: ['**/render/**', '**/ui/**', '**/input/**', '**/main'], message: 'Simulation must not import presentation code.' },
        ],
      }],
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'requestAnimationFrame', 'navigator'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Use the seeded RNG in sim/math/rng.ts.' }],
    },
  },
);
