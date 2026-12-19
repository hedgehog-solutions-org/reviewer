import { describe, expect, it } from 'vitest';

import { RecordType } from '@domain/book';
import SearchAsk, { Match, NO_FILTERS } from '@domain/search';

describe('SearchAsk', () => {
  it('the page asks at 90, with no filter set', () => {
    expect(NO_FILTERS.match).toBe(Match.Typos);
    expect(SearchAsk.filtered(NO_FILTERS)).toBe(false);
  });

  it('a match other than 90 is no filter; any filter set is', () => {
    expect(SearchAsk.filtered({ ...NO_FILTERS, match: Match.Exact })).toBe(false);
    expect(SearchAsk.filtered({ ...NO_FILTERS, types: [RecordType.Death] })).toBe(true);
    expect(SearchAsk.filtered({ ...NO_FILTERS, yearTo: 1900 })).toBe(true);
    expect(SearchAsk.filtered({ ...NO_FILTERS, reference: '127' })).toBe(true);
  });

  it('two asks are the same when every part of them is', () => {
    const births = () => ({ ...NO_FILTERS, types: [RecordType.Birth] });
    expect(SearchAsk.same(births(), births())).toBe(true);
    expect(SearchAsk.same(NO_FILTERS, { ...NO_FILTERS, match: Match.Broad })).toBe(false);
    expect(SearchAsk.same(NO_FILTERS, { ...NO_FILTERS, place: 'Гатне' })).toBe(false);
  });

  it('a filter\'s text is kept without the spaces at its ends, the same as one typed without them', () => {
    const spaced = SearchAsk.trimmed({
      ...NO_FILTERS, place: ' Гатне ', archive: 'ДАКО ', reference: ' ',
    });

    expect([spaced.place, spaced.archive, spaced.reference]).toEqual(['Гатне', 'ДАКО', '']);
    expect(SearchAsk.same(spaced, { ...NO_FILTERS, place: 'Гатне', archive: 'ДАКО' })).toBe(true);
  });

  it('the next looser match follows each, and there is none after 30', () => {
    const all = [Match.Exact, Match.Typos, Match.Similar, Match.Broad, Match.LongShot];

    expect(all.map(SearchAsk.looser))
      .toEqual([Match.Typos, Match.Similar, Match.Broad, Match.LongShot, null]);
  });

  it('a record of no type, or one none of the three, is of the other type', () => {
    expect([SearchAsk.recordType('birth'), SearchAsk.recordType('census'), SearchAsk.recordType(undefined)])
      .toEqual([RecordType.Birth, RecordType.Other, RecordType.Other]);
  });

  it('a year is a whole number from 1 to 9999, anything else is none', () => {
    expect([' 1848 ', '1', '9999'].map(SearchAsk.year)).toEqual([1848, 1, 9999]);

    expect(['', '0', '10000', '18a', '-5', '18.5'].map(SearchAsk.year).every((year) => year === null))
      .toBe(true);
  });
});
