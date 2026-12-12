import { createContext } from 'preact';
import type {
  RepositoryMessages, RepositoryMessagesSeams,
} from '@typings/repository-messages-context';

const RepositoryMessagesContext = createContext<RepositoryMessages | null>(null);

// WHY: a context whose value never changes, so what only asks for a new reading is not drawn again.
export const RepositoryMessagesSeamsContext = createContext<RepositoryMessagesSeams | null>(null);

export default RepositoryMessagesContext;
