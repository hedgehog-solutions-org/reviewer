import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';

const { dictionaries } = Translator;
const en = dictionaries[Language.English];
const uk = dictionaries[Language.Ukrainian];

describe('Translator', () => {
  it('English and Ukrainian have the same keys and placeholders', () => {
    const holes = (text: unknown): string[] => {
      if (Array.isArray(text)) {
        return [...new Set(text.flatMap((form) => holes(form)))].sort();
      }

      return typeof text === 'string' ? (text.match(/\{\w+\}/g) ?? []).sort() : [];
    };

    expect(Object.keys(uk).sort()).toEqual(Object.keys(en).sort());

    Object.keys(en).forEach((key) => {
      expect(holes(uk[key]), key).toEqual(holes(en[key]));
      expect(typeof uk[key], key).toBe(typeof en[key]);
    });

    expect(Object.keys(uk.types).sort()).toEqual(Object.keys(en.types).sort());
  });

  it('counted nouns take the right form', () => {
    const form = (n: number, forms: readonly string[]): string | undefined => (
      forms[Translator.pluralForm(n, forms)]
    );

    expect(form(1, en.issue)).toBe('issue');
    expect(form(2, en.issue)).toBe('issues');

    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => form(n, uk.issue))).toEqual([
      'сумнів', 'сумніви', 'сумнівів', 'сумнівів', 'сумнівів', 'сумнів', 'сумніви', 'сумнівів', 'сумнівів',
    ]);
  });

  it('a language not chosen follows the system', () => {
    expect(Translator.resolveLanguage('uk', 'en-US')).toBe(Language.Ukrainian);
    expect(Translator.resolveLanguage('', 'uk-UA')).toBe(Language.Ukrainian);
    expect(Translator.resolveLanguage('', 'de-DE')).toBe(Language.English);
    expect(Translator.resolveLanguage('fr')).toBe(Language.English);
  });

  it('nothing speaks of a spec before 1.0', () => {
    [en, uk].forEach((dictionary) => {
      expect(JSON.stringify(dictionary)).not.toMatch(/before spec|migrate/);
    });
  });

  it('a counted sentence takes the form of its count, its placeholders filled', () => {
    const english = new Translator();
    expect(english.tc(1, 'pulledAccepted', { count: 1 })).toBe('1 of your items was accepted');
    expect(english.tc(3, 'pulledAccepted', { count: 3 })).toBe('3 of your items were accepted');
    expect(english.tc(3, 'issue')).toBe('issues');
    expect(english.tc(3, 'nothing such')).toBe('nothing such');
  });

  it('a string has its placeholders filled and falls back to the key', () => {
    const english = new Translator();
    expect(english.t('version', { version: '1.2', spec: '0.9' })).toBe('Version 1.2 · spec 0.9');
    expect(english.t('version')).toBe('Version {version} · spec {spec}');
    expect(english.t('no such key')).toBe('no such key');
  });

  it('a counted noun is written with its count, in the language of the translator', () => {
    expect(new Translator().tn(3, 'issue')).toBe('3 issues');
    expect(new Translator(Language.Ukrainian).tn(3, 'issue')).toBe('3 сумніви');
    expect(new Translator().tn(3, 'no such noun')).toBe('3');
  });

  it('a translator speaks the one language it was made for', () => {
    expect(new Translator().language).toBe(Language.English);
    expect(new Translator(Language.Ukrainian).language).toBe(Language.Ukrainian);
    expect(new Translator(Language.Ukrainian).t('theme')).toBe(uk.theme);
  });

  it('a record type and a server message are translated, else kept as they are', () => {
    const ukrainian = new Translator(Language.Ukrainian);
    const [type, translated] = Object.entries(uk.types)[0] ?? ['', ''];
    expect(ukrainian.type(type)).toBe(translated);
    expect(ukrainian.type('unknown-type')).toBe('unknown-type');
    const [message, said] = Object.entries(uk.server)[0] ?? ['', ''];
    expect(ukrainian.server(message)).toBe(said);
    expect(ukrainian.server('Something else')).toBe('Something else');
  });
});
