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

  const statusClass = status?.error ? 'browse__status browse__status--error' : 'browse__status';

  return (
    <>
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
        {i18n.t(loadingMore ? 'browseMoreLoading' : 'browseMore')}
      </button>

      <p className="browse__desktop" hidden={!desktopNeeded}>{i18n.t('downloadDesktop')}</p>
    </>
  );
};

export default ResultsStatus;
