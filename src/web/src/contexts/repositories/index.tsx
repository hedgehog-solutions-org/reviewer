import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import RepositoriesContext, { type Repositories } from './repositories-context';
import useRepositoriesValue from './use-repositories-value';

export { RowControl } from './focus-request';
export type { FocusRequest } from './focus-request';
export type { Repositories } from './repositories-context';

export const RepositoriesProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useRepositoriesValue();

  return <RepositoriesContext.Provider value={value}>{children}</RepositoriesContext.Provider>;
};

export const useRepositories = (): Repositories => {
  const value = useContext(RepositoriesContext);

  if (!value) {
    throw new Error('useRepositories needs a RepositoriesProvider above it');
  }

  return value;
};
