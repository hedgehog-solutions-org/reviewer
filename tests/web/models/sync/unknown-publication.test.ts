import { describe, expect, it } from 'vitest';

import type { BookSummary, Repository } from '@typings/repository';
import { Translator } from '@i18n/translator';
import UnknownPublication from '@models/sync/unknown-publication';

const i18n = new Translator();

const BUILT_IN: Repository = {
  address: 'https://ged.example.org', name: 'Hedgehog', builtIn: true, account: null,
};

const OTHER: Repository = {
  address: 'https://other.example.org', name: 'Hedgehog', builtIn: false, account: null,
};

const book = (id: string): BookSummary => ({
  id, title: `Book ${id}`, revision: 1, records: 2, accepted: 0, descriptionReview: 'waiting', uploader: 'Olena', updatedAt: '',
});

describe('unknown-publication', () => {
  it('the repository an earlier attempt went to is named by its label, not its name alone', () => {
    const unknown = UnknownPublication.of(
      {
        address: OTHER.address, name: 'Hedgehog', listed: true, books: [book('a')],
      },
      [BUILT_IN, OTHER],
      OTHER,
      i18n,
    );

    expect(unknown.listed).toBe(true);
    expect(unknown.question).toBe('An earlier attempt to publish this book to Hedgehog — https://other.example.org may have reached it. Is one of these it?');
    expect(unknown.target).toEqual({ address: OTHER.address, name: 'Hedgehog' });
    expect(unknown.again).toBe('None of these: publish again');
    expect(unknown.books.map((item) => item.id)).toEqual(['a']);
    expect(unknown.none).toBe(null);
  });

  it('publishing again says where it goes when that is not the repository chosen', () => {
    const unknown = UnknownPublication.of(
      {
        address: BUILT_IN.address, name: 'Hedgehog', listed: true, books: [],
      },
      [BUILT_IN, OTHER],
      OTHER,
      i18n,
    );

    expect(unknown.question.includes('Hedgehog (built-in)')).toBe(true);
    expect(unknown.again).toBe('None of these: publish again to Hedgehog (built-in)');
    expect(unknown.none).toBe('No book like it was found there.');
    expect(unknown.target).toEqual({ address: BUILT_IN.address, name: 'Hedgehog' });
  });

  it('an earlier attempt to a repository no longer listed: only Publish anyway, to the one chosen', () => {
    const unknown = UnknownPublication.of(
      {
        address: 'https://gone.example.org', name: null, listed: false, books: [],
      },
      [BUILT_IN],
      BUILT_IN,
      i18n,
    );

    expect(unknown.listed).toBe(false);
    expect(unknown.question).toBe('An earlier attempt to publish this book to https://gone.example.org may have reached it. That repository is no longer in your list.');
    expect(unknown.target).toEqual({ address: BUILT_IN.address, name: BUILT_IN.name });
    expect(unknown.none).toBe(null);
    expect(unknown.books).toEqual([]);
  });

  it('without `listed` (an older server), whether it is in the list decides', () => {
    const listed = UnknownPublication.of({ address: OTHER.address, name: 'Hedgehog' }, [BUILT_IN, OTHER], OTHER, i18n);
    expect(listed.listed).toBe(true);
    const gone = UnknownPublication.of({ address: 'https://gone.example.org' }, [BUILT_IN], BUILT_IN, i18n);
    expect(gone.listed).toBe(false);
  });

  it('a listed repository the page’s list has not caught up with: its name beside its address, or the address', () => {
    const named = UnknownPublication.of(
      {
        address: 'https://new.example.org', name: 'New', listed: true, books: [],
      },
      [BUILT_IN],
      BUILT_IN,
      i18n,
    );

    expect(named.question.includes(' to New — https://new.example.org may ')).toBe(true);

    const unnamed = UnknownPublication.of(
      {
        address: 'https://new.example.org', name: null, listed: true, books: [],
      },
      [BUILT_IN],
      BUILT_IN,
      i18n,
    );

    expect(unnamed.question.includes(' to https://new.example.org may ')).toBe(true);
    expect(unnamed.target).toEqual({ address: 'https://new.example.org', name: 'https://new.example.org' });
  });
});
