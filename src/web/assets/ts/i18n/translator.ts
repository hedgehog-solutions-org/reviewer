// The interface in English and Ukrainian. Static text in index.html carries
// data-i18n="key" (its text) or data-i18n-title="key" (its tooltip).
import Enums from '../core/enums.js';
import { type Dictionary, Language } from './dictionary.js';
import en from './en.js';
import uk from './uk.js';

export type Values = Readonly<Record<string, string | number>>;

export class Translator {
  static readonly dictionaries: Readonly<Record<Language, Dictionary>> = {
    [Language.English]: en,
    [Language.Ukrainian]: uk,
  };

  private current = Language.English;

  get language(): Language {
    return this.current;
  }

  private get dictionary(): Dictionary {
    return Translator.dictionaries[this.current];
  }

  // A language not chosen yet ('') follows the system: Ukrainian on a Ukrainian system,
  // English elsewhere.
  static resolveLanguage(code: string, systemLanguage = ''): Language {
    const known = Enums.parse(Language, code);
    if (known) return known;
    return systemLanguage.toLowerCase().startsWith(Language.Ukrainian)
      ? Language.Ukrainian
      : Language.English;
  }

  // Which of a counted noun's forms goes with `count`: English has two, Ukrainian three
  // (1 сумнів, 2-4 сумніви, 5-20 сумнівів, 21 сумнів …).
  static pluralForm(count: number, forms: readonly string[]): number {
    if (forms.length === 2) return count === 1 ? 0 : 1;
    const ten = count % 10;
    const hundred = count % 100;
    if (ten === 1 && hundred !== 11) return 0;
    return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 1 : 2;
  }

  // A string, with {name} filled in from `values`; the key itself when there is none.
  t(key: string, values?: Values): string {
    const text = this.dictionary[key] ?? en[key];
    if (typeof text !== 'string') return key;
    if (!values) return text;
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
  }

  // A counted noun in the right form: "3 issues", "3 сумніви".
  tn(count: number, key: string): string {
    const forms = this.dictionary[key];
    if (!Array.isArray(forms)) return `${count}`;
    return `${count} ${String(forms[Translator.pluralForm(count, forms)])}`;
  }

  type(type: string): string {
    return this.dictionary.types[type] ?? type;
  }

  // A message from the server in the current language.
  server(message: string): string {
    return this.dictionary.server[message] ?? message;
  }

  setLanguage(code: string): void {
    this.current = Translator.resolveLanguage(code, navigator.language);
    this.apply();
  }

  private apply(): void {
    document.documentElement.lang = this.current;
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element) => {
      element.textContent = this.t(element.dataset.i18n ?? '');
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((element) => {
      element.title = this.t(element.dataset.i18nTitle ?? '');
    });
  }
}
