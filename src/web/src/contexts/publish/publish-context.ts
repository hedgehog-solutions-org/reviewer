import { createContext } from 'preact';
import type { BookSummary, Repository } from '@domain/repository';
import type { PublishStep } from '@models/sync/publish-steps';

export enum PublishFocus {
  None = 'none',
  Repository = 'repository',
  Go = 'go',
  Again = 'again',
}

export interface PublishFocusRequest {
  readonly target: PublishFocus;
  readonly tick: number;
}

export interface PublishQuestion {
  readonly step: PublishStep;
  readonly repositories: readonly Repository[];
  readonly choice: number;
  readonly question: string;
  readonly books: readonly BookSummary[];
  readonly adoptable: boolean;
  readonly again: string;
  readonly error: string;
  readonly problems: readonly string[];
  readonly busy: boolean;
  readonly focus: PublishFocusRequest;
}

export interface Publish {
  readonly question: PublishQuestion | null;
  choose(index: number): void;
  go(): void;
  again(): void;
  adopt(book: string): void;
  cancel(): void;
}

const PublishContext = createContext<Publish | null>(null);

export default PublishContext;
