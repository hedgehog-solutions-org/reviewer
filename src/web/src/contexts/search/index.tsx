import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Search } from '@typings/search-context';
import SearchContext from './search-context';
import useSearchValue from './use-search-value';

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
