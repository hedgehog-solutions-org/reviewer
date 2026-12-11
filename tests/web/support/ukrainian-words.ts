import uk from '@i18n/uk';
import { Language } from '@i18n/dictionary';
import { Translator, type Values } from '@i18n/translator';

const ukrainian = new Translator(Language.Ukrainian);

// WHY: a key the Ukrainian dictionary lacks would show the English words; here it fails the test.
const known = (key: string, plural: boolean): string => {
  const words = uk[key];

  if (plural ? !Array.isArray(words) : typeof words !== 'string') {
    throw new Error(`The Ukrainian dictionary has no ${plural ? 'plural ' : ''}words "${key}"`);
  }

  return key;
};

// WHY: the Ukrainian words a test checks are the dictionary's: a rewording breaks no test.
export const tu = (key: string, values?: Values): string => ukrainian.t(known(key, false), values);

export const tcu = (count: number, key: string, values?: Values): string => (
  ukrainian.tc(count, known(key, true), values)
);

// WHY: a refusal the Ukrainian dictionary does not translate would show as the server said it.
export const ukrainianServerWords = (phrase: string): string => {
  const words = uk.server[phrase];

  if (words === undefined) {
    throw new Error(`The Ukrainian dictionary has no server words "${phrase}"`);
  }

  return words;
};
