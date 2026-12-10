import Skeleton from '@components/skeleton';
import Spinner from '@components/spinner';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';

interface Props {
  onMoreFocus(focused: boolean): void;
}

const ResultsStatus = ({ onMoreFocus }: Props) => {
  const i18n = useTranslator();

  const {
    status, capped, hasMore, loadingMore, busy, desktopNeeded, more, retry,
  } = useSearch();

  // WHY: the status says the wait in words; the skeleton is only the shape of what is to come.
  const loading = status?.loading ?? false;

  const statusClass = ['browse__status', status?.error && 'browse__status--error',
    loading && 'browse__status--loading'].filter(Boolean).join(' ');

  return (
    <>
      {loading && <Skeleton rows={3} lines={2} className="browse__skeleton" />}

      <div className={statusClass} hidden={!status}>
        <span className="browse__status-text" role="status">{status?.text ?? ''}</span>

        <button className="dialog__button browse__retry" type="button" hidden={!status?.retry} onClick={retry}>
          {i18n.t('retry')}
        </button>
      </div>

      <p className="browse__capped" hidden={capped === null}>{capped ?? ''}</p>

      <button
        className="dialog__button browse__more"
        type="button"
        hidden={!hasMore}
        disabled={loadingMore || busy}
        onClick={more}
        onFocus={() => onMoreFocus(true)}
        onBlur={() => onMoreFocus(false)}
      >
        {loadingMore && <Spinner inline />}
        {i18n.t(loadingMore ? 'browseMoreLoading' : 'browseMore')}
      </button>

      <p className="browse__desktop" hidden={!desktopNeeded}>{i18n.t('downloadDesktop')}</p>
    </>
  );
};

export default ResultsStatus;
