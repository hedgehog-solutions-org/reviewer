import { RuleTester } from 'eslint';
import { parser } from 'typescript-eslint';
import { describe, it } from 'vitest';
import defaultExportApart from '../../eslint/default-export-apart.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parser, ecmaVersion: 2022, sourceType: 'module' },
});

tester.run('default-export-apart', defaultExportApart, {
  valid: [
    'class Book {}\n\nexport default Book;',
    'const read = () => 1;\n\nexport default read;',
  ],
  invalid: [
    {
      code: 'export default class Book {\n  id = 1;\n}',
      output: 'class Book {\n  id = 1;\n}\n\nexport default Book;',
      errors: [{ messageId: 'apart' }],
    },
    {
      code: 'export default abstract class Base {}',
      output: 'abstract class Base {}\n\nexport default Base;',
      errors: [{ messageId: 'apart' }],
    },
    {
      code: 'export default function read() { return 1; }',
      output: 'function read() { return 1; }\n\nexport default read;',
      errors: [{ messageId: 'apart' }],
    },
    { code: 'export default class {}', errors: [{ messageId: 'named' }] },
    { code: 'export default { a: 1 };', errors: [{ messageId: 'named' }] },
    { code: 'export default [1];', errors: [{ messageId: 'named' }] },
  ],
});
