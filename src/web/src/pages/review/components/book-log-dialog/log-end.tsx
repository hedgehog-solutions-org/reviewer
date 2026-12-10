import Skeleton from '@components/skeleton';
import Spinner from '@components/spinner';
import type { BookLogSheet } from '@contexts/book-log';
import { useTranslator } from '@i18n/provider';

interface Props {
  readonly sheet: BookLogSheet;
  onRetry(): void;
}

const FIRST_ROWS = 8;

const LogEnd = ({ sheet, onRetry }: Props) => {
  const i18n = useTranslator();
  const failed = sheet.failure !== null;
  // WHY: the first page has the shape of the rows to come; a later one is a wait at their end.
  const first = sheet.loading && sheet.entries.length === 0;
  const more = sheet.loading && !first;
  let text = '';

  if (more) {
    text = i18n.t('logLoading');
  } else if (sheet.failure !== null) {
    text = sheet.failure;
  } else if (sheet.empty) {
    text = i18n.t('logEmpty');
  }

  return (
    <>
      {first && <Skeleton label={i18n.t('logLoading')} rows={FIRST_ROWS} className="book-log__skeleton" />}
      <div
        className={failed ? 'book-log__end book-log__end--error' : 'book-log__end'}
        role="status"
        hidden={text === ''}
      >
        {more && <Spinner inline />}
        <span className="book-log__message">{text}</span>
        <button className="book-log__retry" type="button" hidden={!failed} onClick={onRetry}>
          {i18n.t('retry')}
        </button>
      </div>
    </>
  );
};

export default LogEnd;
