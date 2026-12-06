import {
  ChangeKind, ChangeState, HeldCode, Review,
} from '@domain/sync';
import type { Change, ItemReview, SyncView } from '@typings/sync';
import Enums from '@domain/enums';
import type { Translator } from '@i18n/translator';
import { ChangeMark } from '@models/commit/change-tones';
import HeldReasons from '@models/commit/held-reasons';

export interface RecordMark {
  readonly kind: ChangeMark;
  readonly label: string;
  readonly title: string;
}

class RecordMarks {
  private static readonly LABELS: Readonly<Record<ChangeMark, readonly [string, string]>> = {
    [ChangeMark.Rejected]: ['markSuggestionRejected', 'stateRejectedTitle'],
    [ChangeMark.Outdated]: ['stateOutdated', 'stateOutdatedTitle'],
    [ChangeMark.Conflict]: ['markConflict', 'markConflictTitle'],
    [ChangeMark.Held]: ['markHeld', 'pushHeld'],
    [ChangeMark.NotReviewed]: ['markNotReviewed', 'notReviewedPlainTitle'],
    [ChangeMark.RecordRejected]: ['markRecordRejected', 'markRecordRejectedTitle'],
    [ChangeMark.Unknown]: ['', ''],
    [ChangeMark.NotKnown]: ['markNotKnown', 'markNotKnownTitle'],
    [ChangeMark.Sent]: ['markSent', 'markSentTitle'],
  };

  private static readonly ORDER: readonly ChangeMark[] = [
    ChangeMark.Conflict, ChangeMark.Held, ChangeMark.Sent,
    ChangeMark.Rejected, ChangeMark.Outdated,
    ChangeMark.RecordRejected, ChangeMark.NotReviewed, ChangeMark.NotKnown, ChangeMark.Unknown,
  ];

  private static readonly RECORD_KINDS: readonly ChangeKind[] = [
    ChangeKind.Edit, ChangeKind.Add, ChangeKind.Moved,
  ];

  private readonly records = new Map<string, RecordMark>();

  private readonly parts = new Map<string, RecordMark>();

  private readonly heldMarks = new Set<RecordMark>();

  private readonly notes = new Map<string, string>();

  constructor(view: SyncView | null, private readonly i18n: Translator) {
    if (!view || view.repository === null) {
      return;
    }

    view.changes.forEach((change) => {
      const kind = Enums.parse(ChangeKind, change.kind);
      const mark = this.markOf(change, kind);

      if (!mark || kind === undefined) {
        return;
      }

      const rejectedHold = Enums.parse(HeldCode, change.heldCode) === HeldCode.RejectedSuggestion;

      if (rejectedHold) {
        this.heldMarks.add(mark);
      }

      if (RecordMarks.RECORD_KINDS.includes(kind) && change.record !== undefined) {
        this.keep(this.records, change.record, mark);
      } else if (kind === ChangeKind.Status && change.part !== undefined) {
        this.keep(this.parts, change.part, mark);
      }
    });

    view.conflicts.forEach((conflict) => {
      this.records.set(conflict.record, this.mark(ChangeMark.Conflict));
    });

    if (view.bookRemoved !== null) {
      return;
    }

    Object.entries(view.review.records).forEach(([id, review]) => {
      const mark = this.reviewMark(review);

      if (mark) {
        this.keep(this.records, id, mark);
      }

      if (mark?.kind === ChangeMark.RecordRejected && review?.note) {
        this.notes.set(id, review.note);
      }
    });

    Object.entries(view.review.parts).forEach(([id, review]) => {
      const mark = this.reviewMark(review);

      if (mark) {
        this.keep(this.parts, id, mark);
      }
    });
  }

  forRecord(id: string): RecordMark | null {
    return this.records.get(id) ?? null;
  }

  noteOf(id: string): string | null {
    return this.notes.get(id) ?? null;
  }

  forPart(id: string): RecordMark | null {
    return this.parts.get(id) ?? null;
  }

  private markOf(change: Change, kind: ChangeKind | undefined): RecordMark | null {
    const state = Enums.parse(ChangeState, change.state);

    if (kind === undefined || state === undefined) {
      return null;
    }

    const code = Enums.parse(HeldCode, change.heldCode);

    if (code === HeldCode.Awaiting) {
      return this.mark(ChangeMark.Sent);
    }

    if (code === HeldCode.RejectedSuggestion) {
      const note = change.note ? this.i18n.server(change.note) : undefined;

      return this.mark(ChangeMark.Rejected, note);
    }

    if (change.heldCode !== undefined || change.held !== undefined) {
      return this.mark(ChangeMark.Held, new HeldReasons(this.i18n).sentence(change.heldCode ?? ''));
    }

    switch (state) {
      case ChangeState.Local:
        return null;
      case ChangeState.Waiting:
        return null;

      case ChangeState.Rejected: {
        const note = change.note ? this.i18n.server(change.note) : undefined;

        return this.mark(ChangeMark.Rejected, note);
      }

      default:
        return this.mark(ChangeMark.Outdated);
    }
  }

  private reviewMark(review: ItemReview | null): RecordMark | null {
    if (!review) {
      return this.mark(ChangeMark.NotKnown);
    }

    const { i18n } = this;

    switch (Enums.parse(Review, review.state)) {
      case Review.Accepted:
        return null;

      case Review.Waiting: {
        if (review.own) {
          return null;
        }

        const mark = this.mark(ChangeMark.NotReviewed);

        if (review.author === null) {
          return mark;
        }

        return { ...mark, title: i18n.t('notReviewedTitle', { name: review.author }) };
      }

      case Review.Rejected:
        return review.own ? this.mark(ChangeMark.RecordRejected, review.note || undefined) : null;
      default:
        return {
          kind: ChangeMark.Unknown,
          label: review.state,
          title: i18n.t('markUnknownTitle', { state: review.state }),
        };
    }
  }

  private mark(kind: ChangeMark, title?: string): RecordMark {
    const [label, meaning] = RecordMarks.LABELS[kind];

    return { kind, label: this.i18n.t(label), title: title ?? this.i18n.t(meaning) };
  }

  private keep(marks: Map<string, RecordMark>, id: string, mark: RecordMark): void {
    const before = marks.get(id);

    const rank = (found: RecordMark): number => RecordMarks.ORDER.indexOf(
      this.heldMarks.has(found) ? ChangeMark.Held : found.kind,
    );

    if (!before || rank(mark) < rank(before)) {
      marks.set(id, mark);
    }
  }
}

export default RecordMarks;
