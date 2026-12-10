import { describe, expect, it } from 'vitest';
import { Translator } from '@i18n/translator';
import { t, tc } from './words';

const english = new Translator();
const VALUES = { version: '1.2', spec: '1.0' };

describe('t()', () => {
  it('gives the words of a key as the page says them in English, its values put in', () => {
    expect(t('version', VALUES)).toBe(english.t('version', VALUES));
    expect(t('version', VALUES)).toContain(VALUES.version);
  });

  it('fails on a key the dictionary does not have, where the page would show the key', () => {
    expect(() => t('no such key')).toThrow(/no such key/);
  });

  it('fails on a key of counted words, which tc() says', () => {
    expect(() => t('issue')).toThrow(/issue/);
  });

  describe('tc()', () => {
    it('gives the counted words in the form of the count, their values put in', () => {
      expect(tc(1, 'pulledAccepted', { count: 1 })).toBe(english.tc(1, 'pulledAccepted', { count: 1 }));
      expect(tc(3, 'pulledAccepted', { count: 3 })).toBe(english.tc(3, 'pulledAccepted', { count: 3 }));
    });

    it('fails on a key that has no counted words', () => {
      expect(() => tc(2, 'version')).toThrow(/version/);
    });
  });
});
