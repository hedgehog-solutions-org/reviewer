import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Find } from '@typings/find-context';
import FindContext from './find-context';
import useFindValue from './use-find-value';

export const FindProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useFindValue();

  return <FindContext.Provider value={value}>{children}</FindContext.Provider>;
};

export const useFind = (): Find => {
  const value = useContext(FindContext);

  if (!value) {
    throw new Error('useFind needs a FindProvider above it');
  }

  return value;
};
