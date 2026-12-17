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
  NotFound = 'not_found',
}
