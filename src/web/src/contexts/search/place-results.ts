import type { Translator } from '@i18n/translator';
import BookSummaryText from '@models/search/book-summary-text';
import Messages from '@models/messages';
import type LocalSearchModel from '@models/search/local-search-model';
import RecordHitText from '@models/search/record-hit-text';
import RecordSearchModel from '@models/search/record-search-model';
import type RepositoryPlace from '@models/search/repository-place';
import type { BrowseFailure } from '@typings/browse-model';
import type { PlaceResults, SearchPlace } from '@typings/search-context';
import type { Downloads } from './use-downloads';

export const LOCAL_PLACE = 'local';

// WHY: none chosen is every place; a place not chosen is neither asked nor shown.
export const wanted = (chosen: readonly string[], id: string): boolean => (
  chosen.length === 0 || chosen.includes(id)
);

const NOTHING = (): void => {};

interface Shown {
  readonly loading: boolean;
  readonly failure: BrowseFailure | null;
  readonly books: readonly unknown[];
  readonly groups: readonly unknown[];
}

// WHY: what a place says when it shows nothing: none found for what was asked, or none it holds.
export interface Asked {
  readonly query: string;
  readonly filtered: boolean;
}

const emptyText = (
  i18n: Translator,
  asked: Asked,
  none: string,
  results: Shown,
  searched: boolean,
): string | null => {
  const found = results.books.length > 0 || results.groups.length > 0;

  if (!searched || results.loading || results.failure || found) {
    return null;
  }

  return i18n.t(asked.query.trim() || asked.filtered ? 'browseNothing' : none);
};

// WHY: with a type, only records are asked: of a text they cannot take, the page says why not.
export const promptOf = (results: readonly PlaceResults[], i18n: Translator): string => {
  const terms = results[0]?.terms ?? '';
  const refused = terms === '' ? null : RecordSearchModel.refused(terms);

  return refused === null ? i18n.t('recordsPrompt') : Messages.asSentence(i18n.server(refused));
};

export const localPlace = (i18n: Translator, found: number | null = null): SearchPlace => ({
  id: LOCAL_PLACE, name: i18n.t('searchLocal'), local: true, found,
});

export const repositoryPlace = (place: RepositoryPlace, found: number | null = null) => ({
  id: place.address, name: place.repository.name, local: false, found,
});

export const foundIn = (results: PlaceResults): number | null => (results.loading ? null
  : results.books.length + results.groups.reduce((sum, group) => sum + group.hits.length, 0));

export const localResults = (
  model: LocalSearchModel,
  asked: Asked,
  downloads: Downloads,
  i18n: Translator,
): PlaceResults => {
  const own = {
    held: true, downloadable: false, downloading: false, download: NOTHING,
  };

  const shown = {
    loading: model.loading,
    failure: model.failure,
    books: model.books.map((row) => ({
      ...own,
      key: row.key,
      summary: row.summary,
      facts: row.facts,
      error: null,
      open: () => downloads.openLocal(row.book.folder, row.book.name),
    })),
    groups: model.groups.map((group) => ({
      key: group.key,
      title: group.heading.title,
      detail: group.heading.detail,
      archive: BookSummaryText.archiveReference(group.rows[0]?.hit.book ?? {}),
      hits: group.rows.map((row) => ({
        ...own,
        key: row.key,
        part: row.hit.part.title || row.hit.part.id,
        lines: row.lines,
        error: null,
        open: () => downloads.openLocal(row.hit.folder, row.hit.name, row.hit.record.id),
      })),
    })),
  };

  return {
    ...shown,
    place: localPlace(i18n),
    unasked: model.unasked,
    empty: emptyText(i18n, asked, 'searchLocalNone', shown, model.searched && !model.unasked),
    moreBooks: null,
    moreRecords: null,
    capped: model.capped,
    words: model.words,
    terms: model.terms,
    match: model.match,
    retry: () => model.retry(),
  };
};

export const repositoryResults = (
  place: RepositoryPlace,
  asked: Asked,
  downloads: Downloads,
  i18n: Translator,
): PlaceResults => {
  const { books, records, held } = place;
  // WHY: a text no search for records can take asks for books only; its refusal is not said.
  const names = !records.unasked;
  // WHY: a book has no type: with a type asked for, no book is asked for nor shown.
  const titles = !books.unasked;

  const shown = {
    loading: (titles && books.loading) || (names && records.loading),
    failure: (titles ? books.failure : null) ?? (names ? records.failure : null),
    books: (titles ? books.rows : []).map((row) => ({
      key: row.id,
      summary: row.summary,
      facts: row.facts,
      held: held.has(row.id),
      downloadable: true,
      downloading: row.downloading,
      error: row.error,
      open: () => downloads.openHeld(place, row.id),
      download: () => downloads.download(place, row.id),
    })),
    groups: (names ? records.groups : []).map((group) => {
      const heading = RecordHitText.heading(group.book);

      return {
        key: group.rows[0]?.key ?? group.book.id,
        title: heading.title,
        detail: heading.detail,
        archive: BookSummaryText.archiveReference(group.book),
        hits: group.rows.map((row) => ({
          key: row.key,
          part: row.hit.part.title || row.hit.part.id,
          lines: row.lines,
          held: held.has(row.hit.book.id),
          downloadable: true,
          downloading: row.downloading,
          error: row.error,
          open: () => downloads.openHeld(place, row.hit.book.id, row.hit.record.id),
          download: () => downloads.downloadHit(place, row),
        })),
      };
    }),
  };

  return {
    ...shown,
    place: repositoryPlace(place),
    unasked: !titles && !names,
    empty: emptyText(i18n, asked, 'browseNoBooks', shown, titles || names),
    moreBooks: titles && books.hasMore
      ? { loading: books.loadingMore, load: () => books.more() } : null,
    moreRecords: names && records.hasMore
      ? { loading: records.loadingMore, load: () => records.more() } : null,
    capped: names ? records.capped : null,
    words: records.words,
    terms: books.terms,
    match: records.match,
    retry: () => place.retry(),
  };
};
