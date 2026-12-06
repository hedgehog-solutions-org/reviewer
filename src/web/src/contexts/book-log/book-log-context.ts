import { createContext } from 'preact';
import type { LogEntry } from '@typings/history';
import type { ScrollBox } from '@models/history/book-log-model';

export interface BookLogSheet {
  readonly bookId: string;
  readonly entries: readonly LogEntry[];
  readonly selected: number;
  readonly loading: boolean;
  readonly failure: string | null;
  readonly empty: boolean;
}

export interface BookLog {
  readonly sheet: BookLogSheet | null;
  open(): void;
  close(): void;
  loadMore(box: ScrollBox): void;
  retry(): void;
  select(index: number): void;
  show(): void;
}

export type BookLogOpen = () => void;

const BookLogContext = createContext<BookLog | null>(null);

// WHY: the opener alone, so the repository bar is not drawn again as the log changes.
export const BookLogOpenContext = createContext<BookLogOpen | null>(null);

export default BookLogContext;
