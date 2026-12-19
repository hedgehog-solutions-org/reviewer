import Spinner from '@components/spinner';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import type { ResultActions } from '@typings/search-context';

interface Props {
  title: string;
  result: ResultActions;
  busy: boolean;
}

const DownloadBar = ({ title, result, busy }: Props) => {
  const i18n = useTranslator();

  return (
    <div className="browse__actions">
      <button
        className="dialog__button browse__open"
        type="button"
        {...tip(result.downloadable ? i18n.t('openHereTitle') : '')}
        hidden={!result.held}
        disabled={busy}
        onClick={result.open}
      >
        {i18n.t('openHere')}
      </button>

      {result.downloadable && (
        <button
          className="dialog__button browse__download"
          type="button"
          {...tip(title)}
          disabled={busy}
          onClick={result.download}
        >
          {result.downloading && <Spinner inline />}
          {i18n.t(result.downloading ? 'downloading' : 'download')}
        </button>
      )}
    </div>
  );
};

export default DownloadBar;
