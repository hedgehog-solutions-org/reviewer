import { useMemo } from 'preact/hooks';
import EmailChip from '@components/email-chip';
import { useHistoryOpen } from '@contexts/history';
import { useSyncView } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import LineDates from '@models/line-dates';
import ItemLines from '@models/history/item-lines';
import LocalEdges from '../../models/local-edges';

const ItemLine = ({ shown }: { shown: boolean }) => {
  const i18n = useTranslator();
  const view = useSyncView();
  const openHistory = useHistoryOpen();

  const { line, edge } = useMemo(() => {
    const dates = new LineDates(i18n);

    return {
      line: new ItemLines(view, i18n, (iso) => dates.format(iso)).forDescription(),
      edge: new LocalEdges(view, i18n).forDescription(),
    };
  }, [view, i18n]);

  const drawn = shown ? line : null;
  const prefix = drawn?.notReviewed ? i18n.t('markNotReviewed') : null;
  const classes = ['details__written'];

  if (drawn && edge) {
    classes.push(`details__written--${edge.kind}`);
  }

  return (
    <span className={classes.join(' ')} hidden={drawn === null}>
      <button
        className="details__last"
        type="button"
        title={drawn ? [edge?.title, drawn.reviewTitle, drawn.title].filter(Boolean).join('. ') : ''}
        onClick={(event) => {
          if (!drawn) {
            return;
          }

          // WHY: Safari does not focus a clicked button; the history gives the focus back here.
          event.currentTarget.focus({ preventScroll: true });
          openHistory(drawn.opens);
        }}
      >
        {drawn ? [prefix, drawn.text].filter(Boolean).join(' · ') : ''}
      </button>
      {drawn?.email && <EmailChip email={drawn.email} className="details__email" />}
    </span>
  );
};

export default ItemLine;
