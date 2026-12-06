import { createContext } from 'preact';
import type { PartStatus } from '@domain/book';
import type { GuardResult } from './edit-guard';
import type { FocusTarget } from './pending-edits';
import type { SaveResult } from './save-result';
import type { ValueHandle } from './value-handle';

// WHY: what the review page reads and does; the seams below are for the other contexts.
export interface EditingControls {
  readonly locked: boolean;
  readonly leaveQuestion: string | null;
  saveOnLeaving(): void;
  answerLeave(discard: boolean): void;
  left(handle: ValueHandle, to: FocusTarget | null): void;
  focusArrived(at: FocusTarget): void;
  pageHidden(): void;
  setStatus(partId: string, status: PartStatus): void;
  typed(): void;
}

export interface EditingSeams {
  register(handle: ValueHandle): () => void;
  save(handle: ValueHandle, guard?: boolean): Promise<SaveResult>;
  flush(): Promise<SaveResult>;
  saved(): Promise<unknown>;
  pending(): ValueHandle[];
  handleAt(bookId: string, recordId: string, key: string): ValueHandle | undefined;
  leaving(): boolean;
  guarded(action: () => Promise<void>): Promise<GuardResult>;
  mayLeave(): Promise<boolean>;
  onTyped(listener: () => void): () => void;
}

export interface Editing extends EditingControls, EditingSeams {}

const EditingContext = createContext<Editing | null>(null);

export default EditingContext;
