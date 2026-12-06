import type { Place } from '@domain/app';
import type {
  BookEntry, BookPayload, Book, BookRecord, PartStatus,
} from '@domain/book';
import BookDocument from '@domain/book';
import RecordValues from '@domain/record-values';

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

export const initialState: ReviewState = {
  listed: false,
  books: [],
  bookIndex: -1,
  bookId: '',
  document: null,
  version: '',
  recordIndex: 0,
  scanIndex: 0,
  openParts: new Set(),
  done: new Set(),
  revealed: null,
  landed: null,
};

export const entryOf = (state: ReviewState): BookEntry | undefined => state.books[state.bookIndex];

export const recordOf = (state: ReviewState): BookRecord | undefined => (
  state.document?.entries[state.recordIndex]?.record
);

export const firstUsable = (books: readonly BookEntry[]): number => (
  books.findIndex((book) => !book.error)
);

export const rememberedIndex = (books: readonly BookEntry[], place: Place | null): number => (
  place ? books.findIndex((book) => !book.error && book.name === place.book) : -1
);

export const listed = (state: ReviewState, books: readonly BookEntry[]): ReviewState => {
  if (state.document === null) {
    return { ...state, listed: true, books };
  }

  const bookIndex = books.findIndex((book) => book.id === state.bookId);

  return {
    ...state, listed: true, books, bookIndex,
  };
};

const withProgress = (state: ReviewState, title?: string): ReviewState => {
  const entry = entryOf(state);

  if (!entry || !state.document) {
    return state;
  }

  const progress = state.document.progress(state.done);

  const counted: BookEntry = {
    ...entry,
    title: title ?? entry.title,
    records: progress.records,
    done: progress.done,
    parts: progress.parts,
    status: progress.status,
  };

  const books = state.books.map((book, i) => (i === state.bookIndex ? counted : book));

  return { ...state, books };
};

export const selected = (state: ReviewState, index: number, reveal = true): ReviewState => {
  const entry = state.document?.entries[index];

  if (!entry) {
    return state;
  }

  const openParts = reveal && !state.openParts.has(entry.part.id)
    ? new Set([...state.openParts, entry.part.id])
    : state.openParts;

  if (index === state.recordIndex) {
    return openParts === state.openParts ? state : { ...state, openParts };
  }

  return {
    ...state, openParts, recordIndex: index, scanIndex: 0,
  };
};

export const opened = (
  state: ReviewState,
  bookId: string,
  { book, version, done }: BookPayload,
  record?: number | string,
): ReviewState => {
  const reopened = state.document !== null && bookId === state.bookId;
  const held = reopened ? recordOf(state)?.id : undefined;
  const document = new BookDocument(book);
  const [only] = book.parts;
  const folded = new Set(book.parts.length === 1 && only ? [only.id] : []);

  const next = withProgress({
    ...state,
    bookIndex: state.books.findIndex((listedBook) => listedBook.id === bookId),
    bookId,
    document,
    version,
    openParts: reopened ? state.openParts : folded,
    done: new Set(done),
    recordIndex: -1,
    landed: { placed: record !== undefined || reopened, tick: (state.landed?.tick ?? 0) + 1 },
  }, book.title);

  const again = held === undefined ? -1 : document.indexOf(held);
  let place = typeof record === 'string' ? document.indexOf(record) : record ?? 0;

  if (again !== -1 && typeof record === 'number') {
    place = again;
  }

  const known = typeof record === 'string' && place !== -1;
  const last = document.entries.length - 1;

  return selected(next, Math.min(Math.max(place, 0), last), known || reopened);
};

export const documentTaken = (
  state: ReviewState,
  bookId: string,
  book: Book,
  version: string,
): ReviewState => {
  if (state.document === null || bookId !== state.bookId) {
    return state;
  }

  const done = [...state.done];

  return opened(state, bookId, { book, version, done }, state.recordIndex);
};

export const scanShown = (state: ReviewState, index: number): ReviewState => ({
  ...state,
  scanIndex: index,
});

export const partToggled = (state: ReviewState, id: string): ReviewState => {
  const openParts = new Set(state.openParts);

  if (openParts.has(id)) {
    openParts.delete(id);
  } else {
    openParts.add(id);
  }

  return { ...state, openParts };
};

export const ticked = (
  state: ReviewState,
  recordId: string,
  done: boolean,
  doneNow: readonly string[],
): ReviewState => {
  const next = withProgress({ ...state, done: new Set(doneNow) });
  const recordIndex = next.document?.indexOf(recordId) ?? -1;

  return done && recordIndex !== -1 ? selected(next, recordIndex + 1) : next;
};

export const statusTaken = (
  state: ReviewState,
  partId: string,
  status: PartStatus,
  version: string,
): ReviewState => {
  if (!state.document) {
    return state;
  }

  const { book } = state.document;
  const parts = book.parts.map((part) => (part.id === partId ? { ...part, status } : part));

  return withProgress({ ...state, document: new BookDocument({ ...book, parts }), version });
};

export const revealSelection = (state: ReviewState): ReviewState => {
  if (!recordOf(state)) {
    return state;
  }

  const tick = (state.revealed?.tick ?? 0) + 1;

  return { ...state, revealed: { index: state.recordIndex, tick } };
};

export const valueTaken = (state: ReviewState, value: TakenValue, version: string): ReviewState => {
  const entry = state.document?.entries[value.recordIndex];

  if (!state.document || !entry) {
    return { ...state, version };
  }

  const record = { ...entry.record, fields: { ...entry.record.fields } };
  new RecordValues(record).set(value.key, value.text);
  const { book } = state.document;

  const parts = book.parts.map((part) => (part !== entry.part ? part : {
    ...part,
    records: part.records.map((each) => (each === entry.record ? record : each)),
  }));

  return { ...state, document: new BookDocument({ ...book, parts }), version };
};
