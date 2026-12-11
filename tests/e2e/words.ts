import type { Dictionary } from '../../src/web/src/i18n/dictionary';
import en from '../../src/web/src/i18n/en';
import uk from '../../src/web/src/i18n/uk';

type Values = Readonly<Record<string, string | number>>;

// WHY: a key the dictionary lacks fails here, where the page would show the key as it is.
const wordsOf = (dictionary: Dictionary, key: string, values?: Values): string => {
  const words = dictionary[key];

  if (typeof words !== 'string') {
    throw new Error(`The dictionary has no words "${key}"`);
  }

  return words.replace(/\{(\w+)\}/g, (whole, name: string) => String(values?.[name] ?? whole));
};

export const t = (key: string, values?: Values): string => wordsOf(en, key, values);

export const ukrainian = (key: string, values?: Values): string => wordsOf(uk, key, values);
