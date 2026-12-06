import { createContext } from 'preact';
import type { Search } from '@typings/search-context';

const SearchContext = createContext<Search | null>(null);

export default SearchContext;
