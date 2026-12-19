import { describe, expect, it } from 'vitest';

import { RecordType } from '@domain/book';
import { NO_FILTERS } from '@domain/search';
import { Translator } from '@i18n/translator';
import FilterWords from '@models/search/filter-words';
import { t } from '../../support/words';

const words = new FilterWords(new Translator());

describe('FilterWords', () => {
  it('a place is its settlement, before the first comma, then the rest of it', () => {
    expect(FilterWords.placeName("Domotkan', Verkhnodneprovsk, Russian Empire"))
      .toEqual({ settlement: "Domotkan'", rest: 'Verkhnodneprovsk, Russian Empire' });

    expect(FilterWords.placeName('Гатне')).toEqual({ settlement: 'Гатне', rest: '' });
  });

  it('a place chosen says its settlement only', () => {
    expect(FilterWords.place({ ...NO_FILTERS, place: 'Домоткань, повіт' })).toBe('Домоткань');
    expect(FilterWords.place(NO_FILTERS)).toBeNull();
  });

  it('the places chosen are named in the order of the list, and none chosen says nothing', () => {
    const places = [{ id: 'local', name: 'This computer' }, { id: 'h', name: 'Hedgehog' }];
    expect(FilterWords.places(['h', 'local'], places)).toBe('This computer, Hedgehog');
    expect(FilterWords.places([], places)).toBeNull();
  });

  it('the types chosen are named in their own order', () => {
    expect(words.types([RecordType.Marriage, RecordType.Birth]))
      .toBe(`${t('searchTypeBirths')}, ${t('searchTypeMarriages')}`);

    expect(words.types([])).toBeNull();
  });

  it('the years are a span, one year, from one or to one', () => {
    const years = (yearFrom: number | null, yearTo: number | null) => (
      words.years({ ...NO_FILTERS, yearFrom, yearTo })
    );

    expect([years(1840, 1880), years(1848, 1848), years(null, null)]).toEqual(['1840–1880', '1848', null]);
    expect(years(1840, null)).toBe(t('searchYearsFrom', { year: 1840 }));
    expect(years(null, 1880)).toBe(t('searchYearsTo', { year: 1880 }));
  });

  it('the archive says its name and what its reference has, either alone', () => {
    expect(FilterWords.archive({ ...NO_FILTERS, archive: 'ДАКО', reference: ' 127-1012 ' })).toBe('ДАКО · 127-1012');
    expect(FilterWords.archive({ ...NO_FILTERS, reference: '88/689' })).toBe('88/689');
    expect(FilterWords.archive(NO_FILTERS)).toBeNull();
  });
});
