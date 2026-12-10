import { useTranslator } from '@i18n/provider';
import { labelTip } from '@components/tooltip/tip';

interface Props {
  readonly incoming: number | null;
  readonly outgoing: number | null;
}

const Count = ({ kind, shown, said }: { kind: string; shown: string | null; said: string }) => (
  <span
    className={`repository-bar__count repository-bar__count--${kind}`}
    hidden={shown === null}
    {...labelTip(shown === null ? null : said)}
  >
    {shown ?? ''}
  </span>
);

const Counts = ({ incoming, outgoing }: Props) => {
  const i18n = useTranslator();

  // WHY: an arrow and a number say little when read out: the full sentence is said instead.
  return (
    <>
      <Count
        kind="incoming"
        shown={incoming === null ? null : `${incoming} ↓`}
        said={i18n.t('incomingLabel', { records: i18n.tn(incoming ?? 0, 'record') })}
      />
      <Count
        kind="outgoing"
        shown={outgoing === null ? null : `${outgoing} ↑`}
        said={i18n.t('outgoingLabel', { changes: i18n.tn(outgoing ?? 0, 'change') })}
      />
    </>
  );
};

export default Counts;
