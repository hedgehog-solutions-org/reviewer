import type { Translator } from '@i18n/translator';
import type { HistoryHeading } from '@models/history/history-model';
import MarkedWords from '../marked-words';

const SLOT = '\u0000';

interface Props {
  readonly heading: HistoryHeading;
  readonly i18n: Translator;
}

const HistoryTitle = ({ heading, i18n }: Props) => {
  const { record } = heading;

  if (!record) {
    return <>{i18n.t(heading.key, heading.values)}</>;
  }

  const [before = '', after = ''] = i18n.t(heading.key, { title: SLOT }).split(SLOT);

  return (
    <>
      {`${before}${record.no === null ? '' : `${record.no} · `}`}
      <MarkedWords text={record.title} />
      {after}
    </>
  );
};

export default HistoryTitle;
