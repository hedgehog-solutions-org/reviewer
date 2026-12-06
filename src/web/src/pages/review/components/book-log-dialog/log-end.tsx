import type { BookLogSheet } from '@contexts/book-log';
import { useTranslator } from '@i18n/provider';

interface Props {
  readonly sheet: BookLogSheet;
  onRetry(): void;
}

const LogEnd = ({ sheet, onRetry }: Props) => {
  const i18n = useTranslator();
  const failed = sheet.failure !== null;
  let text = '';

  if (sheet.loading) {
    text = i18n.t('logLoading');
  } else if (sheet.failure !== null) {
    text = sheet.failure;
  } else if (sheet.empty) {
    text = i18n.t('logEmpty');
  }

  return (
    <div
      className={failed ? 'book-log__end book-log__end--error' : 'book-log__end'}
      role="status"
      hidden={text === ''}
    >
      <span className="book-log__message">{text}</span>
      <button className="book-log__retry" type="button" hidden={!failed} onClick={onRetry}>
        {i18n.t('retry')}
      </button>
    </div>
  );
};

export default LogEnd;
