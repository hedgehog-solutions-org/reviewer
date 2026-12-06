import Enums from '@domain/enums';
import { HistoryItem } from '@domain/history';
import { Review } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import type { HistoryTarget } from './item-lines';

const hiddenDiffs = (view: SyncView | null, target: HistoryTarget): boolean => {
  const record = target.item === HistoryItem.Record ? target.id : null;

  if (!view || view.signedIn || record === null) {
    return false;
  }

  const review = view.review.records[record];

  return review?.own === true && Enums.parse(Review, review.state) === Review.Rejected;
};

export default hiddenDiffs;
