import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import whyComments from '../../eslint/why-comments.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } });

tester.run('why-comments', whyComments, {
  valid: [
    '// WHY: Preact must not re-render under the caret.\nconst a = 1;',
    '// eslint-disable-next-line no-console',
    '/* eslint-disable no-console */\n/* eslint-enable no-console */',
    '// @ts-expect-error jsdom has no layout\nconst a = 1;',
    '// @ts-ignore\nconst a = 1;',
    '/// <reference types="vite/client" />',
    '// WHY: one\nconst a = 1;\n// WHY: two',
  ],
  invalid: [
    { code: "// The server's answer.\nconst a = 1;", errors: [{ messageId: 'onlyWhy' }] },
    { code: '/* block */', errors: [{ messageId: 'onlyWhy' }] },
    { code: '/** doc */\nconst a = 1;', errors: [{ messageId: 'onlyWhy' }] },
    { code: '// WHY:\nconst a = 1;', errors: [{ messageId: 'onlyWhy' }] },
    { code: '/* WHY: block form */', errors: [{ messageId: 'onlyWhy' }] },
    {
      code: '// WHY: first\n// WHY: second\nconst a = 1;',
      errors: [{ messageId: 'oneLine', line: 2 }],
    },
  ],
});
