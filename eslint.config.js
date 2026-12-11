// Airbnb's style guide for TypeScript and React (eslint-config-airbnb-extended), with type
// information. The page is a Preact app under src/web, bundled by Vite; it runs in the
// system's web view, so it must work in Safari 15. The project's own rules: the layers may
// import only what the design allows, comments are single `// WHY:` lines, a component file
// is at most 150 lines, a fixed set of values is an enum, a function is an arrow function
// held in a const (where Airbnb asks for a declaration), a default export is its own statement
// by name after the definition, and every `if`, `else` and loop has
// braces (where Airbnb lets a one-line body go without). A statement of several lines, and a
// `return`, is set apart by blank lines. The page's tests that follow the rules of the README
// ("The page's tests: the rules") have one top-level describe, named after what they test, and
// find no element by its words.
import { configs, plugins } from 'eslint-config-airbnb-extended';
import globals from 'globals';
import arrowFunctions from './eslint/arrow-functions.js';
import defaultExportApart from './eslint/default-export-apart.js';
import describeUnderTest from './eslint/describe-under-test.js';
import noUiWording from './eslint/no-ui-wording.js';
import whyComments from './eslint/why-comments.js';

// Airbnb's own restrictions, repeated because a rule's options are replaced, not merged.
const AIRBNB_RESTRICTED_SYNTAX = [
  { selector: 'ForInStatement', message: 'Use Object.{keys,values,entries} and iterate them.' },
  { selector: 'ForOfStatement', message: 'Loops should be avoided in favor of array iterations.' },
  { selector: 'LabeledStatement', message: 'Labels are a form of GOTO.' },
  { selector: 'WithStatement', message: '`with` is disallowed in strict mode.' },
];

const SRC = 'src/web/src';

const LAYERS = [
  'domain', 'api', 'contexts', 'pages', 'components', 'models', 'hooks', 'i18n', 'platform',
  'app', 'types',
];

const ZONE_MESSAGE = 'Layer rule of the design: see "What each layer may do".';

const zone = (target, from, except) => ({
  target: `${SRC}/${target}/**`,
  from: from.map((folder) => `${SRC}/${folder}${folder.endsWith('.tsx') ? '' : '/**'}`),
  ...(except ? { except } : {}),
  message: ZONE_MESSAGE,
});

const without = (...kept) => LAYERS.filter((layer) => !kept.includes(layer));

const MODEL_FORBIDDEN = [
  'contexts', 'api', 'components', 'hooks', 'platform', 'app', 'pages/*/components',
  'pages/*/hooks', 'pages/*/*.tsx',
];

const PREACT_IMPORTS = [
  {
    group: ['preact', 'preact/*', '@preact/*', '@testing-library/preact'],
    message: 'Models are free of Preact.',
  },
];

const reviewer = {
  rules: {
    'arrow-functions': arrowFunctions,
    'default-export-apart': defaultExportApart,
    'describe-under-test': describeUnderTest,
    'no-ui-wording': noUiWording,
    'why-comments': whyComments,
  },
};

// A statement of several lines is a paragraph of its own, with a blank line on each side.
const PARAGRAPHS = [
  'multiline-block-like', 'multiline-const', 'multiline-let', 'multiline-expression',
];

const CAMEL_SVG_ATTRIBUTE = 'JSXAttribute[name.name=/^(stroke|fill|clip|font|marker|stop)[A-Z]/]';

const TESTS = 'tests/web';
const PAGE_FILES = ['src/web/**/*.{ts,tsx}', `${TESTS}/**/*.{ts,tsx}`, 'vite.config.ts'];

// The folders of tests/web whose tests follow the rules of the page's tests (README): a folder
// is added here once its tests are converted, until the list is every folder.
const RULED_TESTS = [
  'app',
  'components',
  'hooks',
  'i18n',
  'platform',
  'support',
  'pages/home',
  'pages/review/hooks',
  'pages/review/components/transcript',
  'pages/review/components/book-log-dialog',
  'pages/review/components/commit-dialog',
  'pages/review/components/details-dialog',
  'pages/review/components/history-dialog',
  'pages/review/components/leave-dialog',
  'pages/review/components/publish-dialog',
  'pages/review/components/entry-detail',
  'pages/review/components/record-diff',
]
  .map((folder) => `${TESTS}/${folder}/**/*.{ts,tsx}`);

// Airbnb's React rules, applied to the Preact app only.
const reactConfigs = [...configs.react.recommended, ...configs.react.typescript]
  .map((config) => ({ ...config, files: PAGE_FILES }));

