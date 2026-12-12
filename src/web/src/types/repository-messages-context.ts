import type { MessageRow } from '@models/repository-messages/message-rows';

// WHY: what the pages and the dialog read and do; the seams below are for the other contexts.
export interface RepositoryMessagesView {
  readonly rows: readonly MessageRow[];
  readonly unseen: number;
  readonly opened: boolean;
  open(): void;
  close(): void;
}

export interface RepositoryMessagesSeams {
  refresh(): Promise<void>;
}

export interface RepositoryMessages extends RepositoryMessagesView, RepositoryMessagesSeams {}
