import Enums from '@domain/enums';
import { type Dictionary, Language } from './dictionary';
import en from './en';
import uk from './uk';

export type Values = Readonly<Record<string, string | number>>;

export class Translator {
  static readonly dictionaries: Readonly<Record<Language, Dictionary>> = {
    [Language.English]: en,
    [Language.Ukrainian]: uk,
  };

  constructor(private readonly current: Language = Language.English) {}

  get language(): Language {
    return this.current;
  }

  private get dictionary(): Dictionary {
    return Translator.dictionaries[this.current];
  }

  static resolveLanguage(code: string, systemLanguage = ''): Language {
    const known = Enums.parse(Language, code);

    if (known) {
      return known;
    }

    return systemLanguage.toLowerCase().startsWith(Language.Ukrainian)
      ? Language.Ukrainian
      : Language.English;
  }

  static pluralForm(count: number, forms: readonly string[]): number {
    if (forms.length === 2) {
      return count === 1 ? 0 : 1;
    }

    const ten = count % 10;
    const hundred = count % 100;

    if (ten === 1 && hundred !== 11) {
      return 0;
    }

    return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 1 : 2;
  }

  t(key: string, values?: Values): string {
    const text = this.dictionary[key] ?? en[key];

    if (typeof text !== 'string') {
      return key;
    }

    if (!values) {
      return text;
    }

    return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
  }

  tn(count: number, key: string): string {
    const forms = this.dictionary[key];

    if (!Array.isArray(forms)) {
      return `${count}`;
    }

    return `${count} ${String(forms[Translator.pluralForm(count, forms)])}`;
  }

  tc(count: number, key: string, values?: Values): string {
    const forms = this.dictionary[key] ?? en[key];

    if (!Array.isArray(forms)) {
      return key;
    }

    const text = String(forms[Translator.pluralForm(count, forms)]);

    if (!values) {
      return text;
    }

    return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
  }

  type(type: string): string {
    return this.dictionary.types[type] ?? type;
  }

  server(message: string): string {
    return this.dictionary.server[message] ?? message;
  }
}