const config = [
  {
    ignores: ['build/**', 'dist/**', 'packaging/**'],
  },
  plugins.stylistic,
  plugins.importX,
  plugins.typescriptEslint,
  plugins.react,
  plugins.reactA11y,
  plugins.reactHooks,
  ...configs.base.recommended,
  ...configs.base.typescript,
  ...reactConfigs,
  {
    name: 'reviewer/style',
    plugins: { reviewer },
    rules: {
      'reviewer/arrow-functions': 'error',
      'reviewer/default-export-apart': 'error',
      curly: ['error', 'all'],
      '@stylistic/padding-line-between-statements': ['error',
        { blankLine: 'always', prev: '*', next: 'return' },
        { blankLine: 'always', prev: '*', next: PARAGRAPHS },
        { blankLine: 'always', prev: PARAGRAPHS, next: '*' },
      ],
    },
  },
  {
    name: 'reviewer/tooling',
    files: [
      'tests/e2e/**/*.ts', 'tests/eslint/**/*.js', 'playwright.config.ts', 'eslint.config.js',
      'eslint/**/*.js',
    ],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'import-x/no-extraneous-dependencies': ['error', { devDependencies: true }],
      'import-x/extensions': ['error', 'ignorePackages', { js: 'always', ts: 'never' }],
    },
  },
  {
    name: 'reviewer/page',
    files: PAGE_FILES,
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        projectService: false,
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: { react: { pragma: 'h', version: '18' } },
    rules: {
      'react/react-in-jsx-scope': 'off',
      'react/function-component-definition': ['error', {
        namedComponents: 'arrow-function',
        unnamedComponents: 'arrow-function',
      }],
      // An optional prop is a TypeScript optional: undefined means not given, with no default.
      'react/require-default-props': 'off',
      // Preact's own name for a double click. Preact sets an SVG attribute by the name it is
      // given: React's camelCase names (strokeWidth) would be set as written and ignored.
      'react/no-unknown-property': ['error', {
        ignore: ['onDblClick', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'],
      }],
      'import-x/extensions': ['error', 'ignorePackages', {
        js: 'never', jsx: 'never', ts: 'never', tsx: 'never',
      }],
      'no-restricted-syntax': ['error', ...AIRBNB_RESTRICTED_SYNTAX, {
        selector: 'TSUnionType:has(> TSLiteralType)',
        message: 'Use an enum instead of a union of literal types.',
      }, {
        selector: `JSXOpeningElement[name.name=/^[a-z]/] > ${CAMEL_SVG_ATTRIBUTE}`,
        message: 'Preact sets an SVG attribute by its own name: stroke-width, not strokeWidth.',
      }],
      '@stylistic/max-len': ['error', {
        code: 100,
        tabWidth: 2,
        ignoreUrls: true,
        ignoreComments: false,
        ignoreRegExpLiterals: true,
        ignoreStrings: true,
        ignoreTemplateLiterals: true,
      }],
      'import-x/no-extraneous-dependencies': ['error', {
        devDependencies: ['vite.config.ts', `${TESTS}/**`],
      }],
    },
  },
  {
    name: 'reviewer/e2e',
    files: ['tests/e2e/**/*.ts', 'playwright.config.ts'],
    plugins: { reviewer },
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: './tsconfig.e2e.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'reviewer/why-comments': 'error',
      'no-restricted-syntax': ['error', ...AIRBNB_RESTRICTED_SYNTAX, {
        selector: 'TSUnionType:has(> TSLiteralType)',
        message: 'Use an enum instead of a union of literal types.',
      }],
      'import-x/extensions': ['error', 'ignorePackages', {
        js: 'never', ts: 'never',
      }],
      'import-x/prefer-default-export': 'off',
    },
  },
  {
    name: 'reviewer/layers',
    files: ['src/web/**/*.{ts,tsx}', `${TESTS}/**/*.{ts,tsx}`],
    plugins: { reviewer },
    rules: {
      'reviewer/why-comments': 'error',
      'import-x/no-restricted-paths': ['error', {
        zones: [
          zone('domain', without('domain', 'types')),
          zone('api', without('domain', 'api', 'types')),
          zone('models', MODEL_FORBIDDEN.concat('pages')),
          zone('pages/*/models', MODEL_FORBIDDEN),
          zone('pages', ['api', 'contexts/services']),
          zone('components', ['api', 'contexts/services']),
          zone('contexts', ['pages', 'components']),
          zone('hooks', ['api', 'contexts/services']),
          zone('i18n', ['contexts/services']),
          zone('platform', ['contexts/services']),
        ],
      }],
    },
  },
  {
    // A `types/` directory holds only declarations. It may name anything in any layer, but only
    // as a type: no import of it runs, so it adds no import cycle at run time.
    name: 'reviewer/types',
    files: [`${SRC}/types/**/*.ts`, `${SRC}/**/types/**/*.ts`],
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', {
        prefer: 'type-imports',
        fixStyle: 'separate-type-imports',
      }],
      'import-x/consistent-type-specifier-style': ['error', 'prefer-top-level'],
      'no-restricted-syntax': ['error', ...AIRBNB_RESTRICTED_SYNTAX, {
        selector: 'TSUnionType:has(> TSLiteralType)',
        message: 'Use an enum instead of a union of literal types.',
      }, {
        selector: ':matches(Program, ExportNamedDeclaration, ExportDefaultDeclaration) > '
          + ':matches(VariableDeclaration, FunctionDeclaration, ClassDeclaration, '
          + 'TSEnumDeclaration, ExpressionStatement)',
        message: 'A types/ file holds only interfaces and type aliases: no code runs here.',
      }],
    },
  },
  {
    name: 'reviewer/models',
    files: [`${SRC}/models/**/*.{ts,tsx}`, `${SRC}/pages/*/models/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': ['error', { patterns: PREACT_IMPORTS }] },
  },
  {
    name: 'reviewer/test-rules',
    files: RULED_TESTS,
    plugins: { reviewer },
    rules: { 'reviewer/no-ui-wording': 'error' },
  },
  {
    name: 'reviewer/test-files',
    files: RULED_TESTS.map((glob) => glob.replace('*.{ts,tsx}', '*.test.{ts,tsx}')),
    plugins: { reviewer },
    rules: { 'reviewer/describe-under-test': 'error' },
  },
  {
    name: 'reviewer/size',
    files: [`${SRC}/**/*.tsx`, `${TESTS}/support/**/*.tsx`],
    ignores: [`${TESTS}/**/*.test.tsx`],
    rules: { 'max-lines': ['error', { max: 150, skipBlankLines: true }] },
  },
];

export default config;
