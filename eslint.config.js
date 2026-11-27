// Airbnb's style guide for TypeScript (eslint-config-airbnb-extended), with type
// information. The page is native ES modules under src/web/assets/ts, compiled by tsc
// with no bundler, and it runs in the system's web view, so it must work in Safari 15.
import { configs, plugins } from 'eslint-config-airbnb-extended';
import globals from 'globals';

// Airbnb's own restrictions, repeated because a rule's options are replaced, not merged.
const AIRBNB_RESTRICTED_SYNTAX = [
  { selector: 'ForInStatement', message: 'Use Object.{keys,values,entries} and iterate them.' },
  { selector: 'ForOfStatement', message: 'Loops should be avoided in favor of array iterations.' },
  { selector: 'LabeledStatement', message: 'Labels are a form of GOTO.' },
  { selector: 'WithStatement', message: '`with` is disallowed in strict mode.' },
];

export default [
  {
    ignores: [
      'src/web/assets/js/**', 'src/web/assets/css/**', 'build/**', 'dist/**', 'packaging/**',
    ],
  },
  plugins.stylistic,
  plugins.importX,
  plugins.typescriptEslint,
  ...configs.base.recommended,
  ...configs.base.typescript,
  {
    name: 'reviewer/typescript',
    files: ['**/*.ts'],
    languageOptions: {
      // The page and its tests: tsconfig.test.json covers both.
      parserOptions: {
        projectService: false,
        project: './tsconfig.test.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // A fixed set of values is an enum, never a union of literals.
      'no-restricted-syntax': ['error', ...AIRBNB_RESTRICTED_SYNTAX, {
        selector: 'TSUnionType:has(> TSLiteralType)',
        message: 'Use an enum instead of a union of literal types.',
      }],
      // Airbnb's own options for these two, which the extended config leaves out: long
      // strings (messages, translations) are not broken up.
      '@stylistic/max-len': ['error', {
        code: 100,
        tabWidth: 2,
        ignoreUrls: true,
        ignoreComments: false,
        ignoreRegExpLiterals: true,
        ignoreStrings: true,
        ignoreTemplateLiterals: true,
      }],
      // Airbnb's list, plus `element`: a DOM element handed to a callback is changed in
      // place, which is what it is for.
      'no-param-reassign': ['error', {
        props: true,
        ignorePropertyModificationsFor: [
          'acc', 'accumulator', 'e', 'ctx', 'context', 'req', 'request', 'res', 'response',
          '$scope', 'staticContext', 'element',
        ],
      }],
      // The browser loads the compiled modules by their full path: every relative import
      // names the .js file tsc writes.
      'import-x/extensions': ['error', 'ignorePackages', { js: 'always', ts: 'never' }],
    },
  },
  {
    name: 'reviewer/page',
    files: ['src/web/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    name: 'reviewer/tooling',
    files: ['tests/**/*.ts', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'import-x/no-extraneous-dependencies': ['error', { devDependencies: true }],
    },
  },
];
