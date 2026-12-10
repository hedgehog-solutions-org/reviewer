import Spinner from '@components/spinner';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';

interface Props {
  title: string;
  held: boolean;
  busy: boolean;
  downloading: boolean;
  onOpen(): void;
  onDownload(): void;
}

const DownloadBar = ({
  title, held, busy, downloading, onOpen, onDownload,
}: Props) => {
  const i18n = useTranslator();

  return (
    <div className="browse__actions">
      <button
        className="dialog__button browse__open"
        type="button"
        {...tip(i18n.t('openHereTitle'))}
        hidden={!held}
        disabled={busy}
        onClick={onOpen}
      >
        {i18n.t('openHere')}
      </button>

      <button
        className="dialog__button browse__download"
        type="button"
        {...tip(title)}
        disabled={busy}
        onClick={onDownload}
      >
        {downloading && <Spinner inline />}
        {i18n.t(downloading ? 'downloading' : 'download')}
      </button>
    </div>
  );
};

export default DownloadBar;
