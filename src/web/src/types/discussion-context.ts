import type {
  Discussion, NewComment, Comment, DiscussionSummary,
} from './discussion';

export interface DiscussionSheet {
  readonly bookId: string;
  readonly loading: boolean;
  readonly failure: string | null;
  readonly discussion: Discussion | null;
  readonly fresh: ReadonlySet<string>;
  readonly sending: boolean;
  readonly error: string | null;
}

export interface DiscussionBoard {
  readonly sheet: DiscussionSheet | null;
  open(): void;
  close(): void;
  retry(): void;
  post(comment: NewComment): Promise<Comment | null>;
  remove(comment: string): Promise<boolean>;
}

export interface DiscussionBadge {
  readonly summary: DiscussionSummary | null;
  readonly opened: boolean;
  toggle(): void;
}
