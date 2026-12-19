import { RecordType } from '@domain/book';
import { RECORD_TYPES } from '@domain/search';
import type { Translator } from '@i18n/translator';
import type { SearchFilters } from '@typings/search-filters';

export interface PlaceName {
  readonly settlement: string;
  readonly rest: string;
}

interface Named {
  readonly id: string;
  readonly name: string;
}

// WHY: what a set filter says on its chip; a filter not set says nothing (null).
class FilterWords {
  static readonly TYPES: Readonly<Record<RecordType, string>> = {
    [RecordType.Birth]: 'searchTypeBirths',
    [RecordType.Marriage]: 'searchTypeMarriages',
    [RecordType.Death]: 'searchTypeDeaths',
    [RecordType.Other]: 'searchTypeOther',
  };

  constructor(private readonly i18n: Translator) {}

  // WHY: a place's text names the settlement first, then what it lies in, after a comma.
  static placeName(place: string): PlaceName {
    const comma = place.indexOf(',');

    if (comma < 0) {
      return { settlement: place.trim(), rest: '' };
    }

    return { settlement: place.slice(0, comma).trim(), rest: place.slice(comma + 1).trim() };
  }

  static places(chosen: readonly string[], places: readonly Named[]): string | null {
    const names = places.filter((place) => chosen.includes(place.id)).map((place) => place.name);

    return names.length === 0 ? null : names.join(', ');
  }

  types(types: readonly RecordType[]): string | null {
    const names = RECORD_TYPES.filter((type) => types.includes(type))
      .map((type) => this.i18n.t(FilterWords.TYPES[type]));

    return names.length === 0 ? null : names.join(', ');
  }

  years(filters: SearchFilters): string | null {
    const { yearFrom: from, yearTo: to } = filters;

    if (from !== null && to !== null) {
      return from === to ? `${from}` : `${from}–${to}`;
    }

    if (from !== null) {
      return this.i18n.t('searchYearsFrom', { year: from });
    }

    return to === null ? null : this.i18n.t('searchYearsTo', { year: to });
  }

  static place(filters: SearchFilters): string | null {
    return filters.place ? FilterWords.placeName(filters.place).settlement || filters.place : null;
  }

  static archive(filters: SearchFilters): string | null {
    const words = [filters.archive, filters.reference.trim()].filter(Boolean).join(' · ');

    return words || null;
  }
}

export default FilterWords;
