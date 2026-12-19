import type { Translator } from '@i18n/translator';

// WHY: what one place has found so far, and whether it holds more than is shown.
export interface FoundCount {
  readonly books: number;
  readonly moreBooks: boolean;
  readonly records: number;
  readonly moreRecords: boolean;
}

// WHY: the line over the results: how many records and books were found, and in how many places.
class SearchSummary {
  constructor(private readonly i18n: Translator) {}

  text(places: readonly FoundCount[]): string | null {
    const found = places.filter((place) => place.books + place.records > 0);

    if (found.length === 0) {
      return null;
    }

    const records = found.reduce((sum, place) => sum + place.records, 0);
    const books = found.reduce((sum, place) => sum + place.books, 0);

    const parts = [
      this.count(records, found.some((place) => place.moreRecords), 'searchSummaryRecords'),
      this.count(books, found.some((place) => place.moreBooks), 'searchSummaryBooks'),
    ].filter((part): part is string => part !== null);

    const { i18n } = this;

    return i18n.tc(found.length, 'searchSummaryPlaces', {
      found: parts.join(', '), count: found.length,
    });
  }

  private count(count: number, more: boolean, key: string): string | null {
    if (count === 0) {
      return null;
    }

    return this.i18n.tc(count, key, { count: more ? `${count}+` : count });
  }
}

export default SearchSummary;
