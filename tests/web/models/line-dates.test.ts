import {
  afterEach, beforeEach, describe, expect, it,
} from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import LineDates from '@models/line-dates';
import { t } from '../support/words';
import { tu } from '../support/ukrainian-words';

const NOW = new Date('2026-11-29T12:00:00.000Z');
const clock = (): Date => NOW;

describe('LineDates', () => {
  const zone = process.env.TZ;

  // WHY: a day is counted on the local calendar: the tests pin the zone they were written for.
  beforeEach(() => {
    process.env.TZ = 'UTC';
  });

  afterEach(() => {
    if (zone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = zone;
    }
  });

  it('today and yesterday are words in each language', () => {
    const en = new LineDates(new Translator(), clock);
    expect(en.format('2026-11-29T10:00:00.000Z')).toBe(t('lineToday'));
    expect(en.format('2026-11-28T10:00:00.000Z')).toBe(t('lineYesterday'));
    const uk = new LineDates(new Translator(Language.Ukrainian), clock);
    expect(uk.format('2026-11-29T10:00:00.000Z')).toBe(tu('lineToday'));
    expect(uk.format('2026-11-28T10:00:00.000Z')).toBe(tu('lineYesterday'));
  });

  it('an earlier day is its date, written the way each language writes it', () => {
    expect(new LineDates(new Translator(), clock).format('2026-11-27T12:00:00.000Z')).toBe('Nov 27, 2026');
    const uk = new LineDates(new Translator(Language.Ukrainian), clock);
    expect(uk.format('2026-11-27T12:00:00.000Z')).toBe('27.11.2026');
    expect(uk.format('2025-01-05T12:00:00.000Z')).toBe('05.01.2025');
  });

  it('a time that cannot be read is shown as it came', () => {
    expect(new LineDates(new Translator(), clock).format('soon')).toBe('soon');
  });

  it('a time ahead of the clock is shown as its date', () => {
    expect(new LineDates(new Translator(), clock).format('2026-12-01T12:00:00.000Z')).toBe('Dec 1, 2026');
  });

  it('days are counted on the calendar, also across a change of the clocks far east', () => {
    process.env.TZ = 'Pacific/Auckland';
    const dates = new LineDates(new Translator(), () => new Date('2026-09-27T23:00:00.000Z'));
    expect(dates.format('2026-09-26T22:00:00.000Z')).toBe(t('lineYesterday'));
    expect(dates.format('2026-09-27T20:00:00.000Z')).toBe(t('lineToday'));
  });
});
