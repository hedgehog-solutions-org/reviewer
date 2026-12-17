import type { RepositoryRef } from './repository';

export interface RepositoryMessage {
  readonly repository: RepositoryRef;
  readonly id: string;
  readonly at: string;
  readonly by: string;
  readonly title: string;
  readonly text: string;
  readonly important: boolean;
  readonly seen: boolean;
}

export interface RepositoryMessageList {
  readonly messages: readonly RepositoryMessage[];
}

// WHY: the ids seen, by the address of the repository that sent them.
export type SeenMessages = Readonly<Record<string, readonly string[]>>;
