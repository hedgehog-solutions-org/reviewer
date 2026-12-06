import { Language } from '@i18n/dictionary';
import type { Translator } from '@i18n/translator';

class LineDates {
  private static readonly FORMATS: Readonly<Record<Language, Intl.DateTimeFormatOptions>> = {
    [Language.English]: { month: 'short', day: 'numeric', year: 'numeric' },
    [Language.Ukrainian]: { day: '2-digit', month: '2-digit', year: 'numeric' },
  };

  private static readonly DAY = 86400000;

  private readonly formats = new Map<string, Intl.DateTimeFormat>();

  constructor(
    private readonly i18n: Translator,
    private readonly now: () => Date = () => new Date(),
  ) {}

  format(iso: string): string {
    const time = new Date(iso);

    if (Number.isNaN(time.getTime())) {
      return iso;
    }

    const today = LineDates.day(this.now());
    const day = LineDates.day(time);

    if (day === today) {
      return this.i18n.t('lineToday');
    }

    if (day === today - 1) {
      return this.i18n.t('lineYesterday');
    }

    const { language } = this.i18n;
    let format = this.formats.get(language);

    if (!format) {
      format = new Intl.DateTimeFormat(language, LineDates.FORMATS[language]);
      this.formats.set(language, format);
    }

    return format.format(time);
  }

  private static day(time: Date): number {
    return Date.UTC(time.getFullYear(), time.getMonth(), time.getDate()) / LineDates.DAY;
  }
}

export default LineDates;
