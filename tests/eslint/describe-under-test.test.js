/* eslint-disable no-template-curly-in-string -- the code under test is written as strings */
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import describeUnderTest from '../../eslint/describe-under-test.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } });

tester.run('describe-under-test', describeUnderTest, {
  valid: [
    "describe('<RepositoriesPanel>', () => {\n  it('adds a repository', () => {});\n});",
    "describe('useDelay()', () => {});",
    "describe('fakeHttp()', () => {});",
    "describe('HistoryApi', () => {});",
    "describe('dialogStack', () => {});",
    'describe(`Translator`, () => {});',
    "const a = 1;\ndescribe('<Dialog>', () => {\n  describe('closed', () => {});\n});",
    "describe.skip('<Dialog>', () => {});",
  ],
  invalid: [
    { code: 'const a = 1;', errors: [{ messageId: 'none' }] },
    {
      code: "describe('<Dialog>', () => {});\ndescribe('<Box>', () => {});",
      errors: [{ messageId: 'many', line: 2 }],
    },
    {
      code: "describe('<Dialog>', () => {});\nit('closes', () => {});",
      errors: [{ messageId: 'outside', line: 2 }],
    },
    {
      code: "test('closes', () => {});\ndescribe('<Dialog>', () => {});",
      errors: [{ messageId: 'outside', line: 1 }],
    },
    { code: "describe('the home page', () => {});", errors: [{ messageId: 'name' }] },
    { code: "describe('Dialog closes', () => {});", errors: [{ messageId: 'name' }] },
    { code: "describe('<dialog>', () => {});", errors: [{ messageId: 'name' }] },
    { code: 'describe(name, () => {});', errors: [{ messageId: 'name' }] },
    { code: 'describe(`<${name}>`, () => {});', errors: [{ messageId: 'name' }] },
    { code: "describe.each([1])('Box %s', () => {});", errors: [{ messageId: 'name' }] },
  ],
});
