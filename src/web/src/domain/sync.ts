import type { LastLine } from './history';
import type { AccountRef, RepositoryRef } from './repository';

export enum Review {
  Waiting = 'waiting',
  Accepted = 'accepted',
  Rejected = 'rejected',
}

export enum Goes {
  Direct = 'direct',
  Suggestion = 'suggestion',
}

export enum ChangeKind {
  Edit = 'edit',
  Add = 'add',
  Remove = 'remove',
  Status = 'status',
  Moved = 'moved',
  Description = 'description',
}

export enum HeldCode {
  Conflict = 'conflict',
  Awaiting = 'awaiting',
  RemovedId = 'removedId',
  NoPart = 'noPart',
  Behind = 'behind',
  CannotMove = 'cannotMove',
  RejectedRecord = 'rejectedRecord',
  OtherAccount = 'otherAccount',
  RejectedSuggestion = 'rejectedSuggestion',
  TooLarge = 'tooLarge',
}

export enum ChangeState {
  Local = 'local',
  Waiting = 'waiting',
  Rejected = 'rejected',
  Outdated = 'outdated',
}

export enum KeptSide {
  Mine = 'mine',
  Theirs = 'theirs',
}

export enum SignInNeed {
  Name = 'name',
  Consent = 'consent',
}

export enum RefusalCode {
  SignInNeeded = 'sign_in_needed',
  AlreadyPublished = 'already_published',
  PublicationUnknown = 'publication_unknown',
  NotTheSame = 'not_the_same',
  UnreadableLink = 'unreadable_link',
  BadAnswer = 'bad_answer',
  NameRequired = 'name_required',
  ConsentRequired = 'consent_required',
  WrongCode = 'wrong_code',
  TooManyRequests = 'too_many_requests',
  Behind = 'behind',
  BookRemoved = 'book_removed',
  Unavailable = 'unavailable',
}

export type RecordContent = Readonly<Record<string, unknown>>;

export interface ChangeRefusal {
  readonly code: string;
  readonly message: string;
  readonly problems?: readonly string[] | undefined;
}

export interface Change {
  readonly kind: ChangeKind | string;
  readonly record?: string | undefined;
  readonly part?: string | undefined;
  readonly title?: string | undefined;
  readonly before?: RecordContent | string | undefined;
  readonly after?: RecordContent | string | undefined;
  readonly state: ChangeState | string;
  readonly note?: string | undefined;
  readonly heldCode?: HeldCode | string | undefined;
  readonly key: string;
  readonly held?: string | undefined;
  readonly goes?: Goes | string | undefined;
  readonly refusal?: ChangeRefusal | null | undefined;
  readonly replacesElsewhere?: boolean | undefined;
  readonly from?: MovedFrom | undefined;
  readonly textUnknown?: boolean | undefined;
}

export interface MovedFrom {
  readonly part: string | null;
  readonly after: string | null;
}

export interface Conflict {
  readonly record: string;
  readonly part: string | null;
  readonly title: string;
  readonly mine: RecordContent | null;
  readonly theirs: RecordContent | null;
  readonly rejectedAuthor?: string | undefined;
}

export interface Kept {
  readonly header: readonly string[];
  readonly parts: readonly string[];
}

export interface Pulled {
  readonly updated: number;
  readonly conflicts: number;
  readonly statusReset: readonly string[];
  readonly kept?: Kept | undefined;
  readonly superseded?: number | undefined;
  readonly accepted?: number | undefined;
  readonly rejected?: readonly string[] | undefined;
  readonly restored?: readonly string[] | undefined;
}

export interface SuggestionRefusal {
  readonly record?: string | undefined;
  readonly part?: string | undefined;
  readonly code: string;
  readonly message: string;
}

export interface Pushed {
  readonly sent: number;
  readonly applied?: number | undefined;
  readonly refused: readonly SuggestionRefusal[];
  readonly withdrawn: number;
  readonly needsPull: boolean;
  readonly unknown?: number | undefined;
  readonly reread?: boolean | undefined;
}

export interface Published {
  readonly id: string;
  readonly finished: boolean;
}

export interface ItemReview {
  readonly state: string;
  readonly author: string | null;
  readonly own: boolean;
  readonly note?: string | undefined;
}

export interface Progress {
  readonly records: number;
  readonly accepted: number;
}

export interface Reviews {
  readonly records: Readonly<Record<string, ItemReview | null>>;
  readonly parts: Readonly<Record<string, ItemReview>>;
  readonly description: ItemReview | null;
}

export interface LastLines {
  readonly records: Readonly<Record<string, LastLine>>;
  readonly parts: Readonly<Record<string, LastLine>>;
  readonly description: LastLine | null;
}

export interface ChangedHere {
  readonly records: readonly string[];
  readonly parts: readonly string[];
  readonly description: boolean;
}

export interface RejectedRecord {
  readonly record: string;
  readonly title: string;
  readonly note: string | null;
}

export interface BookRemoved {
  readonly note?: string | null | undefined;
}

export interface Throttled {
  readonly minutes: number;
}

export interface SyncView {
  readonly repository: RepositoryRef | null;
  readonly revision: number | null;
  readonly incoming: number | null;
  readonly changes: readonly Change[];
  readonly conflicts: readonly Conflict[];
  readonly canPush: boolean;
  readonly signedIn: boolean;
  readonly problems: readonly string[];
  readonly throttled: Throttled | null;
  readonly shadowed: string | null;
  readonly needsPull: boolean;
  readonly pullCutShort: boolean;
  readonly unreadableLink: boolean;
  readonly progress: Progress | null;
  readonly account: AccountRef | null;
  readonly review: Reviews;
  readonly last: LastLines;
  readonly written: LastLines;
  readonly changedHere: ChangedHere;
  readonly rejected: readonly RejectedRecord[];
  readonly bookRemoved: BookRemoved | null;
  readonly rebasing: boolean;
  readonly rebaseNeedsSignIn: boolean;
  readonly elsewhere?: number | undefined;
  readonly withdrawals?: number | undefined;
  readonly publishing?: boolean | undefined;
  readonly unreachable?: boolean | undefined;
  readonly pulled?: Pulled | undefined;
  readonly pulledFirst?: Pulled | undefined;
  readonly pushed?: Pushed | undefined;
  readonly published?: Published | undefined;
}

export interface UndoTarget {
  readonly record?: string | undefined;
  readonly part?: string | undefined;
  readonly description?: boolean | undefined;
}
