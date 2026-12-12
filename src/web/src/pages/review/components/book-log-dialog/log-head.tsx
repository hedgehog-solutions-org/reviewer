import { labelTip } from '@components/tooltip/tip';
import { useSyncView } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';

const LogHead = ({ title, onClose }: { title: string; onClose(): void }) => {
  const i18n = useTranslator();
  const progress = useSyncView()?.progress;

  const count = progress && progress.records > 0
    ? i18n.t('logProgress', { accepted: progress.accepted, records: progress.records })
    : '';

  return (
    <header className="book-log__head">
      <h3 className="dialog__title book-log__title">{title}</h3>
      <span className="book-log__count" hidden={count === ''}>{count}</span>
      <button
        className="book-log__close"
        type="button"
        {...labelTip(i18n.t('close'))}
        onClick={onClose}
      >
        ×
      </button>
    </header>
  );
};

export default LogHead;
