import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Language } from '../src/web/assets/ts/i18n/dictionary.js';
import { Translator } from '../src/web/assets/ts/i18n/translator.js';

const { dictionaries } = Translator;
const en = dictionaries[Language.English];
const uk = dictionaries[Language.Ukrainian];

// Every string exists in both languages, with the same {placeholders}.
test('English and Ukrainian have the same keys and placeholders', () => {
  const holes = (text: unknown): string[] => (
    typeof text === 'string' ? (text.match(/\{\w+\}/g) ?? []).sort() : []);
  assert.deepEqual(Object.keys(uk).sort(), Object.keys(en).sort());
  Object.keys(en).forEach((key) => {
    assert.deepEqual(holes(uk[key]), holes(en[key]), key);
    assert.equal(typeof uk[key], typeof en[key], key);
  });
  assert.deepEqual(Object.keys(uk.types).sort(), Object.keys(en.types).sort());
});

test('counted nouns take the right form', () => {
  const form = (n: number, forms: readonly string[]): string | undefined => (
    forms[Translator.pluralForm(n, forms)]);
  assert.equal(form(1, en.issue), 'issue');
  assert.equal(form(2, en.issue), 'issues');
  assert.deepEqual(
    [1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => form(n, uk.issue)),
    ['сумнів', 'сумніви', 'сумнівів', 'сумнівів', 'сумнівів', 'сумнів', 'сумніви', 'сумнівів', 'сумнівів'],
  );
});

test('a language not chosen follows the system', () => {
  assert.equal(Translator.resolveLanguage('uk', 'en-US'), Language.Ukrainian);
  assert.equal(Translator.resolveLanguage('', 'uk-UA'), Language.Ukrainian);
  assert.equal(Translator.resolveLanguage('', 'de-DE'), Language.English);
  assert.equal(Translator.resolveLanguage('fr'), Language.English);
});

test('nothing speaks of a spec before 1.0', () => {
  [en, uk].forEach((dictionary) => {
    assert.doesNotMatch(JSON.stringify(dictionary), /before spec|migrate/);
  });
});
