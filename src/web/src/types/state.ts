import type BookDocument from '@domain/book';
import type { BookEntry } from './book';

export interface Revealed {
  readonly index: number;
  readonly tick: number;
}

export interface Landed {
  readonly placed: boolean;
  readonly tick: number;
}

export interface TakenValue {
  readonly recordIndex: number;
  readonly key: string;
  readonly text: string;
}

export interface ReviewState {
  readonly entering: boolean;
  readonly listed: boolean;
  readonly books: readonly BookEntry[];
  readonly bookIndex: number;
  readonly bookId: string;
  readonly document: BookDocument | null;
  readonly version: string;
  readonly recordIndex: number;
  readonly scanIndex: number;
  readonly openParts: ReadonlySet<string>;
  readonly done: ReadonlySet<string>;
  readonly revealed: Revealed | null;
  readonly landed: Landed | null;
}
