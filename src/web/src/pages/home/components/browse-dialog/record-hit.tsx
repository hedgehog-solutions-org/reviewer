import EmailChip from '@components/email-chip';
import { useTranslator } from '@i18n/provider';
import type { HitRow } from '@models/search/record-search-model';
import DownloadBar from './download-bar';
import MarkedValue from './marked-value';

interface Props {
  row: HitRow;
  words: readonly string[];
  held: boolean;
  busy: boolean;
  onDownload(row: HitRow): void;
  onOpen(row: HitRow): void;
}

const RecordHit = ({
  row, words, held, busy, onDownload, onOpen,
}: Props) => {
  const i18n = useTranslator();
  const { lines, hit } = row;

  return (
    <li className="browse__hit">
      <div className="browse__row">
        <div className="browse__hit-main">
          <div className="browse__hit-head">
            {lines.headline && <span className="browse__hit-headline">{lines.headline}</span>}

            <span className="browse__hit-part">{hit.part.title || hit.part.id}</span>

            {lines.notReviewed && <span className="browse__hit-tag">{i18n.t('recordNotReviewed')}</span>}

            {lines.last && (
              <span className="browse__hit-last">
                <span className="browse__hit-text" title={lines.last}>{lines.last}</span>
                {lines.email && <EmailChip email={lines.email} className="browse__hit-email" />}
              </span>
            )}
          </div>

          <div className="browse__hit-values">
            {lines.values.map((value) => (
              <span
                key={value.key}
                className={`browse__hit-value${value.matched ? ' browse__hit-value--matched' : ''}`}
              >
                <span className="browse__hit-label">{`${value.label}: `}</span>
                <MarkedValue value={value.value} words={words} />
              </span>
            ))}
          </div>
        </div>

        <DownloadBar
          title={i18n.t('recordDownloadTitle')}
          held={held}
          busy={busy}
          downloading={row.downloading}
          onOpen={() => onOpen(row)}
          onDownload={() => onDownload(row)}
        />
      </div>

      <p className="browse__error" hidden={!row.error}>{row.error ?? ''}</p>
    </li>
  );
};

export default RecordHit;
