import en from '@i18n/en';
import { Language } from '@i18n/dictionary';
import { Translator, type Values } from '@i18n/translator';

const english = new Translator(Language.English);

// WHY: the page shows a key it does not know as it is; here a key that is not there fails the test.
const known = (key: string, plural: boolean): string => {
  const words = en[key];

  if (plural ? !Array.isArray(words) : typeof words !== 'string') {
    throw new Error(`The English dictionary has no ${plural ? 'plural ' : ''}words "${key}"`);
  }

  return key;
};

// WHY: the words a test checks are the dictionary's, so a change of wording breaks no test.
export const t = (key: string, values?: Values): string => english.t(known(key, false), values);

export const tc = (count: number, key: string, values?: Values): string => (
  english.tc(count, known(key, true), values)
);
