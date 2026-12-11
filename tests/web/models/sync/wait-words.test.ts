import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import WaitWords from '@models/sync/wait-words';
import { tc } from '../../support/words';

const en = new Translator();
const uk = new Translator(Language.Ukrainian);

const minutes = (count: number): string => `${count} ${tc(count, 'minute')}`;
const hours = (count: number): string => `${count} ${tc(count, 'hour')}`;

const FORMS = Translator.dictionaries[Language.Ukrainian];
const [ONE_MINUTE, FEW_MINUTES, MANY_MINUTES] = FORMS.minute as readonly string[];
const [, FEW_HOURS, MANY_HOURS] = FORMS.hour as readonly string[];

describe('WaitWords', () => {
  it('a wait of up to an hour is said in minutes', () => {
    expect(WaitWords.say(5, en)).toBe(minutes(5));
    expect(WaitWords.say(60, en)).toBe(minutes(60));
  });

  it('a wait is rounded up to a whole minute, and is never less than one', () => {
    expect(WaitWords.say(4.2, en)).toBe(minutes(5));
    expect(WaitWords.say(0, en)).toBe(minutes(1));
    expect(WaitWords.say(-3, en)).toBe(minutes(1));
  });

  it('a wait past an hour is said in hours, rounded up', () => {
    expect(WaitWords.say(61, en)).toBe(hours(2));
    expect(WaitWords.say(180, en)).toBe(hours(3));
    expect(WaitWords.say(181, en)).toBe(hours(4));
  });

  it('a wait of a day is said as 24 hours', () => {
    expect(WaitWords.say(1440, en)).toBe(hours(24));
  });

  it('a Ukrainian wait takes the plural form of its number', () => {
    expect(WaitWords.say(1, uk)).toBe(`1 ${ONE_MINUTE}`);
    expect(WaitWords.say(3, uk)).toBe(`3 ${FEW_MINUTES}`);
    expect(WaitWords.say(11, uk)).toBe(`11 ${MANY_MINUTES}`);
    expect(WaitWords.say(21, uk)).toBe(`21 ${ONE_MINUTE}`);
    expect(WaitWords.say(120, uk)).toBe(`2 ${FEW_HOURS}`);
    expect(WaitWords.say(300, uk)).toBe(`5 ${MANY_HOURS}`);
  });
});
