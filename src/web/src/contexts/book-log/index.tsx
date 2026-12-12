import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import BookLogContext, {
  type BookLog, type BookLogOpen, BookLogOpenContext,
} from './book-log-context';
import useBookLogValue from './use-book-log-value';

export {
  type BookLog, type BookLogOpen, type BookLogSheet, type CommitsSheet,
} from './book-log-context';

export const BookLogProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useBookLogValue();

  return (
    <BookLogContext.Provider value={value}>
      <BookLogOpenContext.Provider value={value.open}>{children}</BookLogOpenContext.Provider>
    </BookLogContext.Provider>
  );
};

export const useBookLog = (): BookLog => {
  const value = useContext(BookLogContext);

  if (!value) {
    throw new Error('useBookLog needs a BookLogProvider above it');
  }

  return value;
};

const NO_OPEN: BookLogOpen = () => {};

export const useBookLogOpen = (): BookLogOpen => useContext(BookLogOpenContext) ?? NO_OPEN;
