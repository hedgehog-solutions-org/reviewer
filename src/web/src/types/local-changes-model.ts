import type { ChangeTone } from '@models/commit/change-tones';
import type { ChangeBadge } from '@models/commit/local-changes-model';
import type { Field, BookRecord } from './book';
import type {
  Change, ChangeRefusal, UndoTarget, RecordContent,
} from './sync';

export interface Phrase {
  readonly key: string;
  readonly values: Readonly<Record<string, string>>;
}

export interface ChangeItem {
  readonly key: string;
  readonly change: Change;
  readonly title: string;
  readonly kindLabel: string | null;
  readonly badge: ChangeBadge | null;
  readonly badgeLabel: string | null;
  readonly badgeTitle: string | null;
  readonly tone: ChangeTone | null;
  readonly note: string | null;
  readonly hint: string | null;
  readonly held: string | null;
  readonly refusal: ChangeRefusal | null;
  readonly moved: Phrase | null;
  readonly sendAgain: UndoTarget | null;
  readonly replacesElsewhere: boolean;
  readonly undo: UndoTarget;
  readonly undoable: boolean;
  readonly undoTitle: string;
  readonly selectable: boolean;
  readonly fields: readonly Field[];
}

export interface ChangeGroup {
  readonly part: string;
  readonly title: string;
  readonly items: readonly ChangeItem[];
}

export interface ConflictItem {
  readonly key: string;
  readonly record: string;
  readonly title: string;
  readonly part: string | null;
  readonly fields: readonly Field[];
  readonly mine: RecordContent | null;
  readonly theirs: RecordContent | null;
  readonly selectable: boolean;
  readonly keepMineNote: string | null;
  readonly rejectedAuthor: string | null;
}

export interface RejectedItem {
  readonly key: string;
  readonly record: string;
  readonly title: string;
  readonly note: string | null;
  readonly sendAgain: UndoTarget | null;
  readonly removable: boolean;
  readonly content: BookRecord | null;
  readonly fields: readonly Field[];
  readonly selectable: boolean;
  readonly change: ChangeItem | null;
}

export interface ChangeTarget {
  readonly record?: string;
  readonly part?: string;
}
