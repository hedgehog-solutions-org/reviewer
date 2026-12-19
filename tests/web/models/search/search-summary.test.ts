import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import SearchSummary from '@models/search/search-summary';
import { tc } from '../../support/words';
import { tcu } from '../../support/ukrainian-words';

const english = new SearchSummary(new Translator());

const found = (books: number, records: number, more = false) => ({
  books, moreBooks: more, records, moreRecords: more,
});

const records = (count: number | string, n = Number(count)) => tc(n, 'searchSummaryRecords', { count });
const books = (count: number | string, n = Number(count)) => tc(n, 'searchSummaryBooks', { count });
const places = (what: string, count: number) => tc(count, 'searchSummaryPlaces', { found: what, count });

describe('SearchSummary', () => {
  it('counts the records, then the books, in the places that found any', () => {
    expect(english.text([found(2, 3), found(0, 4), found(0, 0)]))
      .toBe(places(`${records(7)}, ${books(2)}`, 2));
  });

  it('leaves out a kind that nothing was found of', () => {
    expect(english.text([found(5, 0)])).toBe(places(books(5), 1));
    expect(english.text([found(0, 1)])).toBe(places(records(1), 1));
  });

  it('adds a plus where a place has more to load', () => {
    expect(english.text([found(20, 0, true), found(2, 0)]))
      .toBe(places(books('22+', 22), 2));
  });

  it('says nothing when nothing was found', () => {
    expect(english.text([found(0, 0)])).toBeNull();
    expect(english.text([])).toBeNull();
  });

  it('speaks Ukrainian in its own plural forms', () => {
    const ukrainian = new SearchSummary(new Translator(Language.Ukrainian));
    const five = tcu(5, 'searchSummaryRecords', { count: 5 });
    expect(ukrainian.text([found(0, 2), found(0, 3)])).toBe(tcu(2, 'searchSummaryPlaces', { found: five, count: 2 }));
  });
});
