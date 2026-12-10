import { createContext } from 'preact';
import type { Find } from '@typings/find-context';

const FindContext = createContext<Find | null>(null);

export default FindContext;
