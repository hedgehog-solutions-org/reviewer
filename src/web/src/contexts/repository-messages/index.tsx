import type { ComponentChildren } from 'preact';
import { useContext, useMemo } from 'preact/hooks';
import type {
  RepositoryMessages, RepositoryMessagesSeams,
} from '@typings/repository-messages-context';
import RepositoryMessagesContext, { RepositoryMessagesSeamsContext } from './repository-messages-context';
import useRepositoryMessagesValue from './use-repository-messages-value';

export const RepositoryMessagesProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useRepositoryMessagesValue();
  const { refresh } = value;
  const seams = useMemo(() => ({ refresh }), [refresh]);

  return (
    <RepositoryMessagesContext.Provider value={value}>
      <RepositoryMessagesSeamsContext.Provider value={seams}>
        {children}
      </RepositoryMessagesSeamsContext.Provider>
    </RepositoryMessagesContext.Provider>
  );
};

export const useRepositoryMessages = (): RepositoryMessages => {
  const value = useContext(RepositoryMessagesContext);

  if (!value) {
    throw new Error('useRepositoryMessages needs a RepositoryMessagesProvider above it');
  }

  return value;
};

export const useRepositoryMessagesSeams = (): RepositoryMessagesSeams => {
  const seams = useContext(RepositoryMessagesSeamsContext);

  if (!seams) {
    throw new Error('useRepositoryMessagesSeams needs a RepositoryMessagesProvider above it');
  }

  return seams;
};
