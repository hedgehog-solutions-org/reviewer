export interface Person {
  readonly id: string;
  readonly name: string;
}

export enum CommentVia {
  App = 'app',
  Email = 'email',
}

export interface Comment {
  readonly id: string;
  readonly parent: string | null;
  readonly author: Person;
  readonly at: string;
  readonly text: string;
  readonly mentions: readonly Person[];
  readonly via: string;
  readonly removed: boolean;
}

export interface DiscussionSummary {
  readonly count: number;
  readonly unread: number | null;
}

export interface SignedInAccount extends Person {
  readonly role: string;
}

export interface Discussion extends DiscussionSummary {
  readonly comments: readonly Comment[];
  readonly people: readonly Person[];
  readonly me: SignedInAccount | null;
}

export interface NewComment {
  readonly text: string;
  readonly parent: string | null;
  readonly mentions: readonly string[];
}
