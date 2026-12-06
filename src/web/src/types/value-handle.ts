import type { EditedValue } from '@contexts/editing/pending-edits';

export interface ValueHandle extends EditedValue {
  readonly bookId: string;
  readonly recordId: string;
  readonly recordIndex: number;
  readonly key: string;
  text(): string;
  savedText(): string;
  focusAtEnd(): void;
  revert(): void;
  write(text: string): void;
  markSaved(text: string): void;
}
