import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import WaitWords from '@models/sync/wait-words';

const en = new Translator();
const uk = new Translator(Language.Ukrainian);

describe('WaitWords', () => {
  it('a wait of up to an hour is said in minutes', () => {
    expect(WaitWords.say(5, en)).toBe('5 minutes');
    expect(WaitWords.say(60, en)).toBe('60 minutes');
  });

  it('a wait is rounded up to a whole minute, and is never less than one', () => {
    expect(WaitWords.say(4.2, en)).toBe('5 minutes');
    expect(WaitWords.say(0, en)).toBe('1 minute');
    expect(WaitWords.say(-3, en)).toBe('1 minute');
  });

  it('a wait past an hour is said in hours, rounded up', () => {
    expect(WaitWords.say(61, en)).toBe('2 hours');
    expect(WaitWords.say(180, en)).toBe('3 hours');
    expect(WaitWords.say(181, en)).toBe('4 hours');
  });

  it('a wait of a day is said as 24 hours', () => {
    expect(WaitWords.say(1440, en)).toBe('24 hours');
  });

  it('a Ukrainian wait takes the plural form of its number', () => {
    expect(WaitWords.say(1, uk)).toBe('1 хвилину');
    expect(WaitWords.say(3, uk)).toBe('3 хвилини');
    expect(WaitWords.say(11, uk)).toBe('11 хвилин');
    expect(WaitWords.say(21, uk)).toBe('21 хвилину');
    expect(WaitWords.say(120, uk)).toBe('2 години');
    expect(WaitWords.say(300, uk)).toBe('5 годин');
  });
});
