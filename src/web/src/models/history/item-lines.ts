import Enums from '@domain/enums';
import { HistoryItem, type LastLine } from '@domain/history';
import { type ItemReview, Review, type SyncView } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import AccountText from '../search/account-text';
import LastLineText from './last-line-text';

export interface HistoryTarget {
  readonly item: HistoryItem;
  readonly id: string | null;
}

export interface ItemLine {
  readonly text: string;
  readonly when: string;
  readonly what: string;
  readonly who: string;
  readonly email: string | null;
  readonly shortEmail: string | null;
  readonly title: string;
  readonly notReviewed: boolean;
  readonly reviewTitle: string | null;
  readonly opens: HistoryTarget;
}

export default class ItemLines {
  constructor(
    private readonly view: SyncView | null,
    private readonly i18n: Translator,
    private readonly dates: (iso: string) => string,
  ) {}

  static lastOf(view: SyncView | null, target: HistoryTarget): string {
    if (!view) {
      return '';
    }

    const { last, changedHere } = view;

    switch (target.item) {
      case HistoryItem.Status:
        return JSON.stringify([last.parts[target.id ?? ''] ?? null, changedHere.parts.includes(target.id ?? '')]);
      case HistoryItem.Description:
        return JSON.stringify([last.description, changedHere.description]);
      default:
        return JSON.stringify([last.records[target.id ?? ''] ?? null, changedHere.records.includes(target.id ?? '')]);
    }
  }

  forRecord(id: string): ItemLine | null {
    const { view } = this;

    if (!ItemLines.linked(view)) {
      return null;
    }

    const last = view.written.records[id];
    const review = view.review.records[id] ?? null;

    return last ? this.line(last, review, { item: HistoryItem.Record, id }) : null;
  }

  forPart(id: string): ItemLine | null {
    const { view } = this;

    if (!ItemLines.linked(view)) {
      return null;
    }

    const last = view.written.parts[id];
    const review = view.review.parts[id] ?? null;

    return last ? this.line(last, review, { item: HistoryItem.Status, id }) : null;
  }

  forDescription(): ItemLine | null {
    const { view } = this;

    if (!ItemLines.linked(view)) {
      return null;
    }

    const last = view.written.description;
    const { description: review } = view.review;

    return last ? this.line(last, review, { item: HistoryItem.Description, id: null }) : null;
  }

  private static linked(view: SyncView | null): view is SyncView {
    return view !== null && view.repository !== null && view.bookRemoved === null;
  }

  private line(written: LastLine, review: ItemReview | null, opens: HistoryTarget): ItemLine {
    const parts = LastLineText.of(written, this.i18n, this.dates);
    const text = LastLineText.text(parts);
    const email = written.email || null;
    const { i18n } = this;
    const notReviewed = Enums.parse(Review, review?.state) === Review.Waiting;
    let reviewTitle: string | null = null;

    if (notReviewed && review) {
      if (review.own) {
        reviewTitle = i18n.t('notReviewedOwnTitle');
      } else if (review.author !== null) {
        reviewTitle = i18n.t('notReviewedTitle', { name: review.author });
      } else {
        reviewTitle = i18n.t('notReviewedPlainTitle');
      }
    }

    const title = i18n.t('lineTitle', { line: text });

    return {
      text,
      ...parts,
      email,
      shortEmail: email === null ? null : AccountText.short(email),
      title,
      notReviewed,
      reviewTitle,
      opens,
    };
  }
}
