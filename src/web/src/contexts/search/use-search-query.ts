import { useState } from 'preact/hooks';
import type BrowseModel from '@models/search/browse-model';
import { SearchMode } from '@models/search/browse-model';
import type RecordSearchModel from '@models/search/record-search-model';
import type { RepositoryChoice } from './use-repository-choice';
import type { SearchModels } from './use-search-models';

export interface SearchQuery {
  readonly mode: SearchMode;
  readonly query: string;
  readonly active: BrowseModel | RecordSearchModel;
  start(address: string): void;
  setQuery(text: string): void;
  submit(): void;
  setMode(mode: SearchMode): void;
  setRepository(address: string): void;
}

const useSearchQuery = (
  { books, records }: SearchModels,
  { chosen, failure, choose }: RepositoryChoice,
  busy: boolean,
): SearchQuery => {
  const [mode, setModeState] = useState(SearchMode.Books);
  const [query, setQueryState] = useState('');
  const active = mode === SearchMode.Records ? records : books;

  return {
    mode,
    query,
    active,
    start: (address) => active.open(address, query),
    setQuery: (text) => {
      setQueryState(text);

      if (chosen) {
        active.type(text);
      }
    },
    submit: () => {
      if (chosen) {
        active.submit(query);
      }
    },
    setMode: (next) => {
      if (next === mode || busy) {
        return;
      }

      active.close();
      setModeState(next);
      const target = next === SearchMode.Records ? records : books;

      if (chosen && failure === null) {
        target.open(chosen.address, query);
      }
    },
    setRepository: (address) => {
      choose(address);
      active.choose(address);
    },
  };
};

export default useSearchQuery;
