import type { Translator } from '@i18n/translator';

class WaitWords {
  private static readonly HOUR = 60;

  static say(minutes: number, i18n: Translator): string {
    const whole = Math.max(1, Math.ceil(minutes));

    if (whole <= WaitWords.HOUR) {
      return i18n.tn(whole, 'minute');
    }

    return i18n.tn(Math.ceil(whole / WaitWords.HOUR), 'hour');
  }
}

export default WaitWords;
