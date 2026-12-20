import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Letters } from '@typings/letters-context';
import LettersContext from './letters-context';
import useLettersValue from './use-letters-value';

export const LettersProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useLettersValue();

  return <LettersContext.Provider value={value}>{children}</LettersContext.Provider>;
};

export const useLetters = (): Letters => {
  const value = useContext(LettersContext);

  if (!value) {
    throw new Error('useLetters needs a LettersProvider above it');
  }

  return value;
};
