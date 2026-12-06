import { createContext } from 'preact';
import type {
  Comment, Discussion, DiscussionSummary, NewComment,
} from '@domain/discussion';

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

const DiscussionContext = createContext<DiscussionBoard | null>(null);

// WHY: the badge alone, so the repository bar is not drawn again as the open discussion changes.
export const DiscussionBadgeContext = createContext<DiscussionBadge | null>(null);

export default DiscussionContext;
