import type { SearchFilters } from '@typings/search-filters';
import { RecordType } from './book';

// WHY: the protocol's levels of "How close a word must be", closest first.
export enum Match {
  Exact = 100,
  Typos = 90,
  Similar = 75,
  Broad = 50,
  LongShot = 30,
}

export const MATCHES: readonly Match[] = [
  Match.Exact, Match.Typos, Match.Similar, Match.Broad, Match.LongShot,
];

export const RECORD_TYPES: readonly RecordType[] = [
  RecordType.Birth, RecordType.Marriage, RecordType.Death, RecordType.Other,
];

export const FIRST_YEAR = 1;
export const LAST_YEAR = 9999;

// WHY: the page asks at 90 from its start, whatever a repository takes when match is left out.
export const NO_FILTERS: SearchFilters = {
  match: Match.Typos,
  types: [],
  yearFrom: null,
  yearTo: null,
  place: '',
  archive: '',
  reference: '',
};

class SearchAsk {
  static same(one: SearchFilters, other: SearchFilters): boolean {
    return one.match === other.match
      && one.types.join(',') === other.types.join(',')
      && one.yearFrom === other.yearFrom
      && one.yearTo === other.yearTo
      && one.place === other.place
      && one.archive === other.archive
      && one.reference === other.reference;
  }

  // WHY: a filter's text is kept and compared as it is sent: without the spaces at its ends.
  static trimmed(filters: SearchFilters): SearchFilters {
    return {
      ...filters,
      place: filters.place.trim(),
      archive: filters.archive.trim(),
      reference: filters.reference.trim(),
    };
  }

  // WHY: the match is how close, not a filter: it is never cleared with them.
  static filtered(filters: SearchFilters): boolean {
    return !SearchAsk.same({ ...filters, match: NO_FILTERS.match }, NO_FILTERS);
  }

  static looser(match: Match): Match | null {
    return MATCHES[MATCHES.indexOf(match) + 1] ?? null;
  }

  static recordType(type: string | undefined): RecordType {
    return RECORD_TYPES.find((known) => known === type) ?? RecordType.Other;
  }

  static year(text: string): number | null {
    const trimmed = text.trim();

    if (!/^\d+$/.test(trimmed)) {
      return null;
    }

    const year = Number(trimmed);

    return year >= FIRST_YEAR && year <= LAST_YEAR ? year : null;
  }
}

export default SearchAsk;
