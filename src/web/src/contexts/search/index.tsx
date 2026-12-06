import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import SearchContext, { type Search } from './search-context';
import useSearchValue from './use-search-value';

export type { Search, SearchStatus } from './search-context';

export const SearchProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useSearchValue();

  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
};

export const useSearch = (): Search => {
  const value = useContext(SearchContext);

  if (!value) {
    throw new Error('useSearch needs a SearchProvider above it');
  }

  return value;
};
