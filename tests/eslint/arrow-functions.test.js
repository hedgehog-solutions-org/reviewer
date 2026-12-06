import { RuleTester } from 'eslint';
import { parser } from 'typescript-eslint';
import { describe, it } from 'vitest';
import arrowFunctions from '../../eslint/arrow-functions.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser,
    ecmaVersion: 2022,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const errors = [{ messageId: 'arrow' }];

tester.run('arrow-functions', arrowFunctions, {
  valid: [
    'const Localized = () => null;',
    'const read = async () => 1;',
    'function* steps() { yield 1; }',
    'function Counter() { this.count = 0; }',
    'function all() { return arguments.length; }',
    'function Once() { return new.target; }',
    'function Book() {}\nexport const book = new Book();',
    'declare function read(): number;',
    'export default function () { return 1; }',
    'class Book { title() { return 1; } }',
  ],
  invalid: [
    {
      code: 'function Localized() {\n  return null;\n}',
      output: 'const Localized = () => {\n  return null;\n};',
      errors,
    },
    {
      code: 'export function sum(a: number, b: number): number { return a + b; }',
      output: 'export const sum = (a: number, b: number): number => { return a + b; };',
      errors,
    },
    {
      code: 'export default function DesktopWindow() {}',
      output: 'const DesktopWindow = () => {};\n\nexport default DesktopWindow;',
      errors,
    },
    {
      code: 'export default async function load(id: string) { return id; }',
      output: 'const load = async (id: string) => { return id; };\n\nexport default load;',
      errors,
    },
    {
      filename: 'first.ts',
      code: 'function first<T>(items: T[]): T | undefined { return items[0]; }',
      output: 'const first = <T>(items: T[]): T | undefined => { return items[0]; };',
      errors,
    },
    {
      filename: 'first.tsx',
      code: 'function first<T>(items: T[]) { return items[0]; }',
      output: 'const first = <T,>(items: T[]) => { return items[0]; };',
      errors,
    },
    {
      filename: 'first.tsx',
      code: 'function first<T extends object>(items: T[]) { return items[0]; }',
      output: 'const first = <T extends object>(items: T[]) => { return items[0]; };',
      errors,
    },
    {
      code: 'function isText(value: unknown): value is string { return true; }',
      output: 'const isText = (value: unknown): value is string => { return true; };',
      errors,
    },
    {
      code: 'function outer() { function inner() { return this; } return inner; }',
      output: 'const outer = () => { function inner() { return this; } return inner; };',
      errors,
    },
    {
      code: 'function depth(node) { return node ? depth(node.parent) + 1 : 0; }',
      output: 'const depth = (node) => { return node ? depth(node.parent) + 1 : 0; };',
      errors,
    },
    { code: 'start();\nfunction start() {}', output: null, errors },
    {
      code: 'function read(key: string): string;\nfunction read(key: number): number;\n'
        + 'function read(key: unknown) { return key; }',
      output: null,
      errors,
    },
  ],
});
