import { useMemo, useState } from 'preact/hooks';
import { useReview } from '@contexts/review';
import { useSyncView } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import LineDates from '@models/line-dates';
import DrawnMarks, { type MarksOf } from '../../models/drawn-marks';

const useTranscriptMarks = (): MarksOf => {
  const view = useSyncView();
  const { bookId } = useReview();
  const i18n = useTranslator();
  const [drawn] = useState(() => new DrawnMarks());
  const dates = useMemo(() => new LineDates(i18n), [i18n]);

  return useMemo(() => (
    drawn.of(view, i18n, (iso) => dates.format(iso), bookId)
  ), [drawn, view, i18n, dates, bookId]);
};

export default useTranscriptMarks;
