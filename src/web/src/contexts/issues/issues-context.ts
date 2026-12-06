import { createContext } from 'preact';
import type { Issues } from '@typings/issues-context';

const IssuesContext = createContext<Issues | null>(null);

export default IssuesContext;
