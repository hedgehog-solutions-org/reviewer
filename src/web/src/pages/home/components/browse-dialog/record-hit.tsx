import type { Match } from '@domain/search';
import ApproxIcon from '@components/icons/approx';
import { useTranslator } from '@i18n/provider';
import { labelTip, tip } from '@components/tooltip/tip';
import type { ResultHit } from '@typings/search-context';
import DownloadBar from './download-bar';
import MarkedValue from './marked-value';
import TypeTile from './type-tile';

interface Props {
  hit: ResultHit;
  words: readonly string[];
  match: Match;
  busy: boolean;
}

const RecordHit = ({
  hit, words, match, busy,
}: Props) => {
  const i18n = useTranslator();
  const { lines } = hit;
  // WHY: a part named as its records' type («Народження») would say the word twice.
  const part = hit.part.toLocaleLowerCase() === lines.typeWord.toLocaleLowerCase() ? '' : hit.part;

  return (
    <li className="browse__hit">
      <div className="browse__row">
        <TypeTile type={lines.type} />

        <div className="browse__hit-main">
          <div className="browse__hit-head">
            {lines.headline && <span className="browse__hit-headline">{lines.headline}</span>}

            <span className="browse__hit-part">
              <span className="browse__hit-type">{lines.typeWord}</span>
              {part && ` · ${part}`}
            </span>

            {lines.notReviewed && <span className="browse__hit-tag">{i18n.t('recordNotReviewed')}</span>}

            {lines.close && (
              <span className="browse__close-sign" role="img" {...labelTip(i18n.t('searchCloseTip'))}>
                <ApproxIcon className="browse__close-icon" />
              </span>
            )}

            {lines.last && (
              <span className="browse__hit-last">
                <span className="browse__hit-text" {...tip(lines.last)}>{lines.last}</span>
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
                <MarkedValue value={value.value} words={words} match={match} />
              </span>
            ))}
          </div>
        </div>

        <DownloadBar title={i18n.t('recordDownloadTitle')} result={hit} busy={busy} />
      </div>

      <p className="browse__error" hidden={!hit.error}>{hit.error ?? ''}</p>
    </li>
  );
};

export default RecordHit;
